# Testing guide — PurvaPhalguni

Commands are the package scripts; do not invent ad-hoc runners. CI uses Node 24
and installs with `npm ci`.

## Fast local gate (no emulators)

```bash
npm ci
npm run lint                 # tsc --noEmit
node --import tsx --test src/tests/firebasePublicConfig.test.ts
npm run test:supply-chain
npm run check:supply-chain
npm audit --audit-level=moderate
```

The authoritative suite is `npm run test:all`, which starts the Auth and
Firestore emulators. `npm test` includes the same files and therefore also
requires the emulator environment: run outside it, its emulator-only suites
fail their preconditions by design rather than silently passing.

`npm test` runs an explicit file list, so a new test must be added to the
`test` script to run in CI.

## Full gate (emulators, Java required)

```bash
npm run test:all             # auth + firestore emulators, then rules tests
npm run test:rules           # firestore.rules only
npm run test:payment-gateway:emulator
npm run test:firestore-backup:emulator
```

`test:all` downloads `firebase-tools` on first run. If Java is missing the
emulator cannot start; that is an environment failure, not a product failure.

If the machine sets `HTTP_PROXY` and `NODE_USE_ENV_PROXY=1` (sandbox computers
do), Node sends loopback requests through the proxy and
`src/tests/developmentAccess.test.ts` fails with `ERR_INVALID_ARG_VALUE` for its
spoofed `Host` header. Run the suites with `127.0.0.2` in `NO_PROXY`:

```bash
NO_PROXY="localhost,127.0.0.1,127.0.0.2,::1" npm run test:all
```

## Runtime and release checks

```bash
VITE_FIREBASE_API_KEY=<public-key> npm run build
ADMIN_RELEASE_ENV=production VITE_FIREBASE_API_KEY=<key> npm run build   # must fail on the dev project
npm run test:production-runtime   # API proxy + admin config + production startup
npm run test:render:startup       # Render-mode startup, /healthz, ingress denial
npm run test:staging:ingress
npm run test:hybrid:runtime
```

## Browser checks (need Chromium and a running stack)

```bash
npm run test:headers:browser
npm run test:public:browser
npm run test:booking:browser
npm run test:booking:runtime:browser
npm run test:studio:pwa:browser
```

## Receipt package

```bash
npm run test:receipt
```

## What each layer proves

| Layer | Proves |
| --- | --- |
| `lint` | Types and module boundaries compile |
| `npm test` | API contracts, authorization, validation, booking/payment logic |
| `test:security` | Rate limits, budgets, consent evidence, admin security |
| `test:all` + `test:rules` | Firestore rules match the documented access model |
| Backup tests | Encrypted backup format, restore guards, emulator round trip |
| Production runtime | Fail-closed startup and health semantics |
| Browser suites | Real UI flows and security headers in a browser |

## Baseline expectation

On `pre-production` (`d9c584f`) `npm run lint` passes and `npm test` exits 0.
Suites that require the emulator skip themselves with an explicit message when
run outside `test:all`; they are not silently passing.
