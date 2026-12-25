# Web Module

## Role

`web/` owns the React Router frontend and browser-facing experience: Browse,
Search, Spell Detail, Publications, collections, prepared spellbooks, Settings,
About / Status, local browser state, and UI i18n display behavior.

## Main Boundaries

- Route files live under `web/app/routes/` and delegate to feature pages.
- Feature pages live under `web/app/features/`.
- Browser API calls go through `web/app/api/`.
- Local browser storage helpers live under `web/app/storage/`.
- App-wide state providers live under `web/app/state/`.
- Layout components live under `web/app/layout/`.
- Shared components live under `web/app/components/`.
- Local shadcn wrappers live under `web/app/components/ui/`.
- i18n runtime, display helpers, and meta-name hooks live under `web/app/i18n/`.
- Production API origin configuration is build-time owned through
  `VITE_API_BASE_URL`; local development leaves it unset and uses relative
  `/api` requests through the Vite dev proxy.

## Feature Ownership

Browse remains filter-first. Search remains name-first while accepting shared
structured scope where the feature map says it should, with an explicit
content-backed full-text mode when `mode=full` is present. The frontend mirrors
the shared full-text token minimum before requesting results and handles stable
capability errors without discarding URL scope. Spell Detail owns detailed
reference rendering. Collections own local spellbook and prepared-spell browser
state.

After startup, rulebook, prestige and language changes refresh bootstrap
queries without reopening the loading banner. Errors remain visible. Detail
and related rows may stay visible during a refresh of the same spell. Wait
for its localized name before starting a new related search. Changing spell
IDs clears the previous detail and related rows.

Prepared and favorite lists reuse batch results by language, variant and ID,
including confirmed missing IDs. Only unresolved IDs need a request. Keep
loaded rows visible on incremental failure and allow prepared copy only when
every entry is resolved to a spell. Keyboard removal moves focus to an
adjacent edit button or spell link, then Back when no rows remain.

Normalized filter controls should consume `GET /api/meta/filters` vocabulary.
Base component filters use server-provided `componentKeys` with `all`
semantics. Mechanics filters use server-provided casting time, range,
duration, saving throw, and spell resistance buckets with `any` semantics
within each mechanics family and combined scope across selected families. Tome
of Battle taxonomy grouping uses server-provided `sourceKind` / `category`
metadata. Do not derive filter options by parsing raw spell component,
taxonomy, or mechanics strings in the browser.

Secondary normalized filters in Browse/Search should be edited through the
shared Advanced filters panel. The panel owns local draft state and writes the
URL only when the user applies the draft, so long filter lists do not cause
repeated navigation or scroll resets while users are checking boxes.

Spell Detail consumes content-backed `casting.mechanics` through the shared
display adapter. Complete facets use deterministic normalized English display
or structured Chinese formatting. Partial and review facets can display a
[whole Chinese translation](../i18n.md) when its source matches exactly.
Otherwise they retain raw text, as do unsupported and legacy fields.
Secondary duration, saving throw and spell resistance notes still follow
the original coverage and flags. Do not infer
structured mechanic notes from legacy strings or promote deferred target,
effect, or area values into normalized UI.

Publications owns publication/rulebook scope browsing and management. It should
consume publication metadata from `/api/rulebooks` and must not regroup
rulebooks by parsing abbreviations or edition labels.

Settings owns broad user preferences such as language and display defaults.
Ordinary page filters should stay in URL state unless the feature plan
explicitly promotes them to preferences.

About / Status owns read-only deploy, API-origin, content status, and compact
source credit display. It should use frontend build-time `VITE_SPELLBOOK_*`
metadata plus the public `/api/status/app` summary. Workers Builds should
export `WORKERS_CI_*` metadata into the `VITE_SPELLBOOK_*` variables during
production builds; detailed `/api/status/db` provenance is operator-facing and
should not be required for the public page.

## Contracts And API

Frontend code should import shared DTOs from `@dnd/contracts` and use API helper
modules under `web/app/api/` rather than calling `fetch` directly from feature
components.

API helpers should keep feature code on relative `/api/...` paths. The shared
HTTP helper is responsible for prepending `VITE_API_BASE_URL` in Cloudflare
Workers production builds.

If the backend contract changes, rebuild `contracts` and update the closest
frontend API/helper tests before touching page UI.

## Validation

Use:

```bash
npm run build:contracts
npm run check:contracts
npm run test:web
npm run typecheck:web
npm run -w web build
```

For UI copy changes, also use:

```bash
npm run i18n:sync
npm run i18n:check
```

For broad layout or visual changes, combine these checks with a browser smoke
test of the affected pages.

### Frontend static checks

Run `npm run check:static` from the repository root after `npm ci`.
[Biome](../../biome.json) checks TS and TSX under `web/app` and
`review-console/src` separately so an empty match in either fails.
It rejects conditional Hook calls, unused imports and unused variables.
It leaves formatting and dependency arrays alone. Review effect dependencies
manually, including triggers such as clearing search errors on language changes.

### Standalone browser smoke

On pull requests and pushes to `main`, the GitHub Application job installs
the Chromium headless shell and Linux dependencies with the Playwright CLI
from `npm ci` after `npm run ci:app`. It runs the suite against that build.
A failed install or test fails Application and therefore Portable validation.

Local `ci:app`, `ci:portable` and `verify` omit the browser steps. To replay
after a successful `ci:app` or `ci:portable`, skip both build commands below.
For a standalone run after workspace installation, use the repository root with
`VITE_API_BASE_URL` unset. Install the Chromium headless shell once per
Playwright version. On a clean Linux runner use
`npx playwright install --with-deps chromium --only-shell` for system libraries.

```bash
npx playwright install chromium --only-shell
npm run build:contracts
npm run build -w web
npm run test:browser -w web
```

Rebuild after changing app code or assets. To keep the browser binary in the
checkout, set `PLAYWRIGHT_BROWSERS_PATH=0` for both install and test
(`$env:PLAYWRIGHT_BROWSERS_PATH='0'` in PowerShell). Reinstall after a clean
dependency install in that mode.

The [suite](../../web/browser/smoke.spec.ts) checks English desktop and
Chinese 390px touch interactions in Chromium, including filters, table
semantics, mechanic notes, publication selection and class previews, prepared
slots, keyboard navigation and cross-tab updates. The
[refresh cases](../../web/browser/refresh.spec.ts) hold back detail and related
requests, change spell IDs, and exercise incremental batch failures and copy
readiness. Each case gets fresh storage.
[Request interception](../../web/browser/fixtures.ts) serves the built SPA
from `web/build/client` and synthetic API responses. Unexpected network
requests and uncaught page errors fail the case. No server or database is
needed. Keep device and visual review for layouts outside these assertions.

Allow several seconds locally for one worker, excluding install and build.
Use `npm run test:browser -w web -- --grep "390px" --trace on` to isolate
touch failures or `--repeat-each=3` to check stability. Inspect the reported
assertion and any local trace under `web/node_modules/.cache/browser-smoke`
before the next run replaces the output. Keep traces private.

## Related Docs

- [../features.md](../features.md)
- [../frontend-map.md](../frontend-map.md)
- [../design.md](../design.md)
- [../i18n.md](../i18n.md)
- [../../web/README.md](../../web/README.md)
- [../mvp/v3.5/normalized-rules-frontend-consumer-plan.md](../mvp/v3.5/normalized-rules-frontend-consumer-plan.md)
