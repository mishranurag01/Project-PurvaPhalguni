# Studio font assets

Self-hosted Latin variable WOFF2 subsets, normal style, weights 400–700:

- Inter: 48,256 bytes, from Google Fonts `https://fonts.gstatic.com/s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2`.
- Playfair Display: 38,404 bytes, from Google Fonts `https://fonts.gstatic.com/s/playfairdisplay/v40/nuFiD-vYSZviVYUb_rj3ij__anPXDTzYgA.woff2`.

Both are licensed under the SIL Open Font License 1.1. The original license/copyright notices are included alongside each asset (from the Google Fonts `ofl/inter` and `ofl/playfairdisplay` directories).

`editorial.css` uses `font-display: swap` and system fallbacks. Other scripts and unsupported characters fall back to system fonts. Vite's explicit `?inline` keeps the font data inside the existing cached public CSS artifact; no font CDN runtime requests, service-worker changes or dependency installations are required.
