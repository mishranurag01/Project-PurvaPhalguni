import type { ServicePlan } from '../types/practice';
import type { ServicePresentation } from '../services/serviceCatalog';
import { publicAdminProjection } from './publicProjection';
import { canonicalValue } from './canonicalValue';
import { servicePriceDisplay } from '../utils/servicePricing';

/** Persisted Firestore path retained for booking/receipt compatibility; rename only with a data migration. */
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
  const published = services.map(s=>s.id);
  const declared = Object.keys(SERVICE_IDENTITIES);
  if (published.length!==declared.length || new Set(published).size!==declared.length || !declared.every(id=>published.includes(id)))
    throw new Error('The public catalog must publish each service identity exactly once.');
  for (const s of services) {
    const codes:readonly string[]|undefined=SERVICE_IDENTITIES[s.id as keyof typeof SERVICE_IDENTITIES];
    if (!codes?.includes(s.code) || !s.visionPricing)
      throw new Error('Complete service identities and pricing are required.');
    const p=s.visionPricing;
    const display=servicePriceDisplay(p);
    if (![p.original,p.discounted,p.festive].every(n=>Number.isSafeInteger(n) && n>=0 && n<=10000000) ||
        display.issues.length>0 || !Number.isSafeInteger(display.amount) || display.amount<0 || display.amount>10000000 ||
        s.price!==display.amount || typeof s.isActive!=='boolean')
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
    if (!details) throw new Error('Unknown legacy service identity.');
    // Legacy Firestore rows may contain explicit nulls for fields added after
    // the original publication (notably code). Restore only stable, price-free
    // presentation metadata; persisted price, currency, availability and tier
    // configuration remain mandatory and are never supplied by bundled data.
    const merged: Record<string, unknown> = { ...details };
    for (const [key, field] of Object.entries(row))
      if (field !== null && field !== undefined) merged[key] = field;
    return {...merged,visionPricing:row.visionPricing} as ServicePlan;
  }) : data.services;
  return {schemaVersion:1,revision:legacy?0:data.revision,publishedAt:legacy?null:data.publishedAt,
    services:normalizeCatalogServices(records)};
}
export const catalogContent = (services: ServicePlan[]) => canonicalValue(normalizeCatalogServices(services));
/** Acknowledgement is a comparison hint, never a source of chargeable money. */
export function servicePriceAcknowledgement(service: ServicePlan): string {
  return JSON.stringify([service.id, service.currency, service.visionPricing?.activeTier ?? 'discounted',
    service.visionPricing ? servicePriceDisplay(service.visionPricing).amount : null,
    service.isActive]);
}
