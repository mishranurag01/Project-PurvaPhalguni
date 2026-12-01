import { studioRequest } from './studio/studioApi';
import type { AdminState, ResourceRecord } from '../shared/adminResources';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, hasFirebaseApiKey } from './firebase';
import { PracticeStore } from './store';
import { SERVICE_PRESENTATION } from './serviceCatalog';
import type { ServicePlan } from '../types/practice';
import { PUBLIC_SERVICE_CATALOG_PATH, normalizeCatalogServices, parsePublicServiceCatalog } from '../shared/publicServiceCatalog';
import { createSharedCatalogSubscription, type CatalogState } from './sharedCatalogSubscription';

const shared=createSharedCatalogSubscription((next,error)=>{
  if(!hasFirebaseApiKey){
    const fallbackServices=PracticeStore.getServices();
    if(fallbackServices.length){
      try{
        next({schemaVersion:1,revision:1,publishedAt:new Date().toISOString(),services:normalizeCatalogServices(fallbackServices)});
      }catch(failure){error(failure instanceof Error?failure:new Error('Invalid fallback catalog.'));}
    }else{
      error(new Error('Firebase Web API key is not configured.'));
    }
    return()=>{};
  }
  return onSnapshot(doc(db,PUBLIC_SERVICE_CATALOG_PATH),snapshot=>{
    if(snapshot.metadata.hasPendingWrites)return;
    try {
      if(!snapshot.exists())throw new Error('Public pricing has not been published.');
      next(parsePublicServiceCatalog(snapshot.data(),SERVICE_PRESENTATION));
    } catch(failure) {error(failure instanceof Error?failure:new Error('Invalid catalog.'));}
  },error);
});
export const getPublicCatalogState=shared.getState;
export function subscribePublicServiceCatalog(onError?:(error:Error)=>void,onState?:(state:CatalogState)=>void):()=>void {
  let lastError:string|undefined;
  const apply=()=>{
    const state=shared.getState();
    if(state.catalog && !PracticeStore.hasAdministrationConnection)
      PracticeStore.hydrateAdministration('services',state.catalog.services);
  };
  let connected=PracticeStore.hasAdministrationConnection;
  const stopStore=PracticeStore.subscribe(()=>{
    const next=PracticeStore.hasAdministrationConnection;
    if(connected && !next)queueMicrotask(apply);
    connected=next;
  });
  const stop=shared.subscribe(state=>{
    apply();onState?.(state);
    if(state.error && state.error!==lastError)onError?.(new Error(state.error));
    lastError=state.error;
  });
  const online=()=>shared.retry();
  if(typeof window!=='undefined')window.addEventListener('online',online);
  return ()=>{stop();stopStore();if(typeof window!=='undefined')window.removeEventListener('online',online);};
}

/** Compatibility entry point; all publications use the same versioned backend. */
export async function savePublicServiceCatalogService(updated: ServicePlan): Promise<void> {
  const state = await studioRequest<AdminState>('administration?resources=services');
  const all = state.services.value.map((service: ServicePlan) => service.id === updated.id ? updated : service);
  const saved = await studioRequest<ResourceRecord>('administration/services', 'PUT', { value: all, version: state.services.version });
  PracticeStore.hydrateAdministration('services', saved.value);
}
