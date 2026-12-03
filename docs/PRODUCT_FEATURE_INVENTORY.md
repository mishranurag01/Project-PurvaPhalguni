# PurvaPhalguni feature inventory — product-owner review

This inventory describes the existing product, not a redesign or a new roadmap. Visual identity, celestial hero, Observatory, Ayurveda content, six-service animation cadence, pricing hierarchy and navigation remain owner-controlled. An implemented screen is not proof that its external provider/backend is live.

| Section | What it does | Boundaries preserved |
| --- | --- | --- |
| Intro and celestial hero | Presents the PurvaPhalguni identity, observatory illustration, introductory sequence and exploration/booking actions | Existing artwork, wording, motion and layout preserved |
| Public navigation | Moves among Observatory, medical astrology, cartomancy, insights, about/ethics, sign-in and booking | Existing desktop/mobile destinations preserved |
| Observatory / current sky | Resolves browser/IP/manual location, requests the current-moment chart, offers chart/divisional views and Dasha timeline, and displays calculation/error states | Current sky is not the visitor's birth chart; external calculation/location availability is separate from local UI verification |
| Ayurveda / Kapha, Pitta, Vata | Dedicated educational routes describe constitutions, classical references, tendencies and treatment context | Content and caveats retained; no medical claims/content edits or new diagnostic workflows |
| Ram Shalaka | Existing reflective/divinatory grid experience accessible from the public site | Interaction and presentation preserved |
| Sixfold Journey | Presents six existing services with auto-advancing, touch, drag/wheel and reduced-motion behavior | Existing service order, six-card loop, pause/resume behavior and visual identity retained |
| Services and INR pricing | Shared service catalog, service locks, current/strike-through pricing and booking actions | No price, discount, offer, currency or tier-policy changes |
| Booking wizard | Selects an existing service, collects required details, consent and preferred time; submits an idempotent unpaid request | No automatic appointment/payment confirmation; request and reservation are distinct |
| About, ethics, process, reviews, FAQ, footer | Explains the practice and expectations, shows published reviews/contact data and answers common questions | Owner content, public contact projection and privacy boundaries preserved |
| Sign-in and account creation | Firebase sign-in, role-verified portals, consent-aware client registration | No role-only authentication, administrator self-enrollment or demo privilege bypass |
| Client portal | Existing client account, consent, booking and shared-reading surfaces | Prototype/local service boundaries remain visible in source; not represented as fully live provider functionality |
| Affiliate portal | Existing assigned-client and practitioner workflows, private notes and reading summaries | Assignment/consent restrictions retained; notes remain private |
| Website Admin and Studio | Two shells around one shared administration workspace and Firebase resources | Website remains desktop-responsive; Studio keeps mobile-first navigation, installation and offline/safe-update facilities |
| Admin Dashboard | Summarizes requests, scheduled appointments, payment review and unread alerts | Summary derives from persisted records; loading/cache/errors remain explicit |
| Bookings & Consultations | Reviews requests, authorized cancellation, validated slot publication and confirmation | Existing slot conflicts, consent and payment/free-service checks preserved |
| Messages & Notifications | Shared Inbox/read receipts, message templates/manual WhatsApp launch, optional administrator device controls, delivery diagnostics | Messaging ingestion is not production-persisted; no automated client communications; email disabled |
| Clients & Assignments | Maintains client records and assignment/reassignment under server authorization | Existing consent and account-status controls retained |
| Services & Pricing | Edits one shared catalog, pricing tiers, durations, availability locks and button text | Version/conflict checks prevent silent cross-client overwrites |
| Payments & Refunds | Records/reviews supported manual financial workflow and audit details | Bank-evidence reconciliation does not constitute an online payment gateway; no fabricated refunds or money transfers |
| Affiliate Practitioners | Manages practitioners and supported reassignment/transfer workflows | Conflicting reservations and protected relationships remain checked |
| Website Content & Brand / Client Reviews | Edits supported shared content and review/publication data | No autonomous brand or editorial change |
| Astrology Workspace / Knowledge Centre / Research Workspace | Existing professional tools and reference/research surfaces | Presence does not prove external calculation integration or persisted research storage |
| Security & Audit Logs / Settings & Admin Account | Presents supported operational history and settings/account controls | Active membership is server-authoritative; client role labels do not confer access |
| Android administrator notifications | FCM-backed device registration, durable per-device jobs, retries, diagnostics and generic alerts | Code verified locally; live configuration/runtime/physical-device activation pending |
| Offline PWA and updates | Caches allowlisted public build artifacts, shows reconnect recovery and waits for old windows before worker activation | Private data/navigation/API responses are not added to the worker cache; no forced update during edits |
| Coordinated release | Produces paired website/Studio artifacts with shared revision/project/admin contract checks | Static hosting is not a deployed Express/Node worker; no automatic production deployment in this audit |

Client emails, SMS, automated WhatsApp, booking reminders and client push are deferred to GitHub Issue #30. Razorpay checkout/webhook ingestion and unsupported rescheduling remain disabled/absent; no business operation is fabricated to make a test pass.
