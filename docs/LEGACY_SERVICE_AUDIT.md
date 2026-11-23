# VISION legacy service disposition

This inventory records runtime reachability, not a claim that every feature is complete. The old `src/services/api/index.ts` barrel had no imports outside its own directory. Searches across `src`, `studio`, `scripts`, `tests`, and `packages` found no consumers of its 13 prototype domain services or `apiClient.ts`; those 15 files were removed. The one live module was Firebase authentication, moved to `src/services/identityAccessService.ts` as `IdentityAccessService`.

| Proposed logical area | Active implementation / disposition |
| --- | --- |
| IdentityAccessService | Firebase Auth and Firestore role checks in `src/services/identityAccessService.ts`; live public and Studio callers updated. Prototype user service removed. |
| AstrologicalChartService | Existing `JHoraService`, calculation provider, Observatory and chart route retained. The unused in-memory chart service was removed. The local calculation provider's stated external-JHora status remains a separate capability disclosure; no engine was replaced. |
| ConsultationRecordsService | `src/services/consultationRecordsService.ts` calls trusted `/api/clients/:id/notes` and `/api/clients/:id/summaries` endpoints. Practitioner and client portals now read/write through those endpoints and report failures instead of claiming an in-memory save. Prototype notes service removed. |
| AuditTrailService | Server-authored `administrationEvents` and existing audit hooks retained. Unused in-memory audit service removed. |
| ClientReviewsService | `administration/reviews` and its public projection retained. Unused in-memory review service removed. |
| BookingManagementService | `src/server/bookingManagement.ts`, booking request and Studio flows retained; `publicCatalog/vision` pricing and manual UPI evidence remain authoritative. Unused `executeMock()` booking service removed. |
| ConsentManagementService | Trusted consent API, Firebase rules, and `consentManagerService.ts` retained. Unused in-memory consent service removed. |
| MessagingService | Firestore-backed `src/services/studio/messaging.ts` and server ingestion retained. Unused in-memory message service removed. |
| PaymentProcessingService | Manual UPI merchant, claim, bank reconciliation and owner receipt flows retained. Unused `simulated_success`/`mock_pi_` payment service removed; no gateway was activated. |
| ResearchWorkspaceService | `administration/research_study` and `research_participants` records remain under trusted Studio administration. Unused in-memory research service removed. |
| PractitionerAssignmentService | Trusted `adminAffiliate.ts` and profile assignment policy retained. Unused in-memory assignment service removed. |
| ClientProfileService | Trusted `clientProfile.ts` and Studio client profile read/write retained. Unused in-memory client-profile service removed. |
| KnowledgeLibraryService | Existing Studio administration resources for study material retained. Unused in-memory study-material service removed. |
| PracticeConfigurationService | Studio administration records remain authoritative. `PracticeStore` remains a local UI state/cache coordinator, with empty release defaults; the public catalog never obtains prices from bundled defaults. No duplicate configuration service was introduced. |

## Runtime isolation and compatibility

`src/services/demoData.ts` remains a development and test fixture. Public and Studio release builds alias the store-default module to empty release defaults; production Node processes select the same empty defaults before importing fixtures. The public six-card presentation fallback contains only non-transactional metadata, never prices or availability. An absent private Studio service record reads a validated published catalog; absent/invalid publications fail with 503. Legacy unversioned publications may still supply their persisted pricing, but never bundled prices.

The practitioner portal now fetches assignments, bookings, notes, and shared summaries from trusted routes. Local note and summary saves, fabricated bookings, and automatic chart prose no longer claim server success. The client portal loads its shared summaries from the trusted route. Administrator payout ledger and practitioner changes wait for confirmed administration writes; deactivation uses the trusted atomic route. The former permanent-purge control was removed because that route only deactivates access. Local-only automatic bulletins are not published by live practitioner creation or payout recording. The UI no longer marks a booking delivered through a local-only write.

The historical `#sixfold-journey` DOM anchor is retained for existing links and browser navigation. Receipt route paths, static verification page, package exports, Firestore collection names, token format, and issued references are retained as deployed compatibility identifiers. The old receipt environment names are accepted only when they do not conflict with the preferred names; see `RECEIPT_SIGNING_MIGRATION.md`. The active acknowledgement UI module uses receipt terminology. Historical documentation and test fixtures keep their original vocabulary where it describes past behavior or verifies compatibility.

## Remaining review area

`PracticeStore` still coordinates legacy administrator and portal presentation state. Production data operations must continue to use their trusted Firebase or server paths. Any future portal action that exists only in local memory must be treated as unavailable until a trusted persisted workflow is added; do not present a successful save for such an action. The existing JHora-facing labels should be reviewed against the actual external-engine connection before making a production capability claim.
