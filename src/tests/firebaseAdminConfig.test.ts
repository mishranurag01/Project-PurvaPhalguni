import test from "node:test";
import assert from "node:assert/strict";
import { resolveFirebaseAdminProjectId } from "../server/firebaseAdmin";
test("production Firebase Admin refuses an implicit project fallback", () => {
  assert.throws(() => resolveFirebaseAdminProjectId({ NODE_ENV: "production" }), /FIREBASE_PROJECT_ID must be explicitly configured/);
});
test("production Firebase Admin uses only the explicitly configured project", () => {
  assert.equal(resolveFirebaseAdminProjectId({ NODE_ENV: "production", FIREBASE_PROJECT_ID: "purvaphalguni092" }), "purvaphalguni092");
});
test("non-production retains the documented local project fallback", () => {
  assert.equal(resolveFirebaseAdminProjectId({ NODE_ENV: "test" }), "purvaphalguni092");
});
