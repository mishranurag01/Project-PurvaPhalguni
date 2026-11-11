# Security policy

## Reporting a vulnerability

Do not disclose exploit details, credentials, or personal data in public issues or pull requests. If GitHub private vulnerability reporting is enabled for this repository, use **Security → Report a vulnerability**. Otherwise, ask a repository maintainer to establish a private reporting channel without posting sensitive details. No dedicated security email or response-time commitment is established in this repository.

Include the affected revision, component, impact, prerequisites, and minimal reproduction using synthetic data. Redact tokens and personal information. Test only systems and accounts you are authorized to assess; avoid accessing others' records, disrupting services, or sending real payments/notifications. Coordinate public disclosure with the maintainer after remediation.

If a secret is exposed, notify the owner privately so it can be revoked or rotated. Removing it from a file does not invalidate it or remove it from Git history.

## Supported versions

The project is under active development; `package.json` currently identifies it as private version `0.0.0`. No versioned security-support or backport schedule is documented. Report findings against the current maintained code and include the exact commit. Maintainers must confirm the affected deployed revision and remediation scope; historical branches are not implicitly supported.

## Authentication and authorization

Firebase identity verification and server-side authorization protect trusted API operations. Production identity must not depend on selected UI roles, demo accounts, or client-supplied permission fields. Development-only legacy session support is not a production authentication substitute.

Access depends on active membership, role, resource ownership/assignment, and applicable consent and practitioner permissions. Client-facing summaries and private practitioner notes have different access boundaries. Preserve fail-closed checks and regression tests for revoked, inactive, unassigned, and cross-account access.

Firestore rules are maintained in [`firestore.rules`](firestore.rules), with indexes in [`firestore.indexes.json`](firestore.indexes.json). Test rule changes with demo emulators through `npm run test:all`. Firebase Admin operations bypass Firestore rules, so API authorization and least-privilege backend credentials are also required. Never deploy permissive rules to unblock development.

## Secrets and deployment boundaries

- Keep service-account credentials, proxy tokens, payment credentials, and private API keys on trusted backend hosts or in approved secret stores. Never put them in frontend bundles, `VITE_` variables, logs, fixtures, or Git.
- Public Firebase web configuration identifies a project; it does not grant authorization. Rules, backend checks, and credential restrictions remain necessary.
- Local development uses loopback binding and explicit Host/Origin policy. Remote development requires bounded opt-in; do not disable the guard or use wildcard credentialed CORS.
- Cloudflare Pages artifacts, Worker ingress, and the Render staging backend have separate responsibilities. Preserve exact origin/route allowlists, proxy authentication, request limits, security headers, and guarded wake-up behavior.
- Staging credentials and data must remain isolated from production. Keep feature gates and Render Auto-Deploy settings consistent with the approved runbook. Changes to DNS, hosting, Firebase rules/indexes, IAM, or release activation require owner authorization.
- Studio's service worker is intended to cache the public shell, not authenticated API responses or private records. Offline UI must not grant access without reauthorization.

See [coordinated release requirements](docs/COORDINATED_ADMIN_RELEASE.md), [Render staging setup](docs/RENDER_STAGING_SETUP.md), [ingress restrictions](docs/CLOUDFLARE_STAGING_INGRESS.md), and [local development policy](docs/security/DELTA_LOCAL_DEVELOPMENT.md). Operational reports describe checks at particular revisions; they are not certifications or guarantees about deployed systems.

## Sensitive data and medical boundaries

Birth date/time, precise location, contact details, consultation concerns, messages, and practitioner notes can be sensitive. Collect only what is necessary, respect consent and access boundaries, and use synthetic data in tests, screenshots, support requests, and reports. Do not add private records to browser caches or local storage. Non-sensitive appearance preferences are separate from client records.

Do not promise deletion, retention periods, regulatory compliance, or medical-record protections beyond verified implementation and owner-approved policy. Legal obligations, retention/deletion procedures, and incident response ownership need explicit operational review.

Astrology and cartomancy do not diagnose, treat, prevent, or cure disease and must not replace qualified medical care. The platform must not be represented as an emergency service or a certified medical system.

> The sky is a map, not a verdict.
