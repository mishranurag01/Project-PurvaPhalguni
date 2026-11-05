# Practitioner Studio staging backend plan — approval required

Prepared 2026-10-31. **Plan only: no deployment, provisioning, billing change,
production Firebase access, DNS change or paid service activation was performed.**
The existing frontend remains Vite/React on Cloudflare Pages. Express/Firebase
Admin needs a trusted Node runtime; serving the static build alone is not an API.

## Recommended topology and no-cost alternative

Proposed after explicit owner approval:

```
Isolated staging Pages frontend
  /api/bookings (explicit unpaid workflow)
  /api/studio/** (authenticated admin APIs)
       -> small allowlisted Pages Function proxy (no caching)
       -> isolated Node/Express service on Cloud Run
       -> isolated staging Firebase Auth + Firestore
```

Use a separate synthetic-data Firebase/Google Cloud project, never the production
project configured in the current browser JSON file. Within staging, desktop and
future Studio clients share that staging Auth and database. The owner can use the
same email but must receive explicitly bootstrapped staging admin membership;
production UID/session records or service-account keys are not copied.

Cloud Run is a proposal, **not an assertion of free hosting**. It offers
usage-based compute with a free allowance that depends on billing configuration,
region and shared billing-account consumption; builds, artifact storage and
networking can add charges. Owner approval to attach billing/Blaze and activate
any chargeable service is mandatory. See [official Cloud Run pricing](https://cloud.google.com/run/pricing)
and [Firebase pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans).

If that approval is not given, continue with local Auth/Firestore emulators and a
local Node server. This is the only no-cloud-spend configuration verified here.
Do not promise a persistent external Express backend using Spark/static Pages
alone. An already-approved existing Node host may be assessed as an alternative;
its credentials, isolation, limits and charges need separate review.

## Cost controls proposed for the owner to approve

| Component | Proposed staging limit / policy |
| --- | --- |
| Pages frontend | Existing static build; no production-domain change; controlled staging/preview branch |
| Pages proxy | Forward only allowed Studio endpoints and unpaid request POST; never cache private responses; no KV/D1/Durable Objects |
| Cloud Run | Request-based billing; minimum instances 0; maximum instances 1 initially; modest 1 vCPU / 512 MiB starting allocation, verified under load before use |
| Traffic | Two test operators and at most ten synthetic clients initially; short scheduled acceptance sessions; do not publish intake broadly |
| Auth | Email/password or existing approved Google sign-in; no SMS/phone billing feature |
| Firestore | One explicitly selected native/default staging database and region; bounded fixtures and listeners; delete synthetic fixtures under approved retention policy |
| Build / artifacts / logs | Minimize build frequency, retention and log volume; no private request bodies, tokens, bank references or birth details in logs |
| Monitoring | Owner-approved small monthly budget with staged alerts; project-specific usage review before/after each acceptance session |

Minimum instances 0 permits scale-to-zero; keeping instances warm costs more.
[Cloud Run minimum-instance documentation](https://docs.cloud.google.com/run/docs/configuring/min-instances)
explains the tradeoff. A maximum instance count limits scaling, **not total
charges**. Build/storage/network costs need separate accounting.

Pages Functions consume the Workers request allowance rather than being unlimited
static traffic. Confirm the account's current plan and shared allowance before
use; do not upgrade it automatically. [Official Pages Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/).

Firestore reads/writes, security-rule dependent reads and snapshot reconnects all
matter. Admin and Studio can hold separate subscriptions; close unused test tabs
and keep fixture counts small. Free confirmation has no bank-credit write, but
still reads consent/catalog/schedule data and writes booking, lock, slot, audit
and notification records. Transaction retries add operations. Estimate from
measured emulator transaction counts and current region-specific rates, not just
API-call counts. [Official Firestore billing](https://firebase.google.com/docs/firestore/pricing).

**Alerts-only budgets are notifications, not a stop switch.** Review any available
service-specific spend-cap support separately; do not assume it covers all costs
or can safely interrupt transactions. Define who turns the staging feature flag
off, pauses testing and reviews billing if an alert fires.
[Official Firebase budget documentation](https://firebase.google.com/docs/projects/billing/budget-alerts).

## Implementation prerequisites before an approved staging release

1. Choose region, staging project, host and budget. Confirm native Firestore
   edition/SDK compatibility and any cross-region egress/residency requirements.
   No live instance query was made for this plan.
2. Build an explicit staging browser configuration pointing to **staging** Auth
   and Firestore. The checked-in current browser JSON is not silently overwritten.
   Select exact allowed Auth domains/origins and bootstrap test admins via the
   trusted project-owner process. Disable demo-role UI in staging.
3. Prepare a reproducible Node entry/build. The current `npm start` runs raw
   TypeScript and is not a reviewed production container launcher. Compile/bundle
   a dedicated Studio API entry (or explicitly use a reviewed TS runtime), bind
   `$PORT`, and expose only hardened routes. Do not expose development Vite or
   legacy PracticeStore auth/payment/settings routes as staging authority.
4. Configure a keyless runtime identity using Application Default Credentials,
   scoped only to staging Auth token verification/user reads and the necessary
   staging Firestore access. Review IAM least privilege; Firebase Admin bypasses
   rules. No service-account JSON in Pages, browser bundles, git or chat.
5. Implement the Pages Function as a narrowly allowlisted HTTPS proxy to a fixed
   backend origin, forwarding Authorization and necessary content headers only.
   Reject unexpected methods/paths, limit body sizes/timeouts, preserve response
   codes, never follow untrusted redirects, redact logs and enforce no-store.
   No dynamic target URL from request data. A `_redirects` rule alone is not the
   authenticated proxy design. Current frontend API calls are same-origin and
   require this proxy or an explicitly reviewed API-base-url change.
6. Even if Cloud Run permits public HTTPS invocation, **every privileged request
   still requires Firebase ID-token verification and server role checks**; the
   proxy origin is not authorization. Consider a separately reviewed IAM proxy
   identity if required, without putting secrets in the client. CORS allows only
   exact staging origins; it is not an access-control substitute.
7. Apply reviewed rules/indexes **only to the approved staging project**. Run the
   emulator suite first. Verify admin/client/affiliate access, consent timestamp
   changes and client-scoped affiliate queries against that staging schema.
8. Start with `STUDIO_BACKEND_ENABLED=false`, empty receiving-account allowlist,
   no Razorpay secrets/routes enabled and no automatic deployment hook. Seed only
   synthetic enabled paid/free services, locked medical services and test staff.
   Do not change production pricing or service locks.
9. Review the authoritative bank export format and independent operator process.
   The current import CLI refuses real projects: a separately approved staging
   ingestion path, authenticated operator and allowlisted receiving-account alias
   are prerequisites for real statement testing. Fixture hashes are not proof of
   a real bank-issued statement. No real transfer is needed for initial staging.

## Acceptance run and rollback (after separate deployment approval)

- Record exact candidate commit, project IDs, routes and configuration; verify
  all references point to staging. Get explicit deployment/provisioning approval
  before executing cloud commands. This document does not grant that permission.
- Run lint/build/test:all and a browser/mobile pass before uploading anything.
  Browser/device acceptance was not available in this development environment.
- Verify paid and ₹0 requests, denied fake paid flags, paid quotes repriced to
  zero, free quotes repriced/locked, competing slot IDs, duplicate credit use,
  consent withdrawal/regrant and a revoked administrator.
- For ₹0, require both server-frozen zero quote and current enabled zero catalog;
  expect `paymentStatus=not_required`, no bank claim/payment verification and no
  payment-verified alert. Both price and slot checks are transactional.
- Confirm free and paid cases use the same slot lock and consent checks. A
  withdrawal acknowledged before confirmation must block older request consent,
  even after regrant. Test clients without an affiliate assignment too.
- Check 320/375/768px viewports, keyboard progression, focus/error messages, empty
  catalogs, changed prices/locks, token restoration and network retry behavior.
- Rollback: turn the staging feature flag off to block new writes, pin/revert the
  staging API/frontend to the last reviewed commit and preserve audit evidence.
  Do not delete authoritative bank or booking evidence to make a test pass.
- Review measured operation/compute/logging use, then disable idle staging if
  testing is finished. Do not promote, merge or attach production domains here.

## Decisions still requiring owner approval

Hosting/billing or use of an existing approved host; project/edition/region and
residency; monthly budget/alerts and shutdown owner; exact staging domain and
proxy exposure model; IAM/operator access; bank export source/format and a
real-project ingestion path; retention/deletion; migrations of legacy bookings;
post-confirmation consent/reversal handling, refunds and rescheduling policies;
and eventual staging deployment. None is automatically approved by this plan.
