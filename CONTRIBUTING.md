# Contributing to PurvaPhalguni

Read the [README](README.md) and [security policy](SECURITY.md) before changing code. Use synthetic accounts and demo Firebase emulators for development.

## Workflow

1. Confirm the intended base branch with the maintainer; this repository has active integration and feature branches. Do not assume every branch is a release target.
2. Create a focused branch, for example `feature/<topic>`, `fix/<topic>`, or `docs/<topic>`. These are recommended conventions, not enforced branch rules.
3. Keep changes small and preserve shared behavior across the public website and Studio. Update dependencies with npm and include the regenerated lockfile.
4. Open a pull request against the agreed base. Explain the problem, resulting behavior, validation, and remaining limitations. Include screenshots for visible changes and note configuration, rules, indexes, or migration requirements.
5. Resolve review findings before merging. Deployment and cloud configuration changes require explicit owner authorization; a code review does not authorize deployment.

Use concise, descriptive commits, preferably `feat:`, `fix:`, `docs:`, or `test:`. Avoid unrelated formatting, generated reports, and machine-specific files.

## Code standards

- Use TypeScript with explicit domain and component-prop types. Prefer `unknown` with validation over new `any` types; do not suppress errors to make checks pass.
- Follow surrounding naming and formatting: PascalCase components, `use`-prefixed hooks, and descriptive service/module names.
- Keep identity, permissions, validation, and sensitive mutations authoritative on the server. UI visibility and route guards are not authorization.
- Reuse shared contracts and administration components. Keep public styling and Studio appearance scoped to their respective shells.
- Preserve labelled controls, keyboard navigation, focus management, responsive layouts, and reduced-motion behavior.
- Use symbolic, non-diagnostic language. Do not suggest that astrology establishes disease, treatment, or clinical prognosis.

## Security precautions

Never commit private keys, service-account files, real passwords, tokens, client records, or sensitive screenshots/logs. Treat all `VITE_` values as public. Do not weaken authentication, Firestore rules, origin allowlists, proxy checks, or production gates for tests. Report vulnerabilities privately using [SECURITY.md](SECURITY.md).

Use the `demo-purvaphalguni` emulator project. Do not run seeding, destructive tests, or notification/payment experiments against real accounts or cloud data.

## Required verification

For code changes, run:

```bash
npm run lint
npm run build:admin
npm run test:all
```

`lint` is TypeScript checking, not a separate style linter. `test:all` starts Auth and Firestore emulators and runs the unit/API/security and rules suites. Use Node.js 24 and Java 21 as in CI. Rules and authorization changes need negative tests for denied access, cross-account access, and privilege escalation.

For browser tooling:

```bash
npm ci --prefix tools/browser
npm exec --prefix tools/browser -- playwright install chromium
```

If tools are not available through normal module resolution, set `PLAYWRIGHT_MODULE_PATH` to the absolute `tools/browser/node_modules/playwright` directory. Studio QA accepts `AXE_MODULE_PATH` for the absolute `axe-core/axe.min.js` path; the public runner uses `AXE_CORE_PATH` instead.

Run the suites relevant to the change:

- Public routes/content: `npm run test:public:browser`.
- Studio layout/accessibility: `npm run test:studio:qa:browser`, `npm run test:studio:navigation:browser`, and `npm run test:studio:editorial:browser`.
- Shared administration/authentication: `npm run test:admin:browser`.
- Service workers/offline/install behavior: `npm run test:studio:pwa:browser`.
- Headers or staging boundaries: `npm run test:headers:browser` and `npm run test:staging:ingress`.

Inspect mobile and desktop behavior independently for each affected frontend. Automated accessibility checks do not replace keyboard, screen-reader, or physical-device acceptance. Report checks not run and why; do not present fixture checks as live authentication verification.

## Documentation

Update user-facing instructions and relevant `docs/` references when behavior, commands, environment variables, deployment gates, or contracts change. Distinguish implemented code from planned or unactivated capabilities. Never add credentials or claim compliance/certification without evidence.

For documentation-only changes, check Markdown structure, local links, command names against `package.json`, and run `git diff --check`. No application rebuild is needed unless executable configuration or code changes.
