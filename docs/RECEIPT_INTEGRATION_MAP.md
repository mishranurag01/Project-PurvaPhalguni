# Receipt integration map

## Current application names and routes

Receipt functionality is organized under `packages/receipts/`, with receipt-oriented service, route, page, and test names. The Node API exposes:

- `GET /api/receipt/verify` for the public, allowlisted verification lookup.
- `GET /api/bookings/:id/receipt/status` for the owner's acknowledgement status.
- `POST /api/bookings/:id/receipt/issuance` for the separately gated issuance workflow.

The public verification page is `public/receipt-verification.html`. Receipt signing and issuance remain disabled unless the protected server configuration explicitly enables them. The ordinary manual UPI payment receipt is a separate workflow.

## Affiliate portal

Affiliate bulletins and payout reads are served by `src/server/affiliatePortal.ts` through authenticated server routes. `src/services/affiliatePortalService.ts` provides the client service. Affiliate acknowledgement writes are persisted; affiliate users cannot modify payout records.

## Persisted compatibility names — intentionally retained

The following historical identifiers remain because they may already exist in Firestore records, encrypted token envelopes, or deployed host configuration:

- Firestore collections: `pepperpottsIssuances` and `pepperpottsTokenHashes`.
- Current distributed rate-limit counter collection: `rateLimits` (replaces the former `pepperpottsRateLimits` name; old counter documents are not migrated).
- Token-envelope associated-data prefix: `pepperpotts-token:v1:`.
- Legacy environment aliases beginning `PEPPERPOTTS_*`.
- Public service catalog document path: `publicCatalog/vision`.
- Persisted service pricing property: `visionPricing`.

The historical identifiers above are compatibility identifiers, not current product, package, module, or API names. Do not rename them with a text replacement. `rateLimits` is the current operational collection name, not a legacy compatibility identifier. A future cleanup requires a planned data/configuration migration, compatibility reads during rollout, verification against existing records, and a rollback plan. The receipt-specific compatibility constants are centralized in `packages/receipts/receipt-legacy-compatibility.mjs`; the service-catalog identifiers remain part of the existing persisted catalog schema.

## Operational limits

This source map documents repository implementation only. It does not prove that production signing keys, certificates, environment variables, Cloudflare routing, or deployed services are configured. Receipt issuance must remain disabled until those operational controls have been reviewed and approved.
