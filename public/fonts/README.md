# Public website fonts

Self-hosted WOFF2 files from the exact Google Fonts CSS request previously in
`index.html`, downloaded on 2026-11-14. Family names, requested weights/styles,
Unicode ranges and `font-display: swap` are preserved in `public-fonts.css`.
No runtime CDN requests are needed. All five families use the SIL Open Font
License 1.1; original copyright/license notices are included per family.

`manifest.json` records the source stylesheet, each source URL, byte size and
SHA-256. Font files are unchanged upstream bytes; filenames use content hashes.
Sources are build-time provenance, not endpoints the website requests.

To update, review upstream font/license changes, regenerate the same requested
families/styles and update the manifest. Never add remote font imports or
preconnects to the website.
