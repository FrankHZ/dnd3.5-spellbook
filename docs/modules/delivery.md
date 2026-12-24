# Delivery Module

## Role

Delivery covers validation, CI, deployment wrappers, and release-oriented
operational boundaries.

It should keep quality gates and deployment entry points explicit without
turning GitHub Actions into a parallel deployment implementation.

## Validation Spine

Root commands:

```bash
npm run verify
npm run ci:portable
```

`npm run verify` is the broad local check. Both commands start with
[UI locale validation](../i18n.md#changing-ui-copy), build and check contracts,
generate Prisma clients, build the server for runtime alias resolution and
use disposable backend API fixtures. `npm run ci:portable` also smoke-tests
the compiled server and builds the web app.

Both commands call `npm run check:review-console`. It builds `data-tools` once,
checks the public `data-tools/phb-review` export, then runs the console typecheck,
one Vite build and Vitest. Standalone `typecheck:review-console` and
`test:review-console` still prepare their own runtime.

Local data acceptance remains explicit:

```bash
npm run -w data-tools acceptance:local
```

Do not wire ignored local data or local SQLite DB fingerprints into portable CI.

## CI

The [CI workflow](../../.github/workflows/ci.yml) runs three jobs in parallel on
pull requests and pushes to `main`.

| Job | Checks |
| --- | --- |
| Application | `npm run ci:app` checks locales, frontend static rules, release metadata, deployment scripts, contracts, server and web. Playwright then runs [browser smoke](web.md#standalone-browser-smoke) against the same build. |
| Data tools and review console | `npm run ci:prepare` followed by `npm run ci:data` checks data tools and the console. |
| Python synthetic tests | Python 3.13 runs both the PDF extraction and domain inventory suites. |

Each job above runs `npm ci` in its own checkout. One Python test invokes a
Node helper that needs `better-sqlite3`. `ci:prepare` builds and checks
contracts and generates the Prisma clients. `ci:app` includes this preparation.
Local and manual deploy validation run `npm run ci:portable`, which runs
`ci:app` then `ci:data` and reuses the prepared files in the same checkout.
Only the GitHub Application job installs Chromium. Local `verify` and
`ci:portable` and the deployment workflow require no browser.

Keep the required check name `Portable validation`. This job always evaluates
all three results and passes only when every job succeeded. When adding a job,
include it in both `needs` and the success check. Pin each action to its full
upstream commit SHA and keep the release tag in the adjacent comment.

[Dependabot](../../.github/dependabot.yml) checks the npm workspaces and GitHub
Actions weekly. It groups npm minor and patch version updates together and
groups action updates separately. npm major versions remain individual updates.

Treat `main` as remote-managed. Normal changes should be pushed as feature
branches, reviewed through PRs, and merged by the remote provider after CI.
Avoid locally fast-forwarding and pushing `main` unless explicitly requested.

Browser E2E is intentionally deferred until the lower-cost unit/API/typecheck
spine stops catching the majority of regressions.

## Deployment

Canonical deployment behavior and helper templates live in:

- `docs/deployment-scripts/deploy-backend.sh`
- `docs/deployment-scripts/deploy-web.sh` (legacy same-origin fallback only)
- `docs/deployment-scripts/update-db.sh`
- `docs/deployment-scripts/apply-nginx-site.sh`
- `docs/deployment-scripts/sync-remote-scripts.ps1`
- `docs/deployment-scripts/spellbook-api.env.example`
- `.env.example`

The manual deploy workflow lives at:

- `.github/workflows/deploy.yml`

In v1.0, that workflow is a thin wrapper for backend API deploys only. It
uploads and invokes the tracked backend deploy script from the workflow
checkout with an explicit expected commit SHA; Cloudflare Workers Builds owns
normal frontend production deployment.

Manual deploys run portable validation by default. Skipping validation is an
emergency rollback option and should leave an explicit workflow warning.
Production deploys require pinned `DEPLOY_SSH_KNOWN_HOSTS` host identity and
must fail closed when it is missing. The workflow uses GitHub OIDC to assume an
AWS role, temporarily adds the current GitHub-hosted runner `/32` to the
Lightsail SSH firewall, verifies AWS read-back after both add and restore, and
restores the prior firewall state after the run. A failed firewall restore is a
failed deploy workflow, not a warning-only cleanup event.

Deploy metadata for the About / Status page is owned here:

- Cloudflare Workers Builds exports default `WORKERS_CI_*` values into
  `VITE_SPELLBOOK_*` variables before the static build.
- `deploy-backend.sh` derives commit/ref/version metadata after verifying the
  expected remote commit, prefers logical ref `main` for main deployments, and
  accepts GitHub run id/attempt as audit metadata
- `deploy-backend.sh` writes non-secret backend metadata into
  `/etc/default/spellbook-api` before restart

Database deployment is not a workflow target yet. The current SQLite update path
still relies on manual file upload to `~/data/`, so DB CD waits for the content
DB / app-state DB redesign to define artifact ownership, activation, and
rollback.

Nginx site configuration is also explicit operator work. Use the tracked
`apply-nginx-site.sh` helper after syncing remote scripts when the API proxy
baseline changes. Its default v1.0 mode is API-only; the old static frontend
mode is an explicit legacy fallback.

Frontend static asset deployment is configured in root `wrangler.jsonc`.
The Worker serves `web/build/client` with SPA fallback routing; it does not run
the Express API.

If deployment behavior changes, change the tracked scripts and
`docs/operations/deployment.md` first. The workflow should stay a trigger/orchestration
surface.

## Related Docs

- [../harness.md](../harness.md)
- [../operations/deployment.md](../operations/deployment.md)
- [../mvp/v3.5/ci-cd-and-module-docs-plan.md](../mvp/v3.5/ci-cd-and-module-docs-plan.md)
- [./server.md](./server.md)
- [./web.md](./web.md)
