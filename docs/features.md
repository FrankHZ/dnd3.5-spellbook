# Feature Map

| Player or DM task | Entry point | What you can do | Limit | Details |
| --- | --- | --- | --- | --- |
| Player · Browse spell lists | `/` → `/browse` | Combine classes and domains, choose a level or all levels and refine by mechanics | Select at least one class or domain. Shared links use the reader's books | [Browse](#browse), [Filter vocabulary](#rule-metadata) |
| Either · Look up a spell | Header search or `/search` | Search names or opt into full text, keeping filters in the URL | Full text needs a token of at least three characters and API support | [Search](#search) |
| Player · Save a shortlist | Full card or spell detail → Add to favorites | Review saved spells at `/spellbooks/default` | One favorite per spell ID in this browser | [Favorites](#spellbooks-and-favorites) |
| Player · Track daily spells | Prepare → `/spellbooks/prepared` | Add copies, paste names, reserve entries, mark uses and copy a table | You check eligibility and slots. Copy needs all records loaded | [Prepared spells](#prepared-spells) |
| Player · Back up a book | `/spellbooks` → `/spellbooks/:id` | Export or import JSON for one book | Only Favorites supports merging. Review skipped entries before replacing | [Import and export](#json-import-and-export) |
| DM · Choose table sources | `/publications` → Source filters | Choose books and independently narrow class and domain suggestions | Existing selections stay active. Unverified candidates remain available | [Publications](#publications) |
| Either · Inspect a book | `/publications` → class or domain count | Preview confirmed class versions and domain definitions | Partial evidence only. Spell grants do not establish a definition | [Card counts](#publications) |
| DM · Check a ruling | Spell name → `/spells/:id` | Compare mechanics and related versions. Inspect dotted class and domain names for sources | Only known matches and sources appear | [Spell detail](#spell-detail) |
| Either · Flag a content error | Spell overview → Report an error | Send a private note or copy the draft | Submission requires configured verification | [Reports](#content-reports) |
| Either · Adjust lists | `/settings` and the list detail toggle | Change density, prestige options and card detail | Preferences stay in this browser | [Settings](#settings), [Storage](#data-backing-boundary) |
| Either · Read in Chinese | Navigation language selector and `/settings` | Switch language and adjust English comparisons | Missing translations can fall back to English | [Language](#language-and-content-variants), [Navigation](#feedback-and-ui-shell) |
| Either · Check site status and credits | `/about` | Check builds, content status and source credits | Read-only. Detailed DB diagnostics are restricted | [About](#about--status) |
| Either · Consult offline material | Local SC `index.html` | Follow class, domain and alphabetical links | Static reference only | [Offline SC HTML](#offline-sc-html) |

The sections below link tasks to implementation files. Routes are defined in
[the route table](../web/app/routes.ts).

See [local storage and API boundaries](#data-backing-boundary) before sharing
links or moving books.

The [v1.4 content acceptance](releases/v1.4/ACCEPTANCE.md) records the delivered
data scope and exclusions. Historical snapshots do not override this map.

## Data Backing Boundary

The user-facing spell, metadata, and localization features are backed by
prepared rules/content data served through backend APIs.

- the content DB holds normalized rules and app-owned overlays such as localized
  names, rulebook labels and short descriptions. APIs read prepared data, not raw files
- collections and preferences use browser storage for this site and profile.
  Clearing site data can erase them. Export each book before switching browsers
  or devices. The app-state DB has no user-facing features
- tabs for this site in the same browser profile pick up saved Favorites and
  Prepared changes. Each sequential edit uses the latest saved collection,
  even when a tab still shows an older view. Simultaneous writes are not
  atomic and can overwrite each other. Edit in one tab at a time
- shared Browse and Search links carry URL filters and pagination. The recipient's
  book selection, card display and collections stay local. Loading spell records
  and resolving pasted names still require the API

Database ownership, rebuild commands, fixture policy, provenance tracking, and deployment activation are documented in
`docs/operations/data-setup.md`, `docs/operations/import-workflow.md`, and `docs/operations/deployment.md`.

## Browse

Users can browse spells by class, domain, spell level, and selected rulebooks.

Current behavior:

- `/` redirects to `/browse`. Choose at least one class or domain. Both can
  contribute results. The [source filters](#publications) narrow suggestions
  in Browse and Search while keeping selected IDs active until removed
- level can be a single level or all levels
- selected rulebooks constrain the result set
- URL filters can constrain results by normalized school, subschool, and
  descriptor ids
- API filters can constrain results by normalized base spell components through
  `componentKeys`; Browse exposes this server-provided vocabulary in the
  Advanced filters panel
- API filters can constrain results by accepted normalized mechanics buckets
  through `castingTimeKeys`, `rangeKeys`, `durationKeys`, and
  `savingThrowKeys`, plus `spellResistanceKeys`; Browse exposes this
  server-provided vocabulary in the Advanced filters panel
- Chinese UI localizes accepted mechanics filter bucket labels from the
  maintained `spell-filter-vocabulary` resources
- the Advanced filters panel drafts taxonomy, component, and mechanics changes
  locally, then applies them to the shareable URL in one action
- default rulebooks are supplied by the backend when no explicit rulebook ids
  are provided
- the spell-list area shows a compact shared scope summary with selected
  class/domain filter counts, level, taxonomy filter count, component filter
  count, mechanics filter count, and rulebook scope
- Display settings control list density. The sidebar detail toggle shares one
  browser preference with Search and Favorites
- summary spell cards are scan-only; favorite/prepare actions are shown in
  full-detail card mode
- spell cards can show compact special-component markers such as `M`, `AF`,
  `DF`, or `XP` beside spell names
- results are paginated
- pagination controls expose ordinary shareable links that preserve the active
  URL filters for copied, new-tab, and non-JavaScript navigation
- initial and replacement requests show a loading state instead of presenting
  results from the previous visible scope
- English and Chinese UI/content modes preserve the same response shape

Key code:

- `web/app/features/browse/BrowseSpellsPage.tsx`
- `web/app/components/SpellCard.tsx`
- `web/app/features/spells/SpellFilterScopeSummary.tsx`
- `web/app/api/spells.ts`
- `server/src/controllers/spells.controller.ts`
- `server/src/services/spells/spells.service.by-level.ts`
- `server/tests/spells.by-level.test.ts`

## Search

Users can search spells by name by default or deliberately switch to
content-backed full-text search.

Current behavior:

- name search requires two characters in English mode. Chinese mode also
  accepts a single Han character in the supported ranges
- Search exposes a compact Name / Full text mode control; omitted `mode` stays
  canonical as name search, while `mode=full` is explicit and shareable
- full-text search requires at least one whitespace-delimited token with three
  Unicode code points; shorter-only queries keep URL/filter state and prompt
  for a longer term without issuing an API request
- when full-text search is unavailable, Search preserves the query and filters
  and offers an explicit switch back to name mode instead of silently changing
  search behavior
- rulebook filtering is supported
- URL filters can constrain search by class, domain, and a specific numeric
  level; omitted level means any level in Search
- URL filters can also constrain search by normalized `schoolIds`,
  `subschoolIds`, and `descriptorIds` using the same comma-separated id-list
  convention
- API filters can also constrain search by normalized base spell components via
  `componentKeys`, using stable server-provided keys rather than raw component
  strings
- descriptor filter vocabulary collapses legacy `see text...` values into the
  server-provided `See text` option via `descriptorBuckets=see-text` instead
  of exposing those source artifacts individually
- API filters can also constrain search by accepted normalized mechanics
  buckets via `castingTimeKeys`, `rangeKeys`, `durationKeys`, and
  `savingThrowKeys`, plus `spellResistanceKeys`
- the Search sidebar exposes editable class, domain, and level controls
- the Search sidebar exposes the same school, subschool, and descriptor scope
  controls as Browse without making name lookup secondary
- the Search sidebar also exposes the same normalized base component controls as
  Browse
- the Search sidebar also exposes the same accepted normalized mechanics
  controls as Browse
- Chinese UI localizes accepted mechanics filter bucket labels from the same
  maintained vocabulary used by Browse
- Search uses the same Advanced filters panel as Browse so secondary filter
  changes do not update the URL until users apply the draft
- header search preserves current Browse or Search filter scope while replacing
  the query; Enter and the primary Search button use name mode, while the
  attached Full text button explicitly uses full-text mode
- the spell-list area uses the same compact scope summary as Browse, including
  active taxonomy, component, mechanics, and selected rulebook scope
- Display settings control list density. The sidebar detail toggle shares one
  browser preference with Browse and Favorites
- summary spell cards are scan-only; favorite/prepare actions are shown in
  full-detail card mode
- spell cards can show compact special-component markers such as `M`, `AF`,
  `DF`, or `XP` beside spell names
- results are paginated
- pagination controls expose ordinary shareable links that preserve the active
  query, mode, and filter scope while setting the target page
- valid replacement requests show a loading state instead of presenting
  results from the previous visible search scope
- empty or too-short usable queries show local guidance rather than a failed
  request

Key code:

- `web/app/features/search/SearchSpellsPage.tsx`
- `web/app/components/SpellCard.tsx`
- `web/app/features/spells/SpellFilterScopeSummary.tsx`
- `web/app/features/search/search-url.ts`
- `web/app/features/search/validation.ts`
- `web/app/api/spells.ts`
- `server/src/controllers/spells.controller.ts`
- `server/src/services/spells/spells.service.ts`
- `server/tests/spells.search.test.ts`

## Spell Detail

Users can open a spell detail page with rule text, metadata, class/domain levels,
components, mechanics, and related spell references.

Current behavior:

- hover, focus or tap a dotted class or domain name to see confirmed publications,
  including variant and reprint labels. PHB core classes and entries without
  confirmed sources stay plain. Levels remain readable while sources load or fail.
- those previews use publication evidence across books regardless of selection
  or source switches. They describe the class or domain. The overview identifies
  the spell's own book. Full list cards show levels without these previews
- invalid URLs show an invalid-ID message. Missing spells show a not-found message
- Chinese content overlays are applied when available
- spell names follow the Chinese Display setting for English comparison text
- source, school/subschool, and descriptor metadata are grouped in the detail
  sidebar overview, while the page header focuses on the spell name, short
  description, and local actions
- detail pages render related spell references when matches exist
- related results are split into same-name matches and variant-form matches
- related result ordering is deterministic by source rulebook abbreviation,
  page, then spell id, while visible labels use the shared rulebook display
  helper
- content-backed detail responses expose structured normalized mechanics for
  casting time, range, target, effect, area, duration, saving throw, and spell
  resistance under `casting.mechanics`; each facet includes its category,
  amount/unit, flags, normalized English text, and explicit display coverage
- Spell Detail uses deterministic normalized English text for complete facets
  in English mode and formats the structured category, amount/unit, and flags
  through maintained Chinese vocabulary in Chinese mode
- Target, area and effect use whole field-specific phrases. Counts, willingness,
  pairwise distance limits, origins, shape and alternatives stay together in
  the detail row. These fields do not contribute filter buckets. New phrases
  require complete metadata from a separately accepted content projection.
  Replay the fixed first batch from revision `78f3395` with its pinned parser
- Chinese detail can show a separately reviewed [whole translation](i18n.md)
  for a partial or review facet. English and unmatched values retain raw
  text. Structured secondary notes still follow the original facet coverage

Key code:

- `web/app/features/spells/SpellDetailPage.tsx`
- `web/app/features/spells/LevelsSection.tsx`
- `web/app/features/spells/level-sources.ts`
- `web/app/i18n/display/spell-mechanics.ts`
- `web/app/features/spells/RelatedSpellsSection.tsx`
- `web/app/api/spells.ts`
- `server/src/controllers/spells.controller.ts`
- `server/src/services/spells/spells.service.ts`
- `server/tests/spells.detail.test.ts`

## Content Reports

On a spell detail page, choose **Report an error** in the overview. Describe
the problem without personal information. Review the spell ID and link,
language, displayed name, summary and body sources, and frontend version.

- submitting after verification sends the note and context to a private
  maintainer inbox without sign-in or collection data. A receipt confirms
  delivery. Maintainers review corrections separately
- if submission is unavailable, use **Copy draft** to keep the note and
  context without the verification token. A failed submission keeps the draft
  on the current spell and requires fresh verification to retry

Key code:

- `web/app/features/spells/SpellReportDialog.tsx`
- `web/app/features/spells/spell-report.ts`
- `server/src/routes/spell-reports.routes.ts`
- `server/src/services/spell-report.service.ts`

## Rule Metadata

Users rely on rulebooks, classes, domains, schools, subschools, and descriptors
as filter labels and spell metadata.

Current behavior:

- metadata is exposed through dedicated API endpoints
- normalized taxonomy filter vocabulary is exposed by `GET /api/meta/filters`
- taxonomy filter vocabulary includes `sourceKind` and `category` metadata so
  Tome of Battle disciplines and maneuver categories can be grouped separately
  from ordinary spell schools/subschools
- Tome of Battle discipline/category options are hidden from school/subschool
  filter controls unless the selected rulebook scope includes that rulebook
- combined legacy school/subschool labels are split into their base taxonomy
  filters rather than shown as separate combined options
- normalized base component filter vocabulary is exposed by
  `GET /api/meta/filters` under `components.base`
- accepted normalized mechanics filter vocabulary is exposed by
  `GET /api/meta/filters` under `mechanics.castingTimes` and
  `mechanics.ranges`, plus duration buckets under `mechanics.durations` and
  saving throw buckets under `mechanics.savingThrows`, and spell resistance
  buckets under `mechanics.spellResistances`
- frontend locale QA audits accepted mechanics vocabulary against shared
  contract keys so new mechanics buckets require English and Chinese labels
- Spell Detail exposes structured normalized mechanic facets and display
  coverage as optional `casting.mechanics` metadata when served from normalized
  content; the legacy rules read source does not infer that metadata
- rulebook responses preserve source `abbr` and can include curated
  `displayAbbr` / `displayName` metadata from normalized content
- rulebook list responses can include publication grouping metadata from
  normalized content: category, family, source kind, display order, and review
  status, plus publication year/date, URL, and cover-image path when available
- frontend rulebook display uses a shared helper so English and default Chinese
  display can show curated/source abbreviations consistently
- frontend content preserves the existing browser-local rulebook label preference
  for compatibility, but Settings no longer exposes a rulebook display control
- Chinese display names are available where local app data provides overlays
- frontend bootstrapping loads metadata for selectors and labels

Key code:

- `web/app/api/bootstrap.ts`
- `web/app/api/meta.ts`
- `web/app/bootstrap/useBootstrap.ts`
- `web/app/i18n/display/rulebook.ts`
- `web/app/i18n/hooks/useRulebookDisplay.ts`
- `server/src/routes/meta.routes.ts`
- `server/src/routes/rulebooks.routes.ts`
- `server/src/routes/classes.routes.ts`
- `server/src/routes/domains.routes.ts`
- `server/tests/meta.test.ts`
- `server/tests/rulebooks.test.ts`
- `server/tests/classes.test.ts`
- `server/tests/domains.test.ts`

## Publications

Users can inspect publication/rulebook metadata and manage the rulebook scope
used by Browse and Search.

Current behavior:

- `/publications` groups rulebooks by API-provided `publicationCategory` and
  `publicationFamily` metadata rather than frontend abbreviation or edition
  heuristics
- publication cards show localized rulebook titles with curated display
  abbreviations, falling back to source abbreviations when no display override
  exists; publication year/date or source URL appears when the API exposes it,
  while review-oriented metadata stays out of the reader-facing index
- the scroll icon counts canonical site records once each, including spells,
  maneuvers and infusions. A dash indicates unavailable statistics
- the people icon counts confirmed class versions, including prestige classes,
  maneuver lists and infusions. The sun counts distinct domain IDs defined in
  that book. A domain defined in two books counts once in each. A spell grant
  alone establishes neither a class source nor a domain definition
- both counts use only supported records with `bounded-candidates` coverage.
  Both inventories are partial. Missing or empty evidence hides the corresponding
  button. Book selection and source switches do not change these counts
- hover, focus or tap a class or domain count to preview names without
  selecting the book. With focus on the button, use Up/Down, Page Up/Down
  or Home/End to scroll and Escape to dismiss. Chinese names follow the
  class/domain comparison preference and fall back to English. Source links open separately
- the optional class source switch defaults to off and resets with publication
  defaults. Browse, Search and prepared recommendations start with classes
  available through `/api/classes` under the current prestige setting. With
  the switch on, one confirmed source in the effective books suffices. PHB
  classes are exempt. Candidates without evidence stay visible as unverified.
  The picker lists only 3.5 books. With filtering on, a 3.0 source can qualify
  through an existing explicit book ID if the class also has spells in the
  effective book set. A source alone never adds a class to that set
- the independent domain switch also defaults to off and resets with publication
  defaults. Browse, Search and prepared recommendations only offer domains from
  `/api/domains`. With filtering on, any confirmed definition in the response's
  effective rulebooks suffices. Only bounded supported records count. PHB 3.5
  domains (IDs 97–118) are exempt. Coverage is incomplete, so unknown domains
  remain available as unverified even when statistics fail. Existing selections
  still drive queries and prepared levels
- `/api/rulebooks/publication-stats` supplies the source evidence. Existing
  out-of-scope selections remain active and removable. A separate all-book
  lookup resolves missing names only. Clearing every book uses the server's
  default scope for spell queries
- users can search publications by title, abbreviation, family, or year, clear
  the active search query in one click, and filter the catalog to selected
  rulebooks only
- users can sort cards within each existing category/family by publication date
  or display abbreviation; category and family ordering stays stable
- users can select or clear visible results, toggle a category or family, toggle one
  rulebook, or reset to the browser-local default rulebook scope
- selected rulebooks remain stored in browser-local preferences and continue to
  affect Browse/Search behavior
- Browse/Search scope summaries link rulebook scope management to
  `/publications`
- page loading and error states follow the rulebook data consumed by this page;
  failures in unrelated bootstrap metadata do not hide loaded publications
- English and Chinese UI modes preserve the same page behavior
- source switches affect suggestions only. They do not enforce campaign rules
  or override spell availability

Key code:

- `web/app/features/publications/PublicationScopePage.tsx`
- `web/app/features/publications/PublicationCard.tsx`
- `web/app/bootstrap/usePublicationStats.ts`
- `web/app/bootstrap/useClassScope.ts`
- `web/app/bootstrap/useDomainScope.ts`
- `web/app/bootstrap/source-scope.ts`
- `web/app/features/publications/publication-groups.ts`
- `web/app/routes/publications.tsx`
- `web/app/api/bootstrap.ts`
- `server/src/routes/rulebooks.routes.ts`
- `server/src/services/rulebooks.service.ts`
- `server/tests/rulebooks.test.ts`

## Spellbooks And Favorites

Open `/spellbooks` to choose **Favorite** or **Prepared**. Each book links to
`/spellbooks/:id` and shows its saved count in the directory.

- toggle a favorite from spell detail or a full card. The book stores unique
  spell IDs and loads their current summaries in batches
- **Show more information** switches between summary and full cards across
  Favorites, Browse and Search. Both link to spell detail. Only full cards
  show favorite and prepare actions
- clearing Favorites removes its saved IDs. Prepared copies belong to a
  separate book. See [JSON import and export](#json-import-and-export) for backup

Key code:

- `web/app/features/collections/SpellbooksIndexPage.tsx`
- `web/app/features/collections/SpellbookDetailPage.tsx`
- `web/app/features/collections/spell-id/SpellIdBookDetail.tsx`
- `web/app/components/SpellCard.tsx`
- `web/app/features/collections/spell-id/SpellIdBookJsonActions.tsx`
- `web/app/features/collections/spell-id/spell-id-json.ts`
- `web/app/state/collections-state.tsx`
- `web/app/storage/collections.ts`
- `web/app/storage/collections.selectors.ts`
- `server/tests/spells.batch.test.ts`

## Prepared Spells

Use **Prepare** on spell detail or a full card to add one unused copy to
the active prepared book. Repeating the action adds independent copies.
This is a basic tracker. Players decide which spells and slots are legal.

- bulk paste resolves names against the selected books. Review ambiguous
  matches and add the chosen results. Unresolved names add no entries
- select classes or domains to group entries by the lowest matching level.
  With no match, the calculation uses the lowest available level. Metamagic
  adjusts that level. An explicit level override takes precedence
- [source filters](#publications) affect new recommendations. Already selected
  classes and domains still determine levels even when marked out of scope
- levels outside 0–9 appear separately under their actual values. For example,
  a level 9 spell with a +2 adjustment appears under **Level 11 · Out of range**.
  In **Edit** mode, correct the level override or metamagic manually
- in **Normal** mode, select an unlocked entry to mark it used or undo a use.
  **Reset used** restores all used copies in the book and leaves reservations
  intact
- in **Edit** mode, change a copy's display name, notes, metamagic or level,
  remove it, or lock it as reserved. Reserved copies ignore normal use toggles.
  Unlocking returns the copy to unused
- the sticky toolbar can show empty levels in the responsive card layout.
  Loading and batch errors have
  separate states so an incomplete grid does not look like an empty book
- simple copy puts names in level columns as tab-separated text (TSV).
  After levels 0–9 it appends one column per out-of-range level present,
  such as `Level 11 (out of range)`
- detailed copy includes IDs, names, levels, prepared and used counts,
  adjustments and notes. It can group matching rows. Use JSON to preserve
  individual reservations
- both copy options require a nonempty book and successfully loaded spell
  records for every entry. Blank or incomplete TSV cannot count as a successful copy

Key code:

- `web/app/features/collections/prepared/PreparedBookDetail.tsx`
- `web/app/features/collections/prepared/PreparedTable.tsx`
- `web/app/features/collections/prepared/PreparedTableCell.tsx`
- `web/app/features/collections/prepared/PreparedEntryEditDialog.tsx`
- `web/app/features/collections/prepared/prepared-derivation.ts`
- `web/app/features/collections/prepared/prepared-copy.ts`
- `web/app/features/collections/prepared/BulkPasteDialog.tsx`
- `web/app/features/collections/prepared/prepared-json-export.ts`
- `web/app/features/collections/prepared/prepared-import-model.ts`
- `web/app/storage/prepared-normalize.ts`
- `server/src/services/spells/spells.service.resolve.ts`
- `server/tests/spells.resolve.test.ts`

## JSON Import And Export

Export each book separately. JSON saves IDs and book data. Spell text and
site preferences stay outside the file. Use the matching book's import action.

- The Favorites export uses `schemaVersion`, `exportedAt` and `favoriteSpellIds`.
  IDs are normalized to unique positive integers. Merge keeps existing IDs
  and adds new ones without a replacement preview
- Prepared exports `preparedEntries` and `resolutionPrefs` with book metadata.
  Import replaces entries and class/domain selections together. Separate
  copies of one spell retain their individual states
- both importers check the schema version and required array, normalize values
  and verify spell IDs through the API. Empty files, imports with no valid
  matches and failed verification leave the current book intact
- before replacing either book, review the current count, valid incoming
  entries, skipped count and any missing spell IDs. Export a backup of the
  current book, cancel, or confirm to keep only the verified incoming entries
- if the target book changes during verification or before confirmation,
  the import stops. Review the latest book and start the import again

Key code:

- `web/app/features/collections/useBookImport.tsx`
- `web/app/features/collections/book-import.ts`
- `web/app/features/collections/spell-id/SpellIdBookJsonActions.tsx`
- `web/app/features/collections/spell-id/spell-id-json.ts`
- `web/app/features/collections/prepared/PreparedBookJsonActions.tsx`
- `web/app/features/collections/prepared/prepared-json-export.ts`
- `web/app/features/collections/prepared/prepared-import-model.ts`
- `web/app/components/ui/sonner.tsx`

## Language And Content Variants

Users can switch between English and Chinese UI/content behavior.

Current behavior:

- language preference is stored in browser-local state
- backend requests receive language query parameters
- spell endpoints may also receive a Chinese variant query parameter
- Chinese entity names and spell text are supplied by app-owned overlay data
- default Chinese spell reads use accepted effective fields, with retained CHM
  or English fallback where a field was not accepted; explicit `chm` requests
  remain available
- SC keeps its source-bound acceptance; other accepted Chinese names/bodies may
  be reviewed against database English, which is not original-book verification
- English remains the fallback baseline

Key code:

- `web/app/i18n/init.ts`
- `web/app/i18n/config.ts`
- `web/app/i18n/storage.ts`
- `web/app/i18n/display/`
- `web/app/i18n/hooks/`
- `web/app/api/http.ts`
- `server/src/middlewares/i18nQuery.ts`
- `server/src/utils/i18n.ts`
- `server/src/services/spells/spells.mapper.ts`

## Settings

Use Settings to adjust display density and class preferences. Change languages
from the navigation bar or menu and choose books on the Publications page.

Current behavior:

- settings are browser-local
- the Settings page contains no rulebook tabs, entries, selectors, or display
  controls; publication scope is owned by `/publications`
- Display settings control compact versus comfortable spell-list density
- Browse, Search and Favorites share a browser-local card detail toggle
- Class settings control whether prestige classes are included in selectors
- Chinese Display settings control English comparison text for spell names,
  class/domain labels, and other filter labels
- selected rulebooks affect browse/search behavior and are managed from
  Publications
- language selection affects both UI text and API query parameters

Key code:

- `web/app/features/settings/SettingsPage.tsx`
- `web/app/features/settings/DisplaySettings.tsx`
- `web/app/features/settings/ClassSettings.tsx`
- `web/app/features/display/useDisplayPrefs.ts`
- `web/app/state/user-prefs-state.tsx`
- `web/app/storage/userPrefs.ts`

## About / Status

Users and operators can view compact build, deployment, content, and source
credit status from the app.

Current behavior:

- `/about` shows frontend build metadata from `VITE_SPELLBOOK_*` build-time
  variables; Workers Builds exports its `WORKERS_CI_*` metadata into those
  variables during production builds
- the page header identifies the project as unofficial and distinguishes the
  MIT license for code from rights in game materials, translations and community
  compilations, even when the API is unavailable
- Status and Credits are separated into tabs so deployment diagnostics do not
  compete with source acknowledgements
- the page identifies the frontend hosting surface and the configured API
  origin; local development reports same-origin `/api`
- the page shows backend deploy metadata and a public content DB summary from
  `GET /api/status/app`
- detailed runtime DB provenance remains operator-facing through
  `GET /api/status/db`
- missing, local, or unavailable status data renders as a compact
  unavailable/local state instead of blocking the page
- the page includes compact English and Chinese community source credits, with
  detailed credit source notes under `docs/credits/`
- the page is read-only and does not upload, activate, or mutate DB artifacts

Key code:

- `web/app/features/about/AboutVersionPage.tsx`
- `web/app/features/about/build-metadata.ts`
- `web/app/features/about/credits.ts`
- `web/app/api/status.ts`
- `server/src/routes/status.routes.ts`
- `server/src/controllers/status.controller.ts`
- `server/src/services/app-status.service.ts`
- `server/src/services/db-status.service.ts`
- `server/tests/status.app.test.ts`
- `server/tests/status.db.test.ts`

## Feedback And UI Shell

Users get global toast feedback for collection and spell actions.

Current behavior:

- a single global toaster is mounted at the app root
- default toast duration is 2500ms
- toast placement is top-center
- collection JSON actions, favorite actions, and prepare actions use toast
  feedback
- wide screens use a navigation menu. Smaller screens use a sheet. Both
  offer direct links to Favorite and Prepared in addition to the book directory

Key code:

- `web/app/root.tsx`
- `web/app/layout/TopBar.tsx`
- `web/app/components/SpellActionButtons.tsx`
- `web/app/components/ui/sonner.tsx`
- `web/app/components/ui/navigation-menu.tsx`
- `web/app/components/ui/sheet.tsx`

## Offline SC HTML

Open `index.html` in a local Spell Compendium (SC) export. Follow class lists
by level, domain lists and powers, or A–Z pages by English spell name. The
grouped Chinese pages retain English names and stable spell anchors. Domain
lists mark verified SC membership with †.

These static pages can supply a CHM chapter. Local navigation works within
the export. Website links require a connection. The export does not include
the site's interactive filters, saved books or reporting form.

Cross-book domain entries retain their accepted version bindings; they do not
extend full-body QA to those books. Generated source-bearing HTML remains outside
the public code repository. Export usage and inputs belong in
[offline HTML operations](operations/offline-html.md).

## Non-Goals

The current app intentionally does not provide:

- accounts or backend sync
- full character sheets
- automatic spell-slot legality enforcement
- multi-edition support
- a broad rules engine beyond spell-centric workflows
- a hardened production operations model
