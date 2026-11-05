import { studioRequest } from './studio/studioApi';
import type { AdminState, ResourceRecord } from '../shared/adminResources';
/** Shared public catalog; writes require an authorized Firebase admin in Firestore rules. */
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { PracticeStore } from './store';
import type { ServicePlan } from '../types/practice';

const catalogRef = doc(db, 'publicCatalog', 'vision');

export function subscribeVisionCatalog(onError?: (error: Error) => void): () => void {
  return onSnapshot(catalogRef, snapshot => {
    if (!snapshot.exists() || PracticeStore.hasAdministrationConnection) return;
    const remoteServices = snapshot.data().services;
    if (!Array.isArray(remoteServices)) return;
    const defaults = PracticeStore.getServices();
    const merged = defaults.map(service => {
      const remote = remoteServices.find((entry: unknown): entry is Partial<ServicePlan> =>
        !!entry && typeof entry === 'object' && (entry as ServicePlan).id === service.id);
      if (!remote || typeof remote.price !== 'number' || !Number.isFinite(remote.price) ||
          typeof remote.isActive !== 'boolean' || remote.currency !== 'INR') return service;
      return { ...service, price: remote.price, isActive: remote.isActive,
        visionPricing: remote.visionPricing ?? service.visionPricing };
    });
    PracticeStore.hydrateAdministration('services', merged);
  }, error => onError?.(error));
}

/** Compatibility entry point; all publications use the same versioned backend. */
export async function saveVisionCatalogService(updated: ServicePlan): Promise<void> {
  const state = await studioRequest<AdminState>('administration?resources=services');
  const all = state.services.value.map((service: ServicePlan) => service.id === updated.id ? updated : service);
  const saved = await studioRequest<ResourceRecord>('administration/services', 'PUT', { value: all, version: state.services.version });
  PracticeStore.hydrateAdministration('services', saved.value);
}
