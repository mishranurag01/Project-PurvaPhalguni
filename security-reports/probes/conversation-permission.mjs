// Audit-authored probe: actual pure authorization helper, synthetic snapshots; no DB/network.
import assert from 'node:assert/strict';
import { authorizedPair } from '../../src/server/conversations.ts';
const records={
 client:{role:'client',activeStatus:'active',assignedAffiliateId:'practitioner',consentGiven:true,consentWithdrawn:false},
 practitioner:{role:'affiliate',activeStatus:'active',permissions:{canDirectMessageClients:false}},
};
const snapshot=id=>({id,exists:!!records[id],get:key=>records[id]?.[key]});
const db={doc:path=>path.split('/')[1]};const tx={getAll:async(...refs)=>refs.map(snapshot)};
const result=await authorizedPair(db,tx,'practitioner','client');
assert.equal(result.from.id,'practitioner');assert.equal(records.practitioner.permissions.canDirectMessageClients,false);
console.log(JSON.stringify({probe:'messaging-permission-revocation',authorized:true,permissionFlag:false,confirmation:'Actual helper permits conversation despite explicit disabled messaging permission.'}));
