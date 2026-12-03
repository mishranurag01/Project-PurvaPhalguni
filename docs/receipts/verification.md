# Signed receipt QR and signature verification

Signed acknowledgement PDFs carry a SHA-256 content hash, an embedded CMS signature over the PDF byte range, and an HMAC verification token. The QR code opens the approved verification origin; the page calls the privacy-limited public verification endpoint.

The static page is `/receipt-verification.html` and the public endpoint is `/api/receipt/verify`. The former browser-visible spellings of both are no longer served and no redirect is configured, so a QR printed against them would fail; issuance is configuration-gated (`RECEIPT_SIGNING_ENABLED`) and no issuance configuration ships in this repository. Internal runtime modules are `src/server/receiptServices.ts`, `src/server/receiptSigningService.ts` and `src/server/receiptRateLimit.ts`. Route mounting is implemented; deployed Cloudflare/Render routing still needs verification.

The endpoint exposes no owner identity. It returns only verification status, amount, service type, issue date and document hash. Invalid, revoked or unknown tokens receive controlled outcomes. Missing shared rate-limit storage fails closed; signing and issuance remain configuration-gated.

Use preferred `RECEIPT_*` protected settings as described in [the signing migration guide](../RECEIPT_SIGNING_MIGRATION.md). Legacy aliases, historical token-key versions, package names and persisted identifiers remain compatibility contracts, not unfinished internal renames.

Tokens include version, acknowledgement ID, booking ID, issue time, nonce and signature. Persisted token material is recoverable through the configured AES-GCM key ring. Keep historical key versions during migration and validate old QR codes before enabling issuance.

The package preserves multilingual fonts and the original letterhead. A known one-page A4 limit is enforced; it does not silently overflow into a second page. A tampered PDF must fail embedded signature verification even if its QR still identifies an existing acknowledgement.
