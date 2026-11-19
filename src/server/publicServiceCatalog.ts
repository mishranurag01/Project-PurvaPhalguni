import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { canonicalValue } from '../shared/canonicalValue';
import { catalogContent, normalizeCatalogServices, PUBLIC_SERVICE_CATALOG_PATH } from '../shared/publicServiceCatalog';
/** Called inside the existing authenticated Studio save transaction, before any writes. */
export async function prepareServicePublication(db:Firestore,tx:Transaction,value:unknown) {
  const services=normalizeCatalogServices(value);
  const ref=db.doc(PUBLIC_SERVICE_CATALOG_PATH);
  const previous=await tx.get(ref);
  const old=previous.data();
  let same=false;
  try{same=old?.schemaVersion===1 && Number.isSafeInteger(old.revision) && old.revision>0 &&
    Object.keys(old).sort().join(',')==='publishedAt,revision,schemaVersion,services' &&
    typeof old.publishedAt==='string' && Number.isFinite(Date.parse(old.publishedAt)) &&
    canonicalValue(old.services)===catalogContent(services);}catch{/* Replace only through a validated administrator save. */}
  if(same)return {services,publication:null,ref};
  if(old?.revision!==undefined && (!Number.isSafeInteger(old.revision) || old.revision<0 || old.revision>=Number.MAX_SAFE_INTEGER))
    throw new Error('Catalog revision requires administrator review.');
  return {services,ref,publication:{schemaVersion:1,revision:(old?.revision ?? 0)+1,
    publishedAt:new Date().toISOString(),services}};
}
