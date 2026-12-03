# PurvaPhalguni

> The sky is a map, not a verdict.

PurvaPhalguni brings sidereal astrology, symbolic cartomancy, and consultation management into one platform. Its public website and practitioner Studio share domain logic, administration components, and backend services.

## Current features

- **Public website:** Observatory charts and location controls, zodiac UI, daily horoscope and Panchang through a FreeHoroscopeAPI adapter, service information, booking requests, and About and policy pages.
- **Account workflows:** client and practitioner portals, profiles, consent, assigned-client access, messaging, and shared reading summaries through authenticated backend routes.
- **Studio PWA:** responsive workspaces for bookings, messages, services, practitioners, and administration; account settings; dark/light/system appearance; keyboard and reduced-motion support; installation and a public-shell offline fallback.
- **Shared administration:** permission controls, audited resource updates, revision-conflict handling, pricing publication, and payout ledger entries. Recording a payout does not transfer money.
- **Online booking checkout:** the payment-critical path runs in a dedicated Cloudflare Worker (`deploy/payments/`) that verifies the Firebase identity, binds the amount to the published catalog, verifies signed webhooks, and settles order, booking and payment evidence in one transaction. The browser layer is `src/services/payments/paymentGateway.ts`; see [docs/PAYMENT_GATEWAY_WORKER.md](docs/PAYMENT_GATEWAY_WORKER.md). It stays fail-closed until the Worker is configured and deployed.

These features are implemented in source; availability depends on backend configuration and release gates. Online checkout requires the payment gateway Worker plus its server-side secrets, and the legacy `POST /api/bookings` route stays disabled with `503 SECURE_CHECKOUT_NOT_CONFIGURED` in production. Broader messaging pagination/read receipts and production activation of other gated services are not implied. Physical-device and assistive-technology acceptance remain separate from browser automation. See the [feature audit](docs/UNFINISHED_FEATURES_AUDIT.md) and [Studio acceptance notes](docs/STUDIO_UIUX_PHASE4.md).

## Stack and architecture

React and TypeScript power both Vite frontends, with Tailwind CSS, Motion, and CSS/SVG artwork for presentation; no WebGL/Three.js scene is part of the current build. A Node.js/Express API verifies Firebase identity and authorizes access to Firestore. `PracticeStore` is a synchronized in-memory view, not a second database.

| Location | Responsibility |
| --- | --- |
| `src/components/`, `src/features/` | Public website, portals, and shared administration |
| `studio/` | Independently built Studio shell and PWA |
| `src/services/`, `src/shared/` | Data access, domain contracts, and shared policies |
| `src/server/` | Authentication, authorization, and trusted API operations |
| `deploy/` | Staging proxy, wake-up, and migration ingress configuration |
| `firestore.rules`, `src/tests/` | Database access policy and regression tests |

Cloudflare Pages serves static frontend artifacts; the repository also contains a Cloudflare Worker ingress and Render staging backend configuration, including guarded wake-up requests and a secret-authenticated proxy. Firebase supplies authentication and data storage. Configuration files describe intended deployment boundaries, not proof of live activation. See [coordinated releases](docs/COORDINATED_ADMIN_RELEASE.md), [Render setup](docs/RENDER_STAGING_SETUP.md), and [staging ingress](docs/CLOUDFLARE_STAGING_INGRESS.md).

## Local development

Use Node.js 24, npm, and Java 21 for Firebase emulators, matching CI.

```bash
npm ci
npm run dev
```

The public development server binds to `http://127.0.0.1:3000`. Review `.env.example` before creating local configuration: its demo values are placeholders, and `VITE_` variables are public. Keep private credentials out of the checkout and use synthetic data.

For the authenticated local Studio stack, run separately:

```bash
npm run studio:local
```

This starts demo Auth/Firestore emulators, seeds synthetic accounts, serves the API on loopback port 3001, and Studio on `http://127.0.0.1:3100`. Ordinary Studio builds target local emulators; release builds require explicit Firebase configuration. Do not point local tests at production.

## Verification

| Command | Purpose |
| --- | --- |
| `npm run lint` | TypeScript checking (`tsc --noEmit`; no separate ESLint script) |
| `npm run build:admin` | Build public website and Studio |
| `npm run test:all` | Unit/API/security tests and Firestore rules under demo emulators |
| `npm run test:public:browser` | Public website browser regressions |
| `npm run test:studio:qa:browser` | Studio accessibility, responsive layout, and dialog checks |
| `npm run test:admin:browser` | Authenticated shared-administration browser checks |
| `npm run test:studio:pwa:browser` | PWA lifecycle and cache-privacy checks |

Browser tools are isolated in `tools/browser/`; consult the [contribution guide](CONTRIBUTING.md) for setup and additional suites.

## Ethical boundaries

Astrology and cartomancy are reflective practices, not medical evidence. They must not diagnose, treat, prevent, or cure illness, predict clinical outcomes, or replace qualified medical care. Health-adjacent content must retain clear non-diagnostic language. Birth details, location, consultation concerns, and private notes require careful handling; see the [security policy](SECURITY.md).

Contributions: [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).
