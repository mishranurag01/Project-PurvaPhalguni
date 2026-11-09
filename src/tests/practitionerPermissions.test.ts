import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectivePractitionerPermissions } from '../shared/practitionerPermissions';
import { authorizedPair } from '../server/conversations';

test('strict permissions require exact persisted booleans', async () => {
  for (const value of [undefined, null, false, 'true', [], {}, {canDirectMessageClients: 'true', requireAdminSummaryReview: 'false'}]) {
    const p = effectivePractitionerPermissions(value);
    assert.equal(p.canDirectMessageClients, false);
    assert.equal(p.requireAdminSummaryReview, true);
  }
  assert.equal(effectivePractitionerPermissions({canDirectMessageClients:true}).canDirectMessageClients,true);
  assert.equal(effectivePractitionerPermissions({requireAdminSummaryReview:false}).requireAdminSummaryReview,false);
});
test('actual conversation helper rechecks permission, assignment and consent in both directions', async () => {
  const records: Record<string, any> = {
    client: {role:'client',activeStatus:'active',assignedAffiliateId:'practitioner',consentGiven:true},
    practitioner: {role:'affiliate',activeStatus:'active',practitionerRole:'senior_astrologer'},
  };
  const db = {doc:(path:string)=>path.split('/')[1]} as any;
  const tx = {getAll:async (...ids:string[])=>ids.map(id=>({id,exists:!!records[id],get:(key:string)=>records[id]?.[key]}))} as any;
  for (const permissions of [undefined, {}, {canDirectMessageClients:false}, {canDirectMessageClients:'true'}, {canDirectMessageClients:true}]) {
    records.practitioner.permissions=permissions;
    for (const [from,to] of [['client','practitioner'],['practitioner','client']]) {
      if (permissions?.canDirectMessageClients === true) await authorizedPair(db,tx,from,to);
      else await assert.rejects(authorizedPair(db,tx,from,to),/not authorized/);
    }
  }
  for (const patch of [{consentWithdrawn:true},{consentGiven:false},{assignedAffiliateId:'other'},{activeStatus:'suspended'}]) {
    const original={...records.client};Object.assign(records.client,patch);
    await assert.rejects(authorizedPair(db,tx,'practitioner','client'));
    records.client=original;
  }
});
