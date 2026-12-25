# Class Source Evidence

`data-tools` owns the directory-first CHM source inspection command. The owning
[source-mapping issue](https://github.com/FrankHZ/dnd3.5-spellbook/issues/598)
defines acceptance; the [pilot slice](https://github.com/FrankHZ/dnd3.5-spellbook/issues/610)
owns its private scope and review evidence. This command neither imports data nor
publishes class-source relationships.

## Run

From the checkout root:

```powershell
npm run -w data-tools class-sources:scan -- --chm-root <independent-chm-repo> --rules-db <rules-clean.sqlite> --content-db <content.sqlite> --scope <scope.json> --out <new-private-output-directory>
```

From `data-tools`, omit `-w data-tools`. All CLI paths, including relative input
and output paths, resolve from this code checkout's repository root, independently
of the shell's working directory. The existing root `.env` / `DATA_REPO_PATH`
mechanism selects the private data repository. Publication identities use its
`rulebook-publications/publications.jsonl` and the existing metadata validator;
the scanner refuses mismatches with the read-only rules DB.

The output must be a new directory inside an existing private-data subdirectory.
There is no overwrite flag. Keep independent CHM and operator DB paths outside
removable worktrees. The command requires a clean CHM Git checkout, records its
actual revision/status, and checks them again before writing output. It refuses
source symlinks, traversal, remote source URLs and app-state filenames. Rules and
content databases are opened with `readonly` and `fileMustExist`; they are never
copied, migrated or written. Do not pass app-state through this workflow.

Run `npm run -w data-tools class-sources:test` for portable synthetic coverage.
It includes both caller directories, GBK/UTF-8 and entities, malformed-but-normal
HHC LI nesting, homonyms, reprint variants, cross-book links, spell-list negatives,
review validation, dirty-source rejection and byte-for-byte DB preservation.
The same tests are included in the portable data-tools test entry.

## Scope And Scan Contract

The private scope JSON selects publications explicitly, rather than guessing from
an abbreviation or spell-class index. For example (synthetic identities):

```json
{
  "schemaVersion": 1,
  "books": [
    { "publicationId": 1, "prefix": "group/Alpha", "contentsLabel": "[A] Alpha" }
  ],
  "pages": [],
  "probes": [{ "classId": 42, "publicationId": 1 }]
}
```

`prefix` is a slash-separated CHM-root-relative directory. `contentsLabel` is
the exact decoded publication node label in `Contents.hhc`. A binding requires
an existing local file inside that prefix, either on the publication node itself
or on a descendant beneath the same publication heading. The descendant route
requires a bracketed publication code in the heading (for example `[Und]`),
matching publication context and preserved ancestry. This supports book headings
without `Local`, or whose own page is a filler outside the book directory.
Index-only entries, sibling paths, missing files and cross-book links cannot
establish the binding; a generic grouping such as `龙杂志` is insufficient.
Bindings may not overlap. `pages` lists explicit CHM-root-relative HTML/HTM
files inside the selected books to inspect after directory review. Start empty;
add only pages needed to resolve directory gaps. `probes` adds explicit class/book
negative or unknown cases that have no existing DB variant for that pair.

For a bounded review of particular existing variants, add optional `variantIds`,
a nonempty array of unique positive DB variant IDs. Every ID must exist and belong
to a scoped book. Omit the field to retain the default of all variants in those
books. Directory evidence and book inventory remain book-wide, but candidates and
proposal coverage include only selected variants plus probes. Off-target entries
are unreviewed, rather than implicitly absent. Probes cannot duplicate an existing
DB class/book variant, even when that variant is outside the selected IDs.

The scanner reads `Contents.hhc` and `Index.hhk` first. It honors supported HTML
charset declarations (UTF-8, GBK/GB2312/GB18030), defaults legacy files to GBK,
decodes HTML entities, and rejects replacement-character decoding. UL ancestry
is retained without browser repair of the HHC's omitted LI closing tags.
Each scoped evidence row retains its source file and one-based sitemap ordinal,
decoded label, ancestors, target path, target existence, target publication and
directory-context publication. Cross-book references therefore retain both ends.

Only requested pages are read. Their short title/heading/bold labels and the
first 1,000 normalized body characters are retained privately. Heading ordinals
refer to the ordered, deduplicated extracted labels; `:lead` identifies the
bounded introductory excerpt. These locators are bound to the recorded source
revision. Leads are review context and never feed automatic name matching.

The rules DB's `dnd_characterclassvariant` supplies existing variant ID,
class ID, publication ID and page leads. The content DB supplies Chinese aliases.
Exact normalized names, explicit bilingual directory/heading labels and existing
aliases produce candidate matches; qualifiers in DB identities are preserved.
Every matching class ID is retained when names collide. A name hit is never
automatic acceptance. A heuristic evidence `role` is only a review aid: for
example a class may appear beneath a broad directory mentioning variants.

Outputs:

- `scope.json` and `identities.json`: declared selection and read-only identity
  snapshots, including publication metadata and Chinese aliases.
- `evidence.jsonl`: scoped directory rows and explicitly requested page labels/leads.
- `matches.jsonl`: exact candidate class IDs for each evidence locator.
- `candidates.jsonl`: every selected existing DB variant plus declared probes,
  with a stable `publicationId:classId:variantId` key (`probe` for null variant ID).
- `report.json`: source state, input paths, full file count/bytes from metadata,
  actual bytes read, candidate coverage, runtime, process peak RSS and output size.
- `proposals.jsonl`: emitted only when a complete reviewed proposal input is supplied.

The HTML inventory uses filesystem metadata; it does not read all HTML bodies.
The scan processes files sequentially. Memory scales with directory evidence and
one selected HTML DOM, rather than the whole source corpus. Initial pilot budgets
are below 512 MiB peak RSS and 50 MiB output. Measure each new slice before
expanding its book/page selection; no parallel workers or paid APIs are required.

## Review Contract And Meaning

Supply `--proposals <reviewed-json>` to rerun the same source scan and validate
one proposal for every candidate key. The envelope requires `schemaVersion: 1`,
`sourceRevision` equal to the actual CHM Git revision, and a `rows` array. A stale
revision is rejected, so old ordinal references cannot silently bind new source
content. Each row contains exactly:

```json
{
  "key": "1:42:10",
  "disposition": "ambiguous",
  "relation": "variant",
  "evidenceIds": ["Contents.hhc:12"],
  "rationale": "Specific identity distinction still requires review."
}
```

The proposed dispositions mean:

- `accepted`: the reviewer proposes a formally introduced/reprinted class or
  distinct variant identity, with explicit supporting evidence.
- `ambiguous`: an identified source/identity/granularity question remains.
- `absent`: no suitable evidence was found within the declared CHM scope. This
  does not assert that a publication lacks the class.
- `not-applicable`: the specific probe is a spell-list reference, cross-book
  mention, alternative feature rather than that whole class, or another excluded
  relation. It does not reject all possible class/feature content in the book.

Relations are `class-entry`, `variant`, `reprint`, `spell-list-reference`,
`cross-book-reference`, or `unknown`. Keep multiple publication/variant rows even
when the DB shares one class ID. In particular, a generic-class variant and an
NPC class can share a historical ID without being interchangeable sources.

Validation requires known unique keys, complete scope coverage, known evidence
locators relevant to that publication, and nonempty rationales. Accepted proposals
must include an existing book-local class/variant entry, and cannot use a
reference-only relation. These checks validate structure and basic boundaries;
they do not certify semantic identity or a reviewer's reasoning. Review the actual
evidence and any homonyms before proposing acceptance. A cross-book target or a
DB page number alone is insufficient to prove a reprint.

Every emitted proposal has `schemaVersion: 1`, `reviewStatus: "proposed"`, the
CHM `sourceRevision`, candidate identity/page/name/aliases, disposition, relation,
evidence IDs and rationale. No generated row grants content acceptance or write
authority. Main-gate review remains required; consumer storage/API work is a
separate scope. Preserve the scoped scan alongside its proposals so readers can
resolve evidence and distinguish untranslated aliases from missing source pages.

Unknown follow-up should stay specific: compare an identified DB variant's
requirements or replacement abilities, inspect a named missing section, or look
up a targeted official index. Do not broaden a pilot into full PDF collection,
translation, or an unbounded full-corpus review.

Source location and identity granularity are separate questions. A DB row that
aggregates independently selectable alternatives can have a confirmed source
while remaining ambiguous as a class mapping. Record that distinction and the
individual options in private review notes; do not treat the existing `variant`
relation as a decision to publish or count a family as one class. A supplemental
external index likewise does not fill a missing CHM entry by itself. See the
[bounded residual handoff](../reports/class-source-residuals-612.md) for the
evidence and reproduction example.

## Accepted Mapping Import

Use the first command for the class mapping. The independent second command
is only for the #781 Ardent correction. Both default to readonly
and require existing files. Relative DB paths resolve from the checkout root
even from `data-tools` (omit `-w data-tools` there). Use the independent private
Git checkout selected by `DATA_REPO_PATH`. Never supply app-state.

```powershell
npm run -w data-tools class-sources:import -- --rules-db <rules> --content-db <content>
npm run -w data-tools class-sources:import -- --rules-db <rules> --content-db <content> --ardent
```

The first command owns only `ClassSourceImport` and `ClassSourceMapping`.
The second owns only the isolated Ardent relationship described below.
Neither runs migrations. Each reports `state`, `wouldChange` and `changed`.
An exact result returns `after` and writes nothing on repeat.

### Publication identity

The loader checks committed Git text against working files (allowing CRLF),
then validates 97 version keys, class and book IDs, class names, slugs,
prestige flags, editions and page leads against readonly rules. There is no
revision override. The first 84 rows come from three fixed handoffs.

- #619 base at `efe2083c0f5049aabce561517f3f02b9901ba07b`.
- [Five accepted #632 relationships](https://github.com/FrankHZ/dnd3.5-spellbook/issues/632#issuecomment-6217702823)
  at `c9d87c0395db76b9596fba9648566fd79a4eacf3`, using the publisher catalog
  at `3df7edb72b19a57fb9e4a7c897ebf4745bd03465`. Preserve both MH reprints.
- [Four #781 user decisions](https://github.com/FrankHZ/dnd3.5-spellbook/issues/781)
  at `d21381f9074994129c3d0a6f90499bf9a378e32d`. These accept publication
  association only. Historical proposals, CHM evidence, publisher locators
  and the [earlier investigation's limitations](../reports/class-source-gaps-632.md)
  remain explicit. No complete class text or rules QA is implied.

| Class | Book, class and variant key | Evidence alongside the DB variant |
| --- | --- | --- |
| Mystic | `98:37:26` | Designer interview for product and edition context only |
| Hathran | `22:462:669` | Chapter 3 revision and table reference. Errata lead unverified |
| Jester | `109:861:975` | Publisher class and table listings |
| Sha'ir | `109:864:978` | Publisher listings. Nearby gen errata do not name the class |

### Indexed classes across editions

[The #823 decision](https://github.com/FrankHZ/dnd3.5-spellbook/issues/823)
at `02d5dabfe13bc3b766abe0c113d7818cf459a9b7` adds 13 publication identities.
Each must have exactly one rules variant across editions. The check also
binds the book and edition names. Beastmaster has a book-local CHM entry
in Complete Adventurer (3.5). Its available spells come from 3.0 books.
The other 12 use the user-authorized rules variant alone. Missing or partial
CHM listings do not corroborate those entries. No original-book text or
mechanics review is implied.

The supported class IDs must exactly match the distinct IDs in
`idx_spell_class_level`. The index establishes coverage only. The fixed
decisions establish publication identity independently of which books
contain spells. A changed index inventory or an extra variant for a new
class requires review. The result has 86 supported relationships for 82
classes, 11 exclusions and zero uncertainties within this bounded inventory.

| Exact predecessor | Mapping changes |
| --- | --- |
| Empty migrated overlay | Insert 97 rows |
| #619 (`original`) | Promote nine earlier decisions and insert 13 rows |
| #632 (`publisher`) | Promote four #781 decisions and insert 13 rows |
| #781 (`previous`) | Insert 13 rows, preserving all 84 earlier rows and their evidence |

A missing mapping schema checks as empty and requires the maintained
migration before apply. The immediate transaction rechecks the complete
predecessor, matches by variant ID, advances import metadata and verifies
the result and write count. Foreign metadata, mixed or edited rows, partial
schema and downgrades are rejected. A fresh content build needs this import.

`/api/rulebooks/publication-stats` includes the supported 3.0 sources alongside
3.5 books, keeps `inventoryComplete` false and omits private evidence.
The picker still lists only 3.5 books with spells. With restrictions on,
a known non-PHB class needs both spell availability and a supported source
in the effective book set. Existing explicit book IDs can include 3.0.
Clearing all books uses the default core scope. Out-of-scope selections in
old links remain active and removable.

### Isolated Ardent relationship

`--ardent` authenticates the separate correction at the same #781 revision.
It requires exactly one working copy of the pending or archived applied input,
matching the original pending Git text. The preflight binds spell 2378,
its book and edition, class 21, level 4, empty extra, source row 4548 and
the other eight classes. It compares all class entries for this spell and
all Ardent memberships across the three representations. Mixed states fail.

Apply requires file-backed rules and content with DELETE journals and FULL
or stronger synchronous mode. The tool never switches journal modes. It
attaches content to rules and rechecks both in one immediate transaction.
It deletes one row each from `dnd_spellclasslevel`, `idx_spell_class_level`
and `SpellListEntry`, checks the change count and verifies the exact result
before commit. The class, spell, other memberships, domains, text, summaries,
build provenance and FTS remain intact. The class list uses the rules index
even with normalized spell reads. Both databases must be activated together.

### Activation and recovery

1. Follow the [DB handoff workflow](db-content-workflow.md). Require independent
   acceptance, explicit operator authorization for the intended writes and
   a successful isolated rehearsal. Quiesce consumers and preserve a matched
   backup of both DBs and the corresponding manifest and private revision.
2. For #823 run only the mapping check against the matched DBs. After
   acceptance and write authorization, append `--apply` to that command.
   Repeat the check and confirm `after`, 97 rows and no pending changes.
   Verify publication statistics, class availability and source filtering
   before serving traffic. For an independently authorized #781 correction,
   check, apply and recheck `--ardent` separately after mapping.
3. A failed transaction rolls back its own step. For unexpected partial
   state or full rollback, restore the matched backup set offline, verify
   the restored predecessor and repeat the rehearsal. Reverting code alone
   cannot restore rows.
4. Only for #781, after authorized activation, archive the unchanged correction and refresh
   and verify the rules manifest under the normal handoff process. Its SQL
   and JSONL scan does not validate this dedicated JSON decision. Retain the
   separate `--ardent` check. Future full builds must use corrected rules and
   fresh inputs. Never replay old normalized artifacts to repair a mismatch.
   This targeted correction preserves historical generation metadata.
   Deployment requires separate authorization.

Portable verification from the root uses `npm run -w data-tools class-sources:import:test`
and `node --import tsx data-tools/src/class-sources/closeout-tests.ts`.
Both are included in `npm run test:data-tools`. After `npm run ci:prepare`
and `npm run build:server`, run
`npm run -w server test -- --run tests/class-source-closeout.test.ts tests/publication-stats-upgrade.test.ts tests/publication-stats.test.ts tests/classes.test.ts`.
These use disposable synthetic SQLite fixtures. For the source filter,
run `npm run -w web test -- --run app/bootstrap/class-scope.test.ts` and the
[browser suite](../modules/web.md) with `class-source-scope.spec.ts` after
building the web client.
