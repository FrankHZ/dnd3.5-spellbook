# Deployment

This document describes the current production deployment workflow used for the project.

It is intentionally simple and optimized for the current stage of the project:

- Cloudflare Workers Static Assets frontend delivery
- existing single backend/API host
- low traffic
- explicit manual control
- separate backend code deploy and database update

Production topology:

- `https://www.d20spellcodex.com`: Cloudflare Workers Static Assets frontend
- `https://d20spellcodex.com`: intentionally unassigned in v1.0 until a
  redirect or canonical-domain policy is accepted
- `https://api.d20spellcodex.com`: Cloudflare-proxied API domain reaching the
  existing Nginx/Express backend host
- SQLite/content DB files remain operator-owned on the backend host

## Canonical Scripts

The canonical deployment assets are tracked in:

- `docs/deployment-scripts/deploy-backend.sh`
- `docs/deployment-scripts/deployment-db.sh` (shared DB operations and retention)
- `docs/deployment-scripts/deploy-web.sh` (legacy same-origin fallback only)
- `docs/deployment-scripts/update-db.sh`
- `docs/deployment-scripts/apply-nginx-site.sh`
- `docs/deployment-scripts/sync-remote-scripts.ps1`
- `docs/deployment-scripts/spellbook-api.env.example`
- `.env.example`

The shell scripts are the source of truth for remote deployment behavior. The
PowerShell helper only syncs those tracked scripts to the SSH host configured in
local `.env`.

Any local root-level `.bat` files are treated as ignored, machine-specific convenience wrappers only. They may call into the same workflow, but they are not canonical and should not be treated as the authoritative deploy logic.

## GitHub Actions Manual Deploy

The tracked GitHub Actions deploy workflow is:

- `.github/workflows/deploy.yml`

It is a manual `workflow_dispatch` wrapper around the canonical backend deploy
script. It is not a second deployment implementation.

Supported behavior:

- runs portable validation by default
- uploads `deploy-backend.sh` and `deployment-db.sh` from the reviewed
  checkout to a private per-run remote directory under `/tmp`
- passes the validated `$GITHUB_SHA` as the required deploy commit and rejects
  a different remote `HEAD`
- writes backend deploy metadata for `GET /api/status/app`
- does not build, upload, or activate frontend static assets

Required GitHub `production` environment secrets:

- `AWS_DEPLOY_ROLE_ARN`
- `DEPLOY_SSH_HOST`
- `DEPLOY_SSH_USER`
- `DEPLOY_SSH_PRIVATE_KEY`
- `DEPLOY_SSH_KNOWN_HOSTS`: pinned SSH `known_hosts` line for the deployment
  host

Required GitHub `production` environment variables:

- `DEPLOY_LIGHTSAIL_INSTANCE_NAME`

Optional GitHub `production` environment variables:

- `AWS_REGION`, default `ap-northeast-1`
- `DEPLOY_SSH_PORT`, default `22`

The deploy job must reference the `production` environment and run only from
`refs/heads/main`. Keep validation as a separate no-secret job. SSH secrets
should be injected only into the SSH setup or remote-operation steps that need
them, not into the whole workflow or validation job.

The workflow uses GitHub OIDC to assume the AWS role named by
`AWS_DEPLOY_ROLE_ARN`. That role must be scoped to this repository's deploy
workflow and to the target Lightsail instance. Do not store long-lived AWS
access keys in repository secrets for normal deployment.

The AWS role is used only for the temporary Lightsail firewall opening. Its
policy should be limited to reading and replacing the target instance's
Lightsail port states, namely `lightsail:GetInstancePortStates` and
`lightsail:PutInstancePublicPorts`, plus the least IAM/OIDC trust needed for
this repository's deploy workflow to assume it.

The selected production connection model keeps the Lightsail SSH firewall
closed to broad public ingress. Each manual deploy snapshots the current
Lightsail port rules, adds only the current GitHub-hosted runner IPv4 `/32` to
the SSH rule, verifies the AWS read-back, verifies pinned host identity, runs
the backend deploy, then restores the prior Lightsail port rule set in an
`always()` cleanup step. The restore step also reads the port state back and
must fail the workflow if the prior state was not restored. The workflow
refuses to continue if the existing SSH rule is unrestricted (`0.0.0.0/0` or
`::/0`).

Do not manually edit the Lightsail networking rules while a deploy run is in
progress. Cleanup restores the firewall snapshot captured at the start of the
run, so concurrent operator edits can be overwritten.

If the GitHub-hosted runner terminates before the restore step can run, restore
Lightsail networking manually before another deploy:

1. In the Lightsail console, open the target instance's Networking tab.
2. Remove any stale GitHub runner `/32` CIDR from the SSH rule.
3. Preserve the intended baseline: HTTP 80 public, HTTPS 443 public, SSH 22
   limited only to the operator-approved CIDR entries and Lightsail Connect.
4. Confirm the result with:

   ```bash
   aws lightsail get-instance-port-states \
     --region <region> \
     --instance-name <instance-name>
   ```

If using the CLI instead of the console, remember that
`put-instance-public-ports` replaces the full open-port set. Include every
port that should remain open in the replacement payload, not just SSH.

Pinned host identity is mandatory. Missing `DEPLOY_SSH_KNOWN_HOSTS` fails
closed before upload or deployment; production deploys must not rely on
`ssh-keyscan` trust-on-first-use.

Portable validation is enabled by default for every manual deploy. Disable the
`runPortableValidation` input only for an emergency rollback where the operator
has already accepted the risk.

The backend helper writes deploy metadata for the About / Status page only
after it has fetched, reset to, and verified the expected commit:

- commit and short SHA come from the verified remote `HEAD`
- the ref prefers the logical release ref `main`, then the first non-`HEAD`
  remote ref containing the commit, with `detached` as the fallback
- the version label comes from root `package.json` in that verified checkout
- GitHub run id and attempt are passed as numeric audit metadata

Cloudflare Workers Builds owns normal production frontend builds and deployment.
Configure Workers Builds through Git integration with:

- root directory: repository root
- install command: `npm ci`
- build command:
  ```bash
  npm run build:production
  ```
- deploy command: `npx wrangler deploy`
- static asset config: root `wrangler.jsonc`
- environment variables:
  - `NODE_VERSION=24.22.1` (or a newer reviewed 24.x security release)
  - `VITE_API_BASE_URL=https://api.d20spellcodex.com`

The deploy workflow does not depend on the persistent `~/deploy-backend.sh`
copy. Each run uses its own helper pair and removes both temporary scripts.
Sync persistent copies separately for manual use.

Database deployment is intentionally not a GitHub Actions target yet. The
current DB update path still depends on operator-controlled SQLite file uploads
to `~/data/`, so it should stay manual until the v3.5 content DB / app-state DB
redesign defines a safer release artifact and activation model.

The v3.5 normalized rules-content work does not change that boundary. GitHub
Actions does not upload databases. Its backend helper still consumes uploads
already on the host. Inspect `~/data` before dispatch. Database uploads remain
operator-controlled until a separate artifact and rollback model is accepted.

## Remote Script Sync Policy

The persistent remote host copies of the deploy scripts are updated manually.
GitHub backend deploys use their own temporary checked-out helper instead.

If any tracked remote shell script under `docs/deployment-scripts/` changes,
recopy it to the remote host. The local helper reads `DEPLOY_SSH_ALIAS` from the
ignored root `.env`, so the docs can keep using `remote` as a placeholder while
your machine can keep its actual SSH alias private.

Current remote targets:

- `~/deploy-backend.sh`
- `~/deployment-db.sh` (required beside both DB entry points)
- `~/deploy-web.sh` (legacy same-origin fallback only)
- `~/update-db.sh`
- `~/apply-nginx-site.sh`
- `/etc/default/spellbook-api` for the environment values adapted from
  `docs/deployment-scripts/spellbook-api.env.example`

Example:

```bash
scp docs/deployment-scripts/deployment-db.sh remote:~/deployment-db.sh
scp docs/deployment-scripts/deploy-backend.sh remote:~/deploy-backend.sh
scp docs/deployment-scripts/update-db.sh remote:~/update-db.sh
scp docs/deployment-scripts/apply-nginx-site.sh remote:~/apply-nginx-site.sh
```

Local helper:

```powershell
Copy-Item .env.example .env
# Edit .env and set DEPLOY_SSH_ALIAS to your real local SSH alias.
pwsh -NoLogo -NoProfile -File docs/deployment-scripts/sync-remote-scripts.ps1
```

Sync the shared file and both callers from one revision while idle. Check
that both entry points are executable before direct invocation or use Bash.
Use the same deployment account (and home) for Actions, manual runs and
backup review.
Use canonical absolute paths with separate checkout, runtime and upload
directories. All three operations take the exclusive directory lock
`~/.spellbook-deploy.lock`. After an interruption, check for running jobs,
staged files and incomplete recovery before using `rmdir` on an abandoned
empty lock. Never run uploads, repairs or script sync during deployment.

## Nginx Site Config

The tracked Nginx site apply script is:

- `docs/deployment-scripts/apply-nginx-site.sh`

It writes `/etc/nginx/sites-available/spellbook`, enables it, removes the
default site after candidate validation, runs `nginx -t`, and reloads Nginx.
If candidate validation or reload fails, it restores the prior site/default
files, validates the restored configuration, and attempts to reload the prior
configuration before returning failure.

By default, it writes the v1.0 API-only origin config:

- server name: `api.d20spellcodex.com`
- API upstream: `http://127.0.0.1:3000`
- `/api/*` proxies to Express
- `/health` proxies to Express
- all other paths return `404`

Ordinary backend releases do not require a site rewrite. On every site apply,
set `SPELLBOOK_NGINX_REPORT_PROXY` explicitly. Missing, empty or unknown values
stop before changing files. Keep the same TLS, site and proxy settings on
reapply. Use an upstream origin without a URI or trailing slash because the
report location uses a regular expression.

- `direct` uses the connecting peer. Use this for a direct HTTP origin after
  syncing scripts.

```bash
ssh remote "chmod 755 ~/apply-nginx-site.sh && SPELLBOOK_NGINX_REPORT_PROXY=direct ~/apply-nginx-site.sh"
```

For a Cloudflare-proxied host use `cloudflare` with Nginx's
[HTTP real IP module](https://nginx.org/en/docs/http/ngx_http_realip_module.html).
For Full (strict), configure a valid certificate on the backend host,
then apply the API config with SSL enabled. The current production host uses
Let's Encrypt with a webroot challenge directory under `/var/www/certbot`.

```bash
ssh remote "sudo mkdir -p /var/www/certbot && sudo chown -R www-data:www-data /var/www/certbot"
ssh remote "sudo certbot certonly --webroot -w /var/www/certbot -d api.d20spellcodex.com --agree-tos --non-interactive --register-unsafely-without-email --keep-until-expiring"
ssh remote "SPELLBOOK_NGINX_REPORT_PROXY=cloudflare SPELLBOOK_NGINX_ENABLE_SSL=true SPELLBOOK_NGINX_SSL_CERTIFICATE=/etc/letsencrypt/live/api.d20spellcodex.com/fullchain.pem SPELLBOOK_NGINX_SSL_CERTIFICATE_KEY=/etc/letsencrypt/live/api.d20spellcodex.com/privkey.pem ~/apply-nginx-site.sh"
```

When `SPELLBOOK_NGINX_ENABLE_SSL=true` in `api-only` mode, the helper keeps an
HTTP server block for `/.well-known/acme-challenge/`, redirects other HTTP
traffic to HTTPS, and adds a separate HTTPS server block for normal Cloudflare
API traffic. Set `SPELLBOOK_ACME_CHALLENGE_ROOT` only if the webroot is not
`/var/www/certbot`.

Use the legacy single-origin static web/API config only as an explicit fallback:

```bash
ssh remote "SPELLBOOK_NGINX_REPORT_PROXY=direct SPELLBOOK_NGINX_MODE=single-origin SPELLBOOK_SERVER_NAME=_ SPELLBOOK_FRONTEND_ROOT=/var/www/spellbook SPELLBOOK_API_UPSTREAM=http://127.0.0.1:3000 ~/apply-nginx-site.sh"
```

### Report proxy checks

Both modes disable access logging for `/api/spell-reports`, including case
variants, trailing slashes and the HTTP redirect. Only the report proxy in
`cloudflare` mode accepts `CF-Connecting-IP` from listed peers. Other peers
and missing headers retain the socket address. Nginx overwrites `X-Real-IP`
with `$remote_addr`. Check the effective configuration privately with
`sudo nginx -T` for conflicting global real IP directives, inherited proxy
settings and extra logging. Keep the API bound to loopback.

Before applying and whenever Cloudflare changes its ranges, compare the
script's `write_cloudflare_real_ip` list with the official [IPv4](https://www.cloudflare.com/ips-v4)
and [IPv6](https://www.cloudflare.com/ips-v6) lists. If either differs, review
additions and removals together, update the script and test expectations,
run `node --test scripts/deployment-scripts.test.mjs`, sync the reviewed script
and reapply with the same options. Stop if the lists cannot be verified.
The script embeds both lists for offline generation and single-file sync.

In staging use a synthetic upstream and temporary test-only trusted peer.
Check that a trusted request forwards the supplied visitor address and that
an untrusted request with forged forwarding headers forwards its peer address.
Verify report requests leave no access log entries while ordinary API and
health requests still log normally. Keep test peers out of deployed lists.
For manual rollback restore the saved site backup to the original available
path, check the enabled link and run `sudo nginx -t && sudo systemctl reload nginx`.
On first install remove the new link and restore the prior default if needed.
Recheck report protection before reopening traffic.

## Host Placeholder

This document uses `remote` as a placeholder SSH host alias.

Examples such as:

```bash
ssh remote "bash ~/deploy-backend.sh <accepted-merged-commit-sha>"
```

assume you have an SSH config entry or equivalent host setup for your actual
deployment target. Local helper scripts should read the actual alias from
ignored `.env` instead of hardcoding it in docs or tracked scripts.

## Infrastructure Overview

Use Node.js 24.22.1 or a newer security patch in the 24.x line for builds and
the backend service. The root `engines.node` and GitHub Actions version range
declare this minimum; they do not upgrade an already running host or an external
Cloudflare Workers Builds setting. Verify the executable of the actual service
process after a separately authorized runtime update. The legacy `web/Dockerfile`
uses the same patched Node line; normal frontend delivery uses Workers Static
Assets, not this container.

Node's bundled TLS roots and Debian's system CA bundle are separate trust
stores. Check `NODE_EXTRA_CA_CERTS`, `NODE_USE_SYSTEM_CA`, `SSL_CERT_FILE`,
`SSL_CERT_DIR`, runtime CA flags, and application-provided `ca` options when
assessing outbound trust. A valid public edge/origin certificate does not prove
that every client trust store has received a CA distrust update. Runtime and
system CA changes need their own reviewed operation, restart/health checks,
and recovery plan; merging repository dependencies does not apply them.

See [#656](https://github.com/FrankHZ/dnd3.5-spellbook/issues/656) for the security
audit evidence and outstanding production actions. Production updates remain
separately authorized operator work.

Current deployment target:

- AWS Lightsail
- Debian 12
- single instance

Current runtime stack:

- Nginx as the API reverse proxy on the backend host
- Express backend managed by `systemd`
- SQLite databases stored as local files
- React frontend served by Cloudflare Workers Static Assets

## Server Layout

Application directories:

```text
/opt/spellbook/
  |- server/
  |- contracts/
  |- data/
     |- spellbook.db
     |- content.sqlite
     |- app-state.sqlite
  |- ...
```

Legacy same-origin frontend static root:

```text
/var/www/spellbook/
```

Staging directories used by the current scripts:

```text
~/spellbook-dist/   # legacy frontend build staging before deploy-web.sh
~/data/             # uploaded DB files before update-db.sh or deploy-backend.sh
~/dnd3.5-spellbook/ # git checkout used by deploy-backend.sh
```

## Services

### Backend Service

Service name:

```bash
spellbook-api
```

Common commands:

```bash
sudo systemctl restart spellbook-api
sudo systemctl status spellbook-api
sudo journalctl -u spellbook-api -n 100
```

Environment file:

```text
/etc/default/spellbook-api
```

Example values:

```dotenv
NODE_ENV=production
PORT=3000
HOST=127.0.0.1

RULES_DATABASE_URL=file:/opt/spellbook/data/spellbook.db
CONTENT_DATABASE_URL=file:/opt/spellbook/data/content.sqlite
APP_DATABASE_URL=file:/opt/spellbook/data/content.sqlite
APP_STATE_DATABASE_URL=file:/opt/spellbook/data/app-state.sqlite
DATABASE_URL=file:/opt/spellbook/data/spellbook.db

SPELLBOOK_CORS_ORIGINS=https://www.d20spellcodex.com
```

The current remote has switched to explicit content DB naming:
`CONTENT_DATABASE_URL` points at `/opt/spellbook/data/content.sqlite`.
`APP_DATABASE_URL` remains a compatibility alias for the same content DB only.
The old incoming filename `~/data/app.db` is accepted by the deployment scripts
as a temporary fallback, but new uploads should use `~/data/content.sqlite`.

Spell reads use normalized rules-content from `CONTENT_DATABASE_URL` by default
after the remote `content.sqlite` has been verified to contain the normalized
content tables and a current `RulesContentBuild` row. Keep this default for
normal production operation.

Use the legacy rules DB read path only as an explicit rollback switch:

```dotenv
SPELL_READ_SOURCE=rules
```

Leaving `SPELL_READ_SOURCE` unset uses the normalized content-backed read path.

Backend version metadata is optional in local/manual environments. GitHub
backend deploys refresh it automatically:

```dotenv
# Managed by deploy-backend.sh from root package.json unless overridden.
SPELLBOOK_BACKEND_COMMIT_SHA=
SPELLBOOK_BACKEND_SHORT_SHA=
SPELLBOOK_BACKEND_REF=
SPELLBOOK_BACKEND_DEPLOYED_AT=
SPELLBOOK_BACKEND_GITHUB_RUN_ID=
SPELLBOOK_BACKEND_GITHUB_RUN_ATTEMPT=
```

When these values are absent, `GET /api/status/app` reports a local fallback
instead of inspecting Git state at request time. The same public endpoint also
returns a redacted content DB summary used by the About / Status page.

Runtime database provenance is available through `GET /api/status/db`, but in
production it is private by default because it reports database file roles,
content build metadata, hashes, and table counts. Configure an operator token
in `/etc/default/spellbook-api` when remote DB verification is needed:

```dotenv
SPELLBOOK_DB_STATUS_TOKEN=<operator-only-token>
```

Operator checks should send either:

```bash
curl -fsS -H "Authorization: Bearer $SPELLBOOK_DB_STATUS_TOKEN" \
  http://127.0.0.1:3000/api/status/db
```

or:

```bash
curl -fsS -H "X-Spellbook-Operations-Token: $SPELLBOOK_DB_STATUS_TOKEN" \
  http://127.0.0.1:3000/api/status/db
```

Only set `ENABLE_DB_STATUS_PUBLIC=true` when the DB provenance endpoint is
intentionally public.

The backend should only listen on:

```text
127.0.0.1:3000
```

### API Security Headers And CORS

The Express API sends a baseline set of response headers on all API responses:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Cross-Origin-Resource-Policy: same-origin`
- a restrictive API-only `Content-Security-Policy`

Production CORS is explicit. If `SPELLBOOK_CORS_ORIGINS` is unset in
production, browser requests from arbitrary external origins do not receive
`Access-Control-Allow-Origin`.

Use a comma-separated allowlist for the Cloudflare Workers frontend origins:

```dotenv
SPELLBOOK_CORS_ORIGINS=https://www.d20spellcodex.com
```

TLS is still an operations item. Add HSTS only after HTTPS termination is
configured and verified for the production domain.

### Private spell reports

`POST /api/spell-reports` is an optional anonymous write to a dedicated
private issue inbox. No SQLite migration or application-state write is
required. Feedback is untrusted and must be reviewed before acting on it.
Keep the inbox private throughout its lifetime, restrict access to maintainers
and disable automated processing of reader text.

1. Install a dedicated GitHub App on just the private inbox. Enable Issues
   and grant Issues read/write with the default Metadata read permission.
   No user authorization, webhook or code access is needed. Register a
   Managed Turnstile widget for `www.d20spellcodex.com`.
2. After separate production authorization, configure the API service
   environment with `FEEDBACK_GITHUB_APP_ID`, `FEEDBACK_GITHUB_INSTALLATION_ID`,
   `FEEDBACK_GITHUB_REPOSITORY` (exact case, owner/repository),
   `FEEDBACK_GITHUB_PRIVATE_KEY_PATH` (absolute PEM path outside checkouts
   and releases, readable only by the service and operators), and
   `TURNSTILE_SECRET_KEY`. Keep these out of frontend builds and public logs.
   Restart the API. Missing configuration returns 503 for valid requests.
3. Set only the public `VITE_TURNSTILE_SITE_KEY` for the frontend build and
   rebuild. Without it the dialog supports local copying only. The API checks
   Siteverify success, hostname and action `spell_report`, looks up the spell
   and checks private visibility, exact repository identity and Issues support
   before posting. It returns only the issue number on confirmed creation.
4. Test offline with `npm run test:server -- spell-reports` and
   `npm run test:web -- spell-report SpellCard`. Real end-to-end verification
   creates a private issue and needs separate approval. Use synthetic text,
   confirm the receipt matches one issue, and check that neither logs nor
   the issue include credentials or verification tokens. Avoid automatic
   retries after a timeout because the issue may already exist.

The single API process accepts 10 attempts per address and 120 total per
fixed ten-minute window, with at most 30 GitHub submission attempts. Counters
reset on restart. To cover [Turnstile network convergence](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/#token-reuse-and-network-convergence),
the process reserves a token digest before verification for five minutes
after first use. Replays return 409 even after an uncertain write or a rate
window change. Expired entries are pruned on the next eligible request.
Restarting clears this protection. A fresh challenge can submit a new report.
Only loopback Nginx may supply the overwritten `X-Real-IP`.
Complete the [report proxy checks](#report-proxy-checks) before activation.
Using direct mode behind Cloudflare can share a limit across visitors.
Do not log request bodies or verification headers at the proxy. Reports
accept up to 2,000 UTF-16 code units of text and 24 KiB of JSON.

To stop new writes, unset the server Turnstile secret and restart the API.
Remove the public site key and rebuild to return to copy-only mode. If a
credential is exposed, revoke it separately with authorization. Restore by
rechecking repository access and credentials and repeating the enablement
sequence. Existing private issues are unaffected.

### Nginx

Nginx is the API reverse proxy on the backend host.

Expected routing:

- `https://api.d20spellcodex.com/api/*` proxies to `http://127.0.0.1:3000`
- `https://api.d20spellcodex.com/health` proxies to
  `http://127.0.0.1:3000`
- `http://api.d20spellcodex.com/.well-known/acme-challenge/*` serves the
  certbot webroot for renewal
- `http://api.d20spellcodex.com/*` redirects to HTTPS when SSL is enabled
- other paths return `404` in API-only mode

Common commands:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## Frontend Deployment

Cloudflare Workers Builds owns normal production frontend deployment.

### Cloudflare Workers Build

Install command:

```bash
npm ci
```

Build command:

```bash
npm run build:production
```

Deploy command:

```bash
npx wrangler deploy
```

Root `wrangler.jsonc` publishes:

```text
web/build/client
```

The `/locales/*` routes invoke `web/worker.mjs` before Static Assets. The worker
passes through existing resources and converts the asset binding's HTML SPA
fallback to a plain-text 404. All other paths retain Static Assets SPA routing.
The worker file must be included in Cloudflare build watch paths via `web/*`.
See [asset routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/).

Production Workers Builds environment variables:

```dotenv
NODE_VERSION=24
VITE_API_BASE_URL=https://api.d20spellcodex.com
```

Workers Builds also injects default `WORKERS_CI_COMMIT_SHA` and
`WORKERS_CI_BRANCH` values. The repo-owned production build command derives
`VITE_SPELLBOOK_VERSION_LABEL` from root `package.json`, exports the Workers
metadata into `VITE_SPELLBOOK_FRONTEND_COMMIT_SHA` and
`VITE_SPELLBOOK_FRONTEND_REF` with `git` fallbacks for manual rebuilds, and
sets `VITE_SPELLBOOK_FRONTEND_BUILT_AT` from the build time.

### Build Watch Paths

In the Workers project's **Settings > Build > Build watch paths**, replace the
default include-all rule with the following repository-relative **Include
paths** (one entry per path), and leave **Exclude paths** empty:

```text
web/*
contracts/*
package.json
package-lock.json
data-tools/package.json
review-console/package.json
server/package.json
scripts/build-production.mjs
scripts/release-metadata.mjs
wrangler.jsonc
```

These paths follow the current repository-root `npm ci` and
`npm run build:production` inputs:

- `web/*` covers frontend source, static assets/locales, and build configuration;
  `contracts/*` covers the shared package built before web.
- Root `package.json` defines workspaces, build scripts, and the release label;
  `package-lock.json` locks dependencies for all workspaces. Root installation
  also reads every workspace manifest, including backend and data tooling.
- The two scripts orchestrate the contracts/web builds and release metadata;
  `wrangler.jsonc` controls static asset deployment.

Current install hooks do not consume repository backend schemas/source, and
backend/data-tool source is not part of the frontend build. Review this list when
dependencies, lifecycle hooks, workspace membership, or build imports change;
include any newly consumed paths before relying on filtering. Watching the
whole web/contracts trees intentionally also builds on their documentation or
test changes.

Cloudflare's [watch-path rules](https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/)
use `directory/*` wildcards, not GitHub Actions glob assumptions. Excludes are
evaluated first; a push builds when any remaining changed path matches an
include. Cloudflare bypasses filtering for an empty push, 3000+ changed files,
or 20+ commits, so skipping unrelated builds is not an absolute guarantee.
GitHub Actions path filters cannot control this separate provider check. Keep
full `ci:portable` on every PR and main push, including backend/data validation,
and keep backend deployment manual.

This is a proposed operator setting, not configuration applied by merging this
document. An authorized owner must save it in Cloudflare, read back both lists,
and observe representative eligible Git pushes in Workers build history:

- Frontend/shared changes such as `web/app/root.tsx`, a locale under
  `web/public/locales/`, `contracts/src/index.ts`, root lockfile, a workspace
  manifest, either build helper, or `wrangler.jsonc` should trigger a build.
- Pushes changing only `docs/*`, root `README.md`, source QA reports under
  `data-tools/reports/*`, backend `server/src/*`/schemas, or `data-tools/src/*`
  should skip the frontend build while GitHub CI still runs. Check the entire
  push's changed paths and bypass thresholds, not only its last commit.

Use ordinary reviewed changes; do not push production changes solely to test
the filter without deployment authorization. Record the saved/read-back values,
commit SHAs, and observed build/skip results in the owning issue; keep it open
until those external checks are complete.

### Legacy Same-Origin Fallback

The old remote static deploy path still exists only as an emergency/manual
fallback. It is not the normal v1.0 production frontend path.

```bash
set VITE_API_BASE_URL=/api
npm run -w web build
scp -r web/build/client/* remote:~/spellbook-dist
ssh remote "./deploy-web.sh"
```

### What `deploy-web.sh` Does

The tracked script in `docs/deployment-scripts/deploy-web.sh` performs:

1. Ensures `/var/www/spellbook` exists
2. Deletes existing contents under `/var/www/spellbook`
3. Copies files from `~/spellbook-dist/` into `/var/www/spellbook/`
4. Resets ownership to `www-data:www-data`
5. Resets directory permissions to `755`
6. Resets file permissions to `644`
7. Validates Nginx config
8. Reloads Nginx

## Database Update

Database updates normally run separately from code deploy when the running
backend supports the incoming schema and content-selection behavior. Check
that compatibility before choosing the activation command below.

### Upload Local Databases

```bash
scp .\server\db\local\rules-clean.sqlite remote:~/data/spellbook.db
scp .\server\db\local\content.sqlite remote:~/data/content.sqlite
```

Upload only the accepted DB roles required for the release. The rules DB upload
is needed when updating the rules read/rollback baseline; ordinary content
updates must not upload or replace `app-state.sqlite`. App-state replacement
requires its own explicit authorization and migration procedure.

Both helpers process every recognized file in `~/data` or the dedicated
absolute directory selected by `SPELLBOOK_INCOMING_DATA_DIR`. Either location
is a **disposable upload inbox**. Only put this release's accepted copies
there. Keep originals, recovery sets, credentials and unrelated DBs elsewhere.
Avoid links, nested runtime/checkout paths and concurrent writers. Supply
either `content.sqlite` or legacy `app.db`. Supplying both stops deployment
to prevent the older fallback surfacing on the next run. Never leave
`app-state.sqlite` in the inbox during a content release.

After successful activation and smoke (or an unchanged DB-only run), both
helpers consume the rules and content copies, including byte-identical inputs.
App-state uploads require separate manual handling. Failure or rollback
leaves uploads for investigation. A changed file or failed cleanup warns
without rolling back a healthy service. Inspect warnings, any private
`.spellbook-hold.*` directory and the inbox before another run. Isolate
leftovers, verify their identity against the original artifacts and only
re-upload copies intended for the next run. When both a held file and a new upload exist,
keep them separate until you have verified each one.

Before uploading a content DB intended for default normalized spell reads, run
the local gates:

```bash
npm run -w data-tools rules:content:parity
npm run -w data-tools rules:content:meta
```

The parity gate compares the locked rules DB against the normalized content DB.
The meta command writes a local report under `data-tools/out/rules-content/`
with the content DB checksum, generated content counts, `RulesContentBuild`
hashes, and parent/data repo commit ids. Keep that report for operator
comparison; do not commit it or upload it through GitHub Actions.

### Activate On Remote

For a compatible running backend:

```bash
ssh remote "./update-db.sh"
```

If the release also requires new backend readers or schema columns, use the
existing combined deployment path after uploading the accepted DBs and syncing
the reviewed `deploy-backend.sh` and `deployment-db.sh` together:

```bash
ssh remote "bash ~/deploy-backend.sh <accepted-merged-commit-sha>"
```

The helper verifies and builds that commit, stages and validates the incoming
DBs, then stops the service before syncing code and activating the DBs together.
Do not start a new backend against an incompatible old schema, or treat a DB
swap alone as complete when the old backend cannot select the accepted content.

The helper's failure recovery restores replaced DB files, **not the prior
backend code**. Before a combined release, identify the previous code commit
and a compatible DB set so the operator can restore both if needed. A restored
old DB may not pass smoke checks with the newly installed backend. Keep the
existing deployment rollback files until release verification completes.

After activation, verify the remote content DB metadata before relying on the
default normalized read path. In production this endpoint requires the operator
token unless `ENABLE_DB_STATUS_PUBLIC=true` has been intentionally set:

```bash
curl -fsS -H "Authorization: Bearer $SPELLBOOK_DB_STATUS_TOKEN" \
  http://127.0.0.1:3000/api/status/db
```

Compare the response with the local `rules:content:meta` report. At minimum,
check:

- `activeSpellReadSource` is `content` for normal production operation.
- `databases.content.fileName` is `content.sqlite`.
- `databases.content.exists` is `true`.
- `databases.contentAlias.matchesContent` is `true` when `APP_DATABASE_URL` is
  still configured.
- `content.latestBuild.parentRepoCommit`
- `content.latestBuild.dataRepoCommit`
- `content.latestBuild.spellCount`
- `content.latestBuild.issueCount`
- `content.latestBuild.rulesDbSha256`
- `content.latestBuild.migrationSetSha256`
- `content.tableCounts`

The metadata inside `content.sqlite` remains the normalized-content provenance
signal. The API is a read-only runtime view of that state; it does not upload,
activate, or migrate DB files.

### What `update-db.sh` Does

The tracked script in `docs/deployment-scripts/update-db.sh` performs:

1. Ensures `/opt/spellbook/data` exists with `spellbook:spellbook` ownership
2. Checks whether incoming files exist under `~/data`
3. Compares incoming and target checksums
4. Skips unchanged files
5. Copies changed incoming files to target-side staging paths
6. Uses `sqlite3` to require `PRAGMA integrity_check=ok` and the minimum table
   set for the rules, content, or app-state DB role
7. Rejects incoming DBs that still have `-wal` or `-shm` sidecars
8. Stops `spellbook-api` before touching active DB state
9. Checkpoints each existing target WAL, revalidates it, and creates a
   timestamped backup
10. Removes checkpointed target sidecars and atomically moves staged DBs into
    place
11. Restarts `spellbook-api` and smoke-tests
    `http://127.0.0.1:3000/api/rulebooks` with short retries
12. On activation, restart, status, or smoke failure, stops the service,
    restores every replaced prior DB (or removes a newly introduced DB), and
    restarts/smoke-tests the restored set before returning failure

The remote host must provide the `sqlite3` CLI. Staging and schema/integrity
validation complete before the API is stopped, so a bad upload does not disturb
the running service. Source DBs must be checkpointed before upload; do not copy
a live SQLite main file while its WAL/SHM sidecars still contain state.

Use a maintained SQLite CLI release verified on the target host and accepted
DB artifacts. The CLI can differ from the SQLite engine bundled with the
application. Both the operator and `sudo` must resolve the same verified CLI:

```bash
command -v sqlite3
sqlite3 --version
sudo sh -c 'command -v sqlite3'
sudo sqlite3 --version
```

Obtain upgrades from the [official SQLite downloads](https://sqlite.org/download.html)
and verify the archive against its published SHA3-256 checksum. Check CPU and
system-library compatibility before installation; a Linux binary may require a
newer glibc than the host provides. If needed, build the official amalgamation
using the [SQLite compilation guide](https://sqlite.org/howtocompile.html).
Keep the distribution-owned `/usr/bin/sqlite3` intact and verify the installed
CLI under both execution contexts before rerunning the deployment helper.

Do not suppress an integrity failure or change correct content to satisfy an
old checker. SQLite has had [WITHOUT ROWID check regressions](https://sqlite.org/forum/info/c72b92be1e0bf341).
Investigate a suspected engine defect with a minimal reproduction and an
independent current engine, then rerun the original `PRAGMA integrity_check`
and schema gates with the verified CLI. Cross-checks do not replace those gates.

The script updates these target files when matching incoming files exist:

- `~/data/spellbook.db` -> `/opt/spellbook/data/spellbook.db`
- `~/data/content.sqlite` -> `/opt/spellbook/data/content.sqlite`
- `~/data/app-state.sqlite` -> `/opt/spellbook/data/app-state.sqlite`

For transition compatibility, `~/data/app.db` is still accepted as a legacy
incoming content DB filename when `~/data/content.sqlite` is absent.

### Backup Retention

Both helpers print a `DB run` stamp and write checkpointed rollback files
beside the active DBs. **Smoke does not accept data.** Activation never prunes
backups. Record the stamp and the compatible previous code revision privately.
Skip cleanup whenever verification, historical evidence or recovery is uncertain.

1. Verify the running commit and the [DB status and metadata](#activate-on-remote)
   against the accepted release, including the rules baseline and content
   provenance. Complete the release's functional checks. Identify the latest
   **verified compatible** rules and content rollback files. Confirm each
   was checkpointed and passes integrity and role checks. A matching filename
   alone cannot establish compatibility.
2. On the host preview with the current replacement stamp, then the two
   verified backup suffixes (rules first). Historical suffixes can differ.
   If one role has never been backed up, use `active` for that role only after
   verifying the unchanged active counterpart. If no DB was replaced, skip
   this step or use the last replacement's rollback stamp.
3. For each `Review` line verify that the exact file was script-created, its
   associated release was accepted and it is no longer needed. Never select
   a manual copy, unresolved release or required recovery file. Pass only
   those individual tokens back with `apply-accepted`. Do not pipe the list
   into the command. Omitting the apply step retains everything.

```bash
# Example suffixes only. Use your own verified stamps and exact Review token.
current=20261205T120000Z.500
rules=20261201T100000Z
content=20261201T100001Z
bash ~/deployment-db.sh preview "$current" "$rules" "$content"
read -r -p "Verified Review token: " review_token
bash ~/deployment-db.sh apply-accepted "$current" "$rules" "$content" "$review_token"
```

The command scans only direct, regular, single-link `spellbook.db` and
`content.sqlite` backups named `.bak.YYYYMMDDTHHMMSSZ` with an optional
numeric PID. It skips SQLite sidecars and files with sidecars. It protects
the latest two UTC seconds per role (including ties), the current run, the
newest common run and the verified pair. Apply recomputes protections and
checks preview identities before removing any selected files. On drift or
failure inspect the reported file and any `.spellbook-hold.*`, then preview
again. Earlier removals can already have completed.

For recovery, stop further releases, preserve evidence and verify the retained
pair with its matching backend revision. With the required deployment and DB
write authorization, copy the backups into an empty upload directory under
their normal incoming names. Follow [activation](#activate-on-remote) with
compatible code, then repeat metadata and functional checks. Never move the
only rollback copies or include app-state in this procedure.

Replay locally with `npm run test:deployment-scripts` using synthetic files
and stubbed host commands. No production access is required.

## Backend Deployment

The backend deployment script handles code sync and can also replace databases
from `~/data` if new DB files were uploaded before the deploy.

All npm build steps use a fresh private `~/.spellbook-npm.*` cache. The build
subshell removes its own cache on exit, including failed builds. A cleanup
warning or interrupted process requires inspection of that run's directory.
Leave shared npm caches, logs, dependencies and credentials untouched.

On small hosts, backend TypeScript builds can need more heap than Node infers
from the machine default. `deploy-backend.sh` uses
`SPELLBOOK_NODE_MAX_OLD_SPACE_SIZE=384` by default and passes it through
`NODE_OPTIONS`. Override it only when the remote host memory profile changes:

```bash
SPELLBOOK_NODE_MAX_OLD_SPACE_SIZE=512 \
  ~/deploy-backend.sh "<expected-40-character-sha>"
```

### Activate On Remote

```bash
expected_sha="$(git rev-parse HEAD)"
ssh remote "~/deploy-backend.sh '$expected_sha'"
```

The expected SHA is mandatory and must be a full 40-character commit id from
the local checkout that was reviewed or validated.

### What `deploy-backend.sh` Does

The tracked script in `docs/deployment-scripts/deploy-backend.sh` performs:

1. Requires an explicit full expected commit SHA
2. Fetches the configured `origin` remote, hard-resets the remote checkout to
   that commit, cleans untracked files, and rejects a mismatched `HEAD`
3. Runs `npm ci` with configurable constrained `NODE_OPTIONS`
4. Generates Prisma clients and builds contracts/server from the verified
   checkout
5. Stages and validates any changed incoming SQLite DBs while the API keeps
   serving the current runtime
6. Stops `spellbook-api` before syncing code or touching active SQLite files
7. `rsync`s the verified repo into `/opt/spellbook` with `--exclude 'data/'`
8. Checkpoints, backs up, and swaps each staged DB using the same safeguards as
   `update-db.sh`
9. Derives version/ref/commit metadata from the verified checkout and writes it
   to `/etc/default/spellbook-api`
10. Restarts `spellbook-api` and smoke-tests
    `http://127.0.0.1:3000/api/rulebooks` with short retries
11. Restores every prior DB and retries the backend start/smoke when runtime
    activation fails

## Important Invariants

These should remain true unless the deployment model is deliberately changed:

- SQLite runtime data lives under `/opt/spellbook/data`
- `data/` must be preserved across code sync
- the backend environment is defined by `/etc/default/spellbook-api`
- the backend binds only to `127.0.0.1:3000`
- Nginx is the only public service on the backend host
- normal production frontend delivery is owned by Cloudflare Workers
- backend builds use plain `tsc`; server package imports must resolve through
  `server/package.json`
- deployment remains explicit and manual
- backend deploy metadata must describe the verified deployed commit

## Operational Risks

Be aware of these characteristics in the current scripts:

- `deploy-web.sh` deletes all existing files in `/var/www/spellbook` before copying the new build; it is legacy fallback only
- `deploy-backend.sh` runs `git reset --hard` and `git clean -fd` in the remote checkout
- backend deploy and DB update both restart the backend service
- deploying backend code that uses default normalized reads before verifying
  the current `content.sqlite` can route API reads to missing or stale normalized
  content tables

These behaviors are acceptable for the current single-operator setup, but they are intentionally not a general CI/CD system.

## Common Failure Patterns

### Cannot Open Database File

Check:

- the absolute paths in `/etc/default/spellbook-api`
- ownership and permissions under `/opt/spellbook/data`
- that `/opt/spellbook/data` exists
- that uploaded files actually reached `~/data`

### Cannot Find Module Or Path Alias Errors

Check:

- that `npm run -w server build` completed successfully
- that `npm run -w server check:runtime` passes after the build
- that any new server import uses runtime-resolvable package imports such as
  `#server/*` or `#prisma-*/*`
- that `/opt/spellbook` received the updated `dist/` output

### Git Fetch Or Commit Pin Fails During Backend Deploy

Check:

- the remote repo is reachable
- the remote checkout is still under `~/dnd3.5-spellbook`
- the expected full commit SHA exists on the configured `origin` remote
- local remote-only edits were not expected to survive `git reset --hard` and `git clean -fd`

### Nginx Reload Fails

Check:

- `sudo nginx -t`
- the selected `SPELLBOOK_NGINX_MODE`
- API-only server name and TLS certificate paths
- ownership and permissions under `/var/www/spellbook` only when using the
  legacy single-origin fallback

### UI Shows i18n Keys

If UI text renders as keys such as `page.title` or `nav.about`, first check the
Cloudflare Workers static locale files rather than restarting `spellbook-api`:

```bash
curl -i https://www.d20spellcodex.com/locales/en/about.json
curl -i https://www.d20spellcodex.com/locales/zh/about.json
curl -i https://www.d20spellcodex.com/locales/en-US/about.json
```

Existing locale files should return `200` with `Content-Type:
application/json`. Missing locale files should return `404`; they should not
return the SPA `index.html`. If a missing `/locales/...` path returns HTML on
Cloudflare Workers, review the Workers Static Assets routing/fallback behavior
and build output.
If using the legacy single-origin fallback, update the Nginx site config so
`location /locales/ { try_files $uri =404; }` appears before the SPA fallback
location.

## Current Fit

This setup is currently good enough for:

- early user testing
- low traffic
- manual releases
- simple rollback reasoning

It is not yet meant to provide:

- automated DB CD
- auto-scaling
- HA
- managed database infrastructure
- zero-downtime deploy guarantees

## Deferred Security Hardening

The current deployment has API header/CORS defaults, private DB provenance by
default, explicit GitHub workflow permissions, pinned-host-key support and
operator-approved backup retention. Further hardening remains open.

Treat these as follow-up operations work:

- HTTPS / TLS termination and HSTS after TLS is verified
- firewall policy and port restriction
- fail2ban or similar intrusion controls
- stricter SSH lockdown
- automatic security update policy

## Release Metadata Verification

For a release-version change, root `package.json` is the canonical version.
Update its matching `package-lock.json` entry and any explicit expected-version
assertion in `scripts/release-metadata.test.mjs` together. Do not bump workspace
versions unless those packages are released independently.

```bash
node scripts/release-metadata.mjs --label
npm run test:release-metadata
```

Confirm the owning issue's acceptance scope is complete and its required PRs
are merged with passing checks. Before declaring a production release accepted
or tagging it, verify frontend
and backend label, ref and commit against the intended merged code. An HTTP 200
from `/about` alone is insufficient. Record the exact checks and any unresolved
activation separately in the owning issue or PR; a merge is not deployment
proof. Production operations still require explicit authorization.

Use the owning issue's acceptance scope to select additional checks. Do not run
local source/data acceptance for a documentation-only release task, or make
portable CI depend on ignored local data. Preserve truthful as-built evidence
in PRs or GitHub release notes; do not create parallel roadmap/freeze ledgers.

## Related Files

- `docs/deployment-scripts/deploy-backend.sh`
- `docs/deployment-scripts/deploy-web.sh`
- `docs/deployment-scripts/update-db.sh`
- `server/README.md`
- `web/README.md`
