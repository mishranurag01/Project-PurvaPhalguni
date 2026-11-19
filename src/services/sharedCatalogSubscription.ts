import type { PublicServiceCatalog } from '../shared/publicServiceCatalog';
import { catalogContent } from '../shared/publicServiceCatalog';
export interface CatalogState {
  status: 'loading'|'ready'|'error';
  catalog: PublicServiceCatalog | null;
  error?: string;
}
export type CatalogListener = (next:(value:PublicServiceCatalog)=>void,error:(error:Error)=>void)=>()=>void;
/** One transport per application instance; microtask cleanup survives Strict Mode replay. */
export function createSharedCatalogSubscription(listen:CatalogListener, defer=(fn:()=>void)=>queueMicrotask(fn)) {
  let state:CatalogState={status:'loading',catalog:null}, stop:(()=>void)|undefined, generation=0;
  const consumers=new Set<(state:CatalogState)=>void>();
  const notify=()=>consumers.forEach(fn=>fn(state));
  function start() {
    if(stop || !consumers.size)return;
    const current=++generation;
    state={...state,status:state.catalog && state.status!=='error'?'ready':'loading',error:undefined};
    stop=()=>{}; // A synchronous first snapshot must not create another transport.
    const close=listen(catalog=>{
      if(current!==generation)return;
      const previous=state.catalog;
      if(previous && catalog.revision<previous.revision)return;
      if(previous && catalog.revision===previous.revision) {
        if(catalogContent(catalog.services)!==catalogContent(previous.services)) {
          // Legacy revision zero has no server counter; never overwrite a cached value ambiguously.
          state={...state,status:'error',error:'Catalog changed without a newer revision. Reload after administrator review.'};notify();return;
        }
        if(state.status==='ready')return;
      }
      state={status:'ready',catalog};notify();
    },error=>{
      if(current!==generation)return;
      state={...state,status:'error',error:error.message};notify();
    });
    stop=close;
  }
  return {
    getState:()=>state,
    subscribe(fn:(state:CatalogState)=>void) {
      consumers.add(fn);fn(state);start();
      return ()=>{consumers.delete(fn);defer(()=>{if(!consumers.size){generation++;stop?.();stop=undefined;}});};
    },
    retry(){if(state.status!=='error')return;generation++;stop?.();stop=undefined;start();notify();},
  };
}
