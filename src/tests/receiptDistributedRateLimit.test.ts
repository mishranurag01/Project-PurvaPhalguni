import test from "node:test";
import assert from "node:assert/strict";
import { createFirestoreReceiptLimitStore, enforceReceiptLimit, type SharedLimitStore } from "../server/receiptRateLimit";
import { LEGACY_RATE_LIMIT_COLLECTION } from "../../packages/receipts/receipt-legacy-compatibility.mjs";

test("Firestore shared store enforces rolling limits, expiry, and identity isolation under concurrency", async () => {
  let now = 1000; const docs = new Map<string, any>(); const locks = new Map<string, Promise<void>>();
  const db: any = { doc: (path: string) => ({ path }), runTransaction: async (fn: any) => {
    let unlock!: () => void; const previous = locks.get("db") || Promise.resolve(); const gate = new Promise<void>(r => unlock = r); locks.set("db", previous.then(() => gate)); await previous;
    try { return await fn({ get: async (ref: any) => ({ exists: docs.has(ref.path), get: (k: string) => docs.get(ref.path)?.[k] }), set: (ref: any, v: any) => docs.set(ref.path, v) }); } finally { unlock(); }
  } };
  const store = createFirestoreReceiptLimitStore(db, "x".repeat(32), () => now);
  const results = await Promise.all(Array.from({length: 16}, () => store.consume("verification:ip-a", 15, now, 60_000)));
  assert.equal(results.filter(x => x === 0).length, 15); assert.ok(results.some(x => x > 0));
  assert.equal(await store.consume("verification:ip-b", 15, now, 60_000), 0);
  now += 60_001; assert.equal(await store.consume("verification:ip-a", 15, now, 60_000), 0);
  assert.match([...docs.keys()][0], /^pepperpottsRateLimits\/[a-f0-9]{64}$/);
});

test("route limiter returns private 429 with Retry-After and fails closed on shared-store error", async () => {
  let code = 200; const headers: Record<string,string> = {}; const response: any = { setHeader:(k:string,v:string)=>headers[k]=v, status:(n:number)=>{code=n;return response}, json:()=>response };
  const limited: SharedLimitStore = { consume: async () => 11 };
  assert.equal(await enforceReceiptLimit(limited, "pdf", "uid:booking", response), false);
  assert.equal(code,429); assert.equal(headers["Retry-After"],"11"); assert.equal(headers["Cache-Control"],"no-store");
  const broken: SharedLimitStore = { consume: async () => { throw new Error("Firestore unavailable"); } };
  code=200; assert.equal(await enforceReceiptLimit(broken,"verification","ip",response),false); assert.equal(code,503);
});

test("store refuses missing/weak HMAC secret", () => {
  assert.throws(() => createFirestoreReceiptLimitStore({} as any, "weak"), /configuration is incomplete/);
});
