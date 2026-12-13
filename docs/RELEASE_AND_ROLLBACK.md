# Release, promotion and rollback — PurvaPhalguni

## Branch and release model

```
feature work -> PR -> pre-production (validate + coordinated verification)
pre-production -> PR -> production (same checks)
production merge -> NO automatic deployment
manual workflow_dispatch -> production release (guarded)
```

- `validate.yml` runs on PRs and pushes to `production` and `pre-production`
  (added 2026-12-13) and on pushes to feature/fix branches.
- `verify-coordinated-admin.yml` runs on every PR and on pushes to
  `production`, `pre-production`, `VISION`, `feature/**`, `fix/**`.
- `deploy-production-pages.yml` is `workflow_dispatch` only and additionally
  requires the repository variable
  `ENABLE_CLOUDFLARE_PAGES_PRODUCTION_DEPLOYMENT=true`. Merging to production
  never deploys.

## Production release prerequisites (repository variables)

| Variable | Purpose |
| --- | --- |
| `ENABLE_CLOUDFLARE_PAGES_PRODUCTION_DEPLOYMENT` | `true` arms the manual deploy |
| `VITE_FIREBASE_API_KEY` | Public production Web API key |
| `VITE_FIREBASE_CONFIG` | Complete public production Firebase config JSON |
| `CLOUDFLARE_API_TOKEN_PRODUCTION`, `CLOUDFLARE_ACCOUNT_ID_PRODUCTION` (secrets) | Pages deployment |

The build fails closed if the resolved Firebase project is still
`purvaphalguni092`; a production release therefore cannot silently point at the
development project.

## Release procedure

1. Confirm `npm run lint`, `npm test`, `npm run test:all`, `npm audit` and the
   supply-chain checks pass on the commit.
2. Confirm the commit is on `production` and the tree is clean.
3. Dispatch **Deploy PurvaPhalguni Pages PRODUCTION** manually.
4. Read the job's build step: it must record the production project in
   `dist/release.json` and in `_headers` CSP.
5. Post-deploy smoke check: `/healthz` on the API host, page load, sign-in with
   a test client, service catalog, booking draft save/resume, payment launch
   (only if enabled), receipt verification.

## Rollback

Roll back the layer that changed; each is independently reversible.

| Layer | Rollback |
| --- | --- |
| Website (Cloudflare Pages) | Pages dashboard → Deployments → select the last known-good deployment → **Rollback**. This republishes that exact artifact and headers. |
| Node API (Render) | Render dashboard → service → Deploys → **Rollback** to the previous successful deploy, or redeploy the previous commit. Watch `/healthz` and error rate. |
| Payment Worker | `npx wrangler rollback <worker-name>` (or the Worker dashboard's version rollback) to the previous version. |
| Firestore data | Restores are **not automatic** and the repository's `restore:firestore:emulator` refuses anything except the emulator. A production restore needs the approved backup/restore procedure and explicit owner approval; never test a restore against production. |
| Repository state | Revert the offending commit on `production` with a PR; do not force-push or rewrite history. |

## Rollback triggers

- `/healthz` not `200 process-ready` after deploy.
- Sign-in or booking failures above baseline.
- CSP or auth-domain errors in the console (wrong Firebase project).
- Payment Worker 5xx or receipt verification failure.
- Any sign that a development project identifier reached production.

## Known gaps in this repository

- No automated canary or blue-green traffic split for Pages; rollback is a
  deployment-history action.
- No automated production Firestore restore; only the emulator path is scripted
  and tested.
- Render and Pages resources themselves are owner-managed and are not created
  by this repository.
