import type { ServicePlan } from '../types/practice';
import type { ServicePresentation } from '../services/serviceCatalog';
import { publicAdminProjection } from './publicProjection';
import { canonicalValue } from './canonicalValue';
import { visionPriceDisplay } from '../utils/visionPricing';

/** Existing public path is retained for booking/receipt and rollout compatibility. */
export const PUBLIC_SERVICE_CATALOG_PATH = 'publicCatalog/vision';
export const SERVICE_IDENTITIES = {
  'service-c':['C'], 'service-a':['A'], 'service-m':['M'],
  'service-ma':['MA','M+A'], 'service-mca':['MCa','M+C'], 'service-mac':['MAC','M+A+C'],
} as const;
export interface PublicServiceCatalog {
  schemaVersion: 1;
  revision: number;
  publishedAt: string | null;
  services: ServicePlan[];
}
/** Project before validating; neither private fields nor administrative metadata escape. */
export function normalizeCatalogServices(value: unknown): ServicePlan[] {
  const services = publicAdminProjection('services', value) as ServicePlan[];
  if (new Set(services.map(s=>s.id)).size !== 6) throw new Error('Preserve six distinct service identities.');
  for (const s of services) {
    const codes:readonly string[]|undefined=SERVICE_IDENTITIES[s.id as keyof typeof SERVICE_IDENTITIES];
    if (!codes?.includes(s.code) || !s.visionPricing)
      throw new Error('Complete service identities and pricing are required.');
    const p=s.visionPricing;
    if (![p.original,p.discounted,p.festive].every(n=>Number.isSafeInteger(n) && n>=0 && n<=10000000) ||
        s.price!==visionPriceDisplay(p).amount || s.isActive!==p.serviceEnabled)
      throw new Error('Service amount, active tier and availability must agree.');
    s.visionPricing={...p,activeTier:p.activeTier ?? 'discounted'};
  }
  services.sort((a,b)=>Object.keys(SERVICE_IDENTITIES).indexOf(a.id)-Object.keys(SERVICE_IDENTITIES).indexOf(b.id));
  if (new TextEncoder().encode(JSON.stringify(services)).length>128000) throw new Error('Public catalog exceeds its size budget.');
  return services;
}
/** Read old publications without inventing prices. Only non-price metadata is filled. */
export function parsePublicServiceCatalog(raw: unknown, metadata: readonly ServicePresentation[]): PublicServiceCatalog {
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) throw new Error('Public catalog unavailable.');
  const data=raw as Record<string,any>;
  const legacy=data.schemaVersion===undefined;
  if (Object.keys(data).some(k=>!(legacy?['services']:['schemaVersion','revision','publishedAt','services']).includes(k)) ||
      (!legacy && (data.schemaVersion!==1 || !Number.isSafeInteger(data.revision) || data.revision<1 ||
        typeof data.publishedAt!=='string' || !Number.isFinite(Date.parse(data.publishedAt)))))
    throw new Error('Invalid public catalog publication.');
  if (!Array.isArray(data.services) || data.services.length!==6) throw new Error('Complete public catalog required.');
  const records=legacy ? data.services.map((row:any)=>{
    if (!row || !Object.hasOwn(SERVICE_IDENTITIES,row.id) || !row.visionPricing || typeof row.price!=='number' ||
        typeof row.isActive!=='boolean' || row.currency!=='INR') throw new Error('Incomplete legacy pricing.');
    const details=metadata.find(s=>s.id===row.id);
    // No price or availability fallback from bundled data.
    return {...details,...row,visionPricing:row.visionPricing};
  }) : data.services;
  return {schemaVersion:1,revision:legacy?0:data.revision,publishedAt:legacy?null:data.publishedAt,
    services:normalizeCatalogServices(records)};
}
export const catalogContent = (services: ServicePlan[]) => canonicalValue(normalizeCatalogServices(services));
/** Acknowledgement is a comparison hint, never a source of chargeable money. */
export function servicePriceAcknowledgement(service: ServicePlan): string {
  return JSON.stringify([service.id, service.currency, service.visionPricing?.activeTier ?? 'discounted',
    service.visionPricing ? visionPriceDisplay(service.visionPricing).amount : null,
    service.isActive,service.visionPricing?.serviceEnabled === true]);
}
