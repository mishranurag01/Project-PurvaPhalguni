# Pepperpotts integration candidate

This directory contains an isolated acknowledgement engine integrated from Lemonade's `Pepperpotts` branch. The package preserves the original `PurvaPhalguni Letterhead.pdf`, A4 PDF rendering, embedded CMS signing and byte-integrity verification, QR token verification contracts, authoritative booking adapters, and receipt access controls.

## Status

This is a review candidate only. It is not mounted in the PurvaPhalguni API, Cloudflare Worker, browser application, or deployment configuration. Production issuance and lifecycle changes are unavailable because no route is connected. The local development adapter exists only to support isolated tests. The Lemonade demo HTTP server, its issuance UI, local JSON state, and development signing credentials were not copied. The QR verification page is included under `packages/pepperpotts/verification/` for review, but is not served by VISION.

The booking wizard's final stage continues to use the existing bank-verified payment receipt workflow. Its compact Download PDF / Print controls are shown only from the server payment view when a verified receipt is ready. They do not issue or imply a Pepperpotts acknowledgement.

The Firestore adapter is an injected boundary and is not yet a safe PurvaPhalguni production adapter. It cannot be activated until the blockers in [the integration map](../P5-PEPPERPOTTS-INTEGRATION-MAP.md) are resolved and reviewed.

## Tests

Install the package's dependencies, then run:

```sh
npm --prefix packages/pepperpotts install
npm --prefix packages/pepperpotts test
```

The test suite covers contract validation, authoritative eligibility, server-evidence projection, access authorization, QR privacy and lifecycle records, PDF signing integrity, and tamper detection. Test keys are generated in temporary directories and are not stored in the repository.

## Production gate

Do not enable issuance until all of these are established and reviewed:

- Fresh Firebase identity verification and explicit owner/admin authorization policy.
- Independently reconciled payment evidence plus an explicit service-acceptance event and authoritative ledger date.
- Transactional issuance/token-hash persistence, protected token recovery, append-only audit history, and distributed abuse controls.
- Managed signing key and certificate trust/rotation policy, with operational monitoring.
- Approved acknowledgement wording, public QR disclosure, retention policy, and safe HTTPS routes.

Never use a customer-submitted payment reference as payment evidence, infer acceptance or ledger dates, expose signing material, or use the development adapter/certificate for production.
