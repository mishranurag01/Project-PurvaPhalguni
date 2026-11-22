# Pepperpotts QR and signature verification

The transferred contract uses a random 256-bit verification token. Persistent lookup stores a SHA-256 token hash and returns only the acknowledgement reference, issuance date, service, paid amount/currency, and current status. The PDF has a separate embedded CMS signature that is checked against the exact signed byte ranges before delivery. QR validation confirms the server record; it does not prove that paper bearing a copied QR is authentic.

PurvaPhalguni does not currently expose a Pepperpotts verification route or issue these acknowledgements. The static verification page is preserved under `packages/pepperpotts/verification/`, but is not served by VISION; the demo HTTP server was not integrated. A public verification page and API must be reviewed for disclosure, privacy-safe responses, HTTPS, CSP/referrer behavior, distributed rate limits, and operational monitoring before activation.

Automated checks run with `npm run test:pepperpotts`. They cover token rejection, privacy minimization, lifecycle status, access denial, persistence behavior in the isolated test adapter, CMS integrity, and signed-byte tampering. Production still requires the controls listed in [the integration candidate guide](pepperpotts-readme.md) and [the integration map](../P5-PEPPERPOTTS-INTEGRATION-MAP.md).
