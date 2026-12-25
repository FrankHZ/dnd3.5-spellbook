# Server Module

## Responsibility

`server/` owns the Express API, backend request validation, Prisma runtime
clients, and the mapping from rules/content data into shared DTOs. It should
serve application behavior; parser, source-data inspection, and rules patch
work belong in `data-tools/`.

## Main Boundaries

- API registration starts in `server/src/app.ts`.
- HTTP route modules live under `server/src/routes/`.
- Controllers translate HTTP concerns into service calls under
  `server/src/controllers/`.
- Spell behavior is split under `server/src/services/spells/`:
  - `spells.service*.ts` files own feature behavior.
  - `*.repo.rules.ts` reads legacy rules-side data.
  - `spells.repo.content.ts` reads localized names, text, and summary overlays.
  - `spells.repo.normalized-content.ts` reads normalized runtime content.
  - `spells.repo.read.ts` selects normalized content by default or the explicit
    `SPELL_READ_SOURCE=rules` legacy path.
  - `*.mapper.ts` shapes records into contract DTOs.
- Meta, class, domain, and rulebook APIs have narrower service modules under
  `server/src/services/`.
- The status API lives under `/api/status/*`:
  - `/api/status/app` reports backend deploy metadata from explicit environment
    variables with local-development fallback values and a public content DB
    summary for the About / Status page.
  - `/api/status/db` reports read-only runtime DB role/provenance state and
    must not upload, migrate, or activate artifacts. In production it is
    operator-facing by default.
- Prisma client wrappers live in `server/src/lib/`.

## Module Imports

Server source uses Node package imports owned by `server/package.json`:

- `#server/*` maps to `server/src/*`.
- `#prisma-rules-clean/*` maps to the rules-clean Prisma schema/client tree.
- `#prisma-content/*` maps to the content Prisma schema/client tree.
- `#prisma-app-state/*` maps to the app-state Prisma schema/client tree.

Do not add new `~` imports or TypeScript-only `paths` aliases in the server
package. The production build runs plain `tsc`, so runtime-resolvable import
specifiers are part of the module boundary.

`server/package.json` uses a custom `source` condition for local TS execution
and a default condition for built runtime execution:

- `npm run -w server dev` and npm-managed `tsx` maintenance scripts set
  `NODE_OPTIONS=--conditions=source` and resolve package imports to `.ts`
  source.
- `npm run -w server test` uses `server/vitest.config.ts`
  `resolve.conditions: ["source"]` so Vitest resolves package imports to
  `.ts` source without sending source resolution through raw Node loading.
- `npm run -w server start` and `npm run -w server check:runtime` do not set
  the source condition and resolve package imports to `dist/`.

Do not run server maintenance scripts that import server code with bare `tsx`
unless you explicitly pass the source condition.

## Data Ownership

The current runtime reads three SQLite connection roles:

- `RULES_DATABASE_URL`: legacy rules-side content input.
- `CONTENT_DATABASE_URL`: generated normalized runtime content and overlays
  such as i18n names, descriptions, and summaries. `APP_DATABASE_URL` is a compatibility
  fallback for this same content DB.
- `APP_STATE_DATABASE_URL`: future user/app-state data such as server-owned
  users, notes, synced collections, or preferences.

Do not add server-owned user state to the content DB. Runtime SQLite files are
operator-owned local inputs; inspecting this boundary does not authorize writes.

Rulebook publication metadata is content-overlay data. The rules DB remains the
source for base rulebook identity and edition membership, while
`RulebookContent` supplies display labels plus `publicationCategory`,
`publicationFamily`, `publicationSourceKind`, `publicationDisplayOrder`, and
`publicationReviewStatus` for `/api/rulebooks`; it can also carry publication
year/date, URL, and cover-image path when the local data source has them. Do not
make frontend consumers regroup rulebooks from raw abbreviations or edition
labels when these fields are present.

`GET /api/status/db` is the operator-facing runtime check for this boundary. It
reports sanitized file role state, the active spell read source, the latest
`RulesContentBuild`, and normalized content table counts without exposing raw
source data or full filesystem paths.

`GET /api/rulebooks/publication-stats` returns one aggregate `items` array for
all DnD 3.5 rulebook identities, including books with no local canonical spells,
plus DnD 3.0 books with an activated supported class source. The selectable
`/api/rulebooks` catalog remains limited to 3.5 books with spells.
`siteSpellCount` counts distinct `SpellContent.id` grouped by canonical
`sourceRulebookId`, independently of the legacy read rollback setting. It is
the site's canonical content count, not the original book's spell total or QA
coverage. Translation variants, appearances and spell-list relations do not
increase it; different publication spell entities are not collapsed by name.

`classSources.supported` contains only accepted positive class/version sources,
with stable class and variant IDs, name/slug/prestige, optional existing class
name overlay (`lang`/`variant`), list kind (`spells`, `maneuvers`, `infusions`)
and relation. `coverage` is `bounded-candidates` for books with investigated
rows and `unknown` otherwise (also before mapping activation). Separate excluded
and uncertain candidate counts describe the bounded investigation, not whole-book
totals. `inventoryComplete` is always false. Missing/unknown sources cannot be
presented as a certified zero. The accepted revision is explicit; private source
text/evidence is never returned by this endpoint or read at runtime.

Optional `domainSources` reports [activated domain definitions](../operations/import-workflow.md#domain-definitions).
Each `supported` entry contains `domainId`, canonical `name` and `slug`. A domain
can occur in multiple books, once per book. Coverage is `bounded-candidates`
and `inventoryComplete` is false. Omission means unknown, including when
the migration or activation marker is missing, the stored pair count differs,
or a book has no confirmed definition. Neither the list nor its length
determines spell availability, domain filters or complete book totals.

This aggregate uses a fixed number of queries and has no new cache. It does not
change `/api/classes`: that endpoint continues to derive available filters from
spell-class relationships in the selected publications. Formal class sources
and spell availability differ, for example in Spell Compendium, which provides
spells for classes introduced elsewhere. Search/Browse and prepared-book class
choices must continue using their existing availability semantics.

Public UI surfaces should use the redacted content summary in
`GET /api/status/app` instead of depending on `/api/status/db`.

In the split frontend/API topology, production browser access to the API
is cross-origin. Keep `SPELLBOOK_CORS_ORIGINS` explicit for the accepted
Cloudflare Workers frontend origins; do not make production CORS permissive.

All three database roles must be configured before startup. The rules client
rejects a missing `RULES_DATABASE_URL` during module import, before the HTTP
listener starts, matching the existing content and app-state client boundary.

## Contracts

Server responses should use DTOs exported from `@dnd/contracts`. If a response
shape changes, update `contracts/` first, rebuild it, and then validate both
server and web consumers.

`ApiErrorResponse.code` carries optional stable machine-readable error codes.
`GET /api/spells/search` defaults to `mode=name`. `mode=full` requires at least
one whitespace-delimited term with three Unicode code points; shorter terms
are ignored. It reuses the name-search filters but requires a compatible
content FTS index. A legacy read source or missing/incompatible index returns
`FULL_TEXT_SEARCH_UNAVAILABLE`, never a silent name-search fallback.

`POST /api/spells/resolve` takes names and rulebook ids in its JSON body. Its
`lang` and `variant` come from the standard spell query context and the selected
variant is used for both exact localized-name matching and returned overlays.

Browse/Search normalized filter contracts are owned by the server plus
contracts boundary. The current public normalized filter vocabulary is:

- taxonomy ids: `schoolIds`, `subschoolIds`, `descriptorIds`
- descriptor buckets: `descriptorBuckets` for public descriptor options that are
  not legacy descriptor ids
- base component keys: `componentKeys`
- accepted mechanics buckets: `castingTimeKeys`, `rangeKeys`, and
  `durationKeys`, plus `savingThrowKeys` and `spellResistanceKeys`

`componentKeys` accepts stable normalized keys only and uses `all` semantics:
every selected component must be present. `castingTimeKeys`, `rangeKeys`, and
`durationKeys`, plus `savingThrowKeys` and `spellResistanceKeys`, use `any`
semantics within each family and `all` semantics across selected families.
Extra component text, unaccepted mechanics facets, and separate Tome of Battle
query params remain review-only until an explicit feature scope accepts them.
Content-backed Spell Detail includes structured normalized facets under
`casting.mechanics` for casting time, range, target, effect, area, duration,
saving throw, and spell resistance. Each facet exposes `category`, `amount`,
`unit`, `flags`, `normalizedText`, and `displayCoverage`. Existing accepted
duration, saving throw, and spell resistance note flags remain available on
their facet objects. The legacy rules read source does not infer structured
mechanics or coverage from raw strings.

Normalized detail alone reads the optional [whole-value projection](../operations/import-workflow.md#whole-mechanic-translations).
It adds `translationZh: { rawText, text }` only for an English `partial` or
`review` facet with the same spell, field and exact raw value in the projection,
facet and spell. An absent table or unmatched row leaves the response unchanged.
Clients can ignore the property. All original fields, notes and filter inputs
retain their existing meaning.

Only the detail DTO projects complete personal ranges with an explicit touch
alternative or conjunction as `personal_or_touch` or `personal_and_touch`.
These categories let older clients fall back to the whole raw range. Plain
personal and incomplete ranges keep their stored categories. Search and
aggregation use the stored `personal` bucket throughout.

For complete saving throws and spell resistance, the detail DTO looks up the
entire `normalizedText` in the field's [phrase map](../../contracts/src/dto/spell.ts).
It exposes the matching ID with underscores as `category`. This protects older
clients from reducing a conditional value to a single save or yes/no. Other
categories, flags and raw fields pass through unchanged. Filters still use
accepted database categories and the public keys. In particular,
`None; see text` and `None (see text)` stay in `special` and never join the `none` filter.

Taxonomy vocabulary items include `sourceKind` and `category` metadata. Tome of
Battle disciplines and maneuver categories are marked as `sourceKind:
"maneuver"` so frontend grouping does not need to parse raw names or keys.
Legacy combined school/subschool labels are not public vocabulary; generated
content splits them into base taxonomy facets, and server fallback query logic
expands single base ids across old combined legacy ids.
Legacy descriptor noise such as `see text...` is exposed through the descriptor
bucket `descriptorBuckets=see-text` / `key: "see-text"`; server fallback query
logic expands that bucket across the old legacy descriptor ids, and spell DTOs
may include descriptor `rawText` / `note` so detail views can explain the
source note.

`GET /api/meta/filters` is the vocabulary source for frontend consumers. Do not
make the frontend derive component or mechanics filters from raw spell fields.

## Validation

Run the affected API tests first (for example,
`npm run -w server test -- --run tests/spells.search.test.ts` for search).
`npm run test:server` runs the full API suite against disposable synthetic
SQLite fixtures, without touching operator-owned runtime databases.

Rebuild and check contracts when shared exports change. Regenerate Prisma
clients after schema changes. Build the server and check compiled imports when
module resolution or runtime packaging changes; commands live in the
[server README](../../server/README.md#setup-and-commands).
Local data acceptance belongs to data-tools only when source data, import
behavior, or DB fingerprints are affected. Documentation-only edits need link,
command, and diff checks. Remote PR CI remains the merge gate.

## Related Docs

- [../features.md](../features.md)
- [../operations/data-setup.md](../operations/data-setup.md)
- [../operations/deployment.md](../operations/deployment.md)
- [../../server/README.md](../../server/README.md)

### Selected effective spell overlay

Chinese spell requests with no variant, and `lang=zh&variant=effective`, select
stored effective text when present, then CHM, then canonical English. Explicit
`variant=chm` or another variant selects only that variant with the existing
English fallback. Detail, list/batch, by-level, localized name search and resolve
use this selection in both content and legacy rules read modes. Matching selects
the field owner before comparing a localized name, so a superseded CHM name
cannot resolve or match a default name search. Exact English resolve fallback
remains available.

`i18n.lang=zh` is the request namespace; `nameProvenance.language` and
`bodyProvenance.language` describe the actual field language. Lists and resolve
return name provenance; detail also returns body provenance. Metadata contains
`schemaVersion`, `acceptedRevision` and original field `origin` (`native`,
`independent`, `chm`, or historical `english`). Native/CHM source keys are retained;
independent/English keys are null. Effective detail omits a row source key because
fields may have different origins.

The selected final [SC envelope](../operations/sc-final-source-binding.md)
separately exposes `review.disposition`, its accepted revision, original-entry
review status and source-question IDs. Retained CHM remains CHM with
`source-reviewed-retention`; original-source review does not make it a new
translation. Original ambiguities remain faithful reader notes in the selected
body, not new rules decisions. English original PDFs and applicable official
errata govern source review; CHM, dice and derived English DB text are references.
An amended body exposes current/original accepted revisions and status, plus a
safe `priorAmendment` summary when a previous amendment was superseded (4736).
Its origin continues to describe the original owner. Names cannot carry body
amendments. Private paths, raw proof, source passages and span locators never
enter these DTOs.

The fixed [action-clause correction owner](../operations/action-corrections.md)
exposes `clauseReview` with accepted local proposal IDs, `scope: clauses` and
`wholeBodyReviewed: false`. Original review remains safe prior metadata rather
than a new whole-body label; field origin retains its original meaning. The one
new overlay's unchanged CHM name has `retainedReference.reviewed: false` and no
name QA claim. Unknown correction/prior authority fails closed under the same
effective-provenance error contract; no private evidence enters DTOs.

Both historical and final stored writer envelopes are validated against the
selected spell, book, field, language, origin and material evidence. Final
metadata must bind the exact selected candidate, field-disposition input and
accepted original/source-review packages, including active and prior amendments.
Invalid/missing effective metadata fails closed with HTTP 500 and sanitized
`INVALID_EFFECTIVE_PROVENANCE`; it cannot silently fall back to CHM. Runtime
checks storage integrity, while authenticating private source quality and
acceptance remains the maintained writer/validator's responsibility. Legacy CHM
rows may have null provenance and retain their responses.

Effective Chinese text continues to consume accepted `zh/chm` summaries with
their original variant and source key. English uses accepted `en/imarvin`.
Summary QA is independent of name/body review. Full-text Chinese search selects
the same text variant and CHM fallback where effective text is absent, plus
canonical `en/default`. Explicit variants do not search another Chinese variant.
Search documents include only the maintained selected summary and canonical
English aliases, so superseded Chinese names or other summary variants cannot
leak through English documents. The existing index-state gate requires version 2;
older indexes return `FULL_TEXT_SEARCH_UNAVAILABLE` (503) until the maintained
`npm run -w data-tools content:search:rebuild` runs after final text and summaries
are integrated on an authorized target. This consumer change does not write DBs
or activate production content.
