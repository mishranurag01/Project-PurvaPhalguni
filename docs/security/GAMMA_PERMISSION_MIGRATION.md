# Gamma permission migration (plan only; no production access)

Before deployment, a trusted administrator must inventory every `users` document
with `role == affiliate`. Flag missing/non-map `permissions`, non-boolean
`canDirectMessageClients`, and non-boolean `requireAdminSummaryReview`. Do not
infer authorization from `practitionerRole`. No production records were queried
in this remediation; their identities/count are unknown. Repository demo practitioners
`user-affiliate-1`, `user-affiliate-2`, and `user-affiliate-3` already initialize
both flags explicitly through their saved permission objects; they require no
flag backfill. Existing saved records can differ from these seed definitions.

Dry-run output should contain UID and invalid field names only. For each flagged
field, propose `canDirectMessageClients: false` and
`requireAdminSummaryReview: true`. Obtain explicit administrator decisions for
accounts requiring different privileges. Preserve every already-valid boolean
and all unrelated fields. Never copy tier defaults automatically.

A separately authorized Admin SDK migration should use one transaction per
profile: reread role/permissions, skip changed roles, preserve valid values,
replace invalid permission maps with a safe map, and set only invalid target
fields. Rerunning produces no changes once all target fields are boolean.
Record counts and UIDs without private profile contents. Verify with a dry run
returning zero invalid records. Coordinate deployment because strict enforcement
will immediately deny messaging/hide unapproved summaries for unmigrated users.

Inventory `readingSummaries` separately. Existing `isSharedWithClient: true`
is not approval. Where review is required, an active trusted administrator must
review the exact current document and transactionally set `approvedBy` to their
own UID and `isSharedWithClient: true`. Do not bulk stamp historical summaries as
approved. Practitioner edits must remove approval and return to draft; accounts
explicitly exempt from review may self-publish. Back up records before any
separately approved migration. Do not roll back to permissive rules.

The `approvedBy` field is reserved to admin rule writes and trusted Admin SDK
services. Any future Admin SDK summary writer must enforce the same policy,
because Admin SDK bypasses Security Rules. Live summary API routes now use transactional Firestore authorization rather
than the legacy memory store; unsupported methods return 410. Mixed-author
client lists use this API because direct SDK queries cannot prove dynamic
author permissions. Direct SDK approved-only lists must constrain approvedBy
to a nonempty string. No migration is run
by this change.
