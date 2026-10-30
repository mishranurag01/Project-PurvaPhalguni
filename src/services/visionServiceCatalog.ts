/** Shared public catalog; writes require an authorized Firebase admin in Firestore rules. */
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { PracticeStore } from './store';
import type { ServicePlan } from '../types/practice';

const catalogRef = doc(db, 'publicCatalog', 'vision');

export function subscribeVisionCatalog(onError?: (error: Error) => void): () => void {
  return onSnapshot(catalogRef, snapshot => {
    if (!snapshot.exists()) return;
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
    PracticeStore.saveServices(merged);
  }, error => onError?.(error));
}

export async function saveVisionCatalogService(updated: ServicePlan): Promise<void> {
  if (!auth.currentUser) throw new Error('Sign in with an authorized admin account to save pricing.');
  const all = PracticeStore.getServices().map(s => s.id === updated.id ? updated : s);
  // The Firestore security rule enforces actual admin membership; client role is not trusted.
  await setDoc(catalogRef, { services: all.map(s => ({
    id: s.id, price: s.price, currency: s.currency, isActive: s.isActive,
    visionPricing: s.visionPricing ?? null
  })) });
  PracticeStore.saveServices(all);
}
