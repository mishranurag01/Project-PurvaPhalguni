import assert from "node:assert/strict";
import test from "node:test";
import {
  DEVELOPMENT_FIREBASE_PROJECT_ID,
  resolvePublicFirebaseConfig,
} from "../shared/firebasePublicConfig.ts";

const base = {
  apiKey: "",
  authDomain: "purvaphalguni092.firebaseapp.com",
  projectId: DEVELOPMENT_FIREBASE_PROJECT_ID,
  storageBucket: "purvaphalguni092.firebasestorage.app",
  messagingSenderId: "543885009758",
  appId: "1:543885009758:web:dev",
};

const productionConfig = {
  apiKey: "public-production-key",
  authDomain: "purvaphalguni.com",
  projectId: "purvaphalguni-production",
  storageBucket: "purvaphalguni-production.firebasestorage.app",
  messagingSenderId: "111111111111",
  appId: "1:111111111111:web:prod",
};

test("local builds keep the tracked development project", () => {
  const config = resolvePublicFirebaseConfig(base, {});
  assert.equal(config.projectId, DEVELOPMENT_FIREBASE_PROJECT_ID);
  assert.equal(config.authDomain, base.authDomain);
});

test("VITE_FIREBASE_CONFIG replaces the whole public config", () => {
  const config = resolvePublicFirebaseConfig(base, {
    VITE_FIREBASE_CONFIG: JSON.stringify(productionConfig),
  });
  assert.deepEqual(config, productionConfig);
});

test("individual variables override fields of the base config", () => {
  const config = resolvePublicFirebaseConfig(base, {
    VITE_FIREBASE_API_KEY: "public-key",
    VITE_FIREBASE_PROJECT_ID: "purvaphalguni-production",
    VITE_FIREBASE_AUTH_DOMAIN: "purvaphalguni.com",
  });
  assert.equal(config.projectId, "purvaphalguni-production");
  assert.equal(config.apiKey, "public-key");
  assert.equal(config.appId, base.appId);
});

test("a production build rejects the old Firebase auth hostname", () => {
  assert.throws(
    () => resolvePublicFirebaseConfig(base, {
      VITE_FIREBASE_CONFIG: JSON.stringify({ ...productionConfig, authDomain: "purvaphalguni-production.firebaseapp.com" }),
    }, { releaseEnvironment: "production" }),
    /branded Firebase auth domain/,
  );
});

test("a production build rejects the development project", () => {
  assert.throws(
    () =>
      resolvePublicFirebaseConfig(base, {
        VITE_FIREBASE_API_KEY: "public-key",
        VITE_FIREBASE_AUTH_DOMAIN: "purvaphalguni.com",
      }, { releaseEnvironment: "production" }),
    /must not use the development Firebase project/,
  );
});

test("a production build accepts an explicit production project", () => {
  const config = resolvePublicFirebaseConfig(base, {
    VITE_FIREBASE_CONFIG: JSON.stringify(productionConfig),
  }, { releaseEnvironment: "production" });
  assert.equal(config.projectId, "purvaphalguni-production");
});

test("an explicit smoke-build opt-in still allows the development project", () => {
  const config = resolvePublicFirebaseConfig(base, {}, {
    releaseEnvironment: "production",
    allowDevelopmentProject: true,
  });
  assert.equal(config.projectId, DEVELOPMENT_FIREBASE_PROJECT_ID);
});

test("non-public fields and credential-shaped values are rejected", () => {
  assert.throws(
    () =>
      resolvePublicFirebaseConfig(base, {
        VITE_FIREBASE_CONFIG: JSON.stringify({
          ...productionConfig,
          privateKey: "secret",
        }),
      }),
    /non-public field/,
  );
  assert.throws(
    () =>
      resolvePublicFirebaseConfig(base, {
        VITE_FIREBASE_CONFIG: JSON.stringify({
          ...productionConfig,
          apiKey: "service_account",
        }),
      }),
    /non-secret/,
  );
});

test("invalid project IDs, auth domains and JSON fail closed", () => {
  assert.throws(
    () =>
      resolvePublicFirebaseConfig(base, {
        VITE_FIREBASE_PROJECT_ID: "INVALID PROJECT",
      }),
    /projectId/,
  );
  assert.throws(
    () =>
      resolvePublicFirebaseConfig(base, {
        VITE_FIREBASE_AUTH_DOMAIN: "https://example.firebaseapp.com/path",
      }),
    /authDomain/,
  );
  assert.throws(
    () =>
      resolvePublicFirebaseConfig(base, { VITE_FIREBASE_CONFIG: "{not-json" }),
    /valid JSON/,
  );
});
