/**
 * LIMITATION: this benchmark runs in Node, not Workerd. Node CPU time is only a
 * proxy and does not prove Cloudflare Worker CPU or subrequest usage; actual
 * Worker measurements require Workerd or an owner-approved staging deployment.
 * The webhook signature is computed with the same Web Crypto HMAC the Worker
 * adapter verifies with, so the measured hashing matches production code.
 */

import { hmacSha256Hex } from "../deploy/payments/crypto";
import { generateKeyPairSync, sign as nodeSign } from "node:crypto";

import { verifyFirebaseIdToken } from "../deploy/payments/auth";
import { FirestoreRest } from "../deploy/payments/firestore";

const PROJECT = "measure-project";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwk = { ...(publicKey.export({ format: "jwk" }) as JsonWebKey), kid: "k1" };
const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();

const tokenFetch = (async () =>
  Response.json(
    { keys: [jwk] },
    { headers: { "cache-control": "public, max-age=300" } },
  )) as typeof fetch;

function idToken(): string {
  const now = Math.floor(Date.now() / 1000);
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const unsigned = `${enc({ alg: "RS256", kid: "k1" })}.${enc({
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    sub: "client-1",
    user_id: "client-1",
    iat: now - 30,
    exp: now + 3600,
    auth_time: now - 300,
  })}`;
  const signature = nodeSign("RSA-SHA256", Buffer.from(unsigned), privateKey);
  return `${unsigned}.${signature.toString("base64url")}`;
}

function cpuMicros(): number {
  const usage = process.cpuUsage();
  return usage.user + usage.system;
}

async function measure(label: string, iterations: number, run: () => Promise<unknown>) {
  await run();
  const before = cpuMicros();
  const wallStart = process.hrtime.bigint();
  for (let index = 0; index < iterations; index += 1) await run();
  const cpu = (cpuMicros() - before) / iterations;
  const wall = Number(process.hrtime.bigint() - wallStart) / 1000 / iterations;
  console.log(
    `${label}: cpu ${cpu.toFixed(1)} µs/op, wall ${wall.toFixed(1)} µs/op`,
  );
}

const token = idToken();
await measure("Firebase ID token verify (JWK cached)", 300, () =>
  verifyFirebaseIdToken(token, { projectId: PROJECT, fetch: tokenFetch }),
);

const secret = "webhook-secret";
const body = JSON.stringify({ event: "payment_link.paid", payload: {} });
await measure("Webhook HMAC verify + parse", 300, async () => {
  const signature = await hmacSha256Hex(secret, body);
  return { body, signature };
});

const firestore = new FirestoreRest({
  projectId: "measure-project",
  clientEmail: "service@measure-project.iam.gserviceaccount.com",
  privateKey: pem,
  fetch: (async () => Response.json({ access_token: "t", expires_in: 3600 })) as typeof fetch,
});
await measure("Service-account JWT sign (token cached after first)", 300, () =>
  (
    firestore as unknown as { accessToken(): Promise<string> }
  ).accessToken(),
);

console.log(
  "Note: this is Node CPU time. Workerd CPU time must be measured after an owner-approved deploy.",
);
