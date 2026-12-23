# Public redistribution of spell content

**Recommendation for [#735](https://github.com/FrankHZ/dnd3.5-spellbook/issues/735) · 2026-12-23**

Keep the software and independently authored interface available. **Restrict
public access to unverified English and Chinese prose, including summaries,
through both the site and API.** The evidence supports neither a blanket grant
for the collection nor a finding that every field is protected. A useful
narrower service could combine independently recorded mechanical facts with
specifically cleared text. A rights review must precede that selection.

This is a risk assessment at code revision `906f9ad`. It makes no operational
change or legal determination. It uses maintained code, public acceptance
records, existing non-database manifests, notices and summary classifications.
No database, running service or production state was inspected. No extraction,
import or QA queue was run. “Adopted” below means documented use in a baseline
or accepted handoff. Current served versions, coverage, permissions held
elsewhere and per-field rights remain unknown.

## Source decisions

**P0** means restrict pending evidence, including any existing public copies
under operator control. **P1** means review separately before retaining or
introducing the narrower use. A candidate alone establishes no public exposure.

| Source and evidence | Use and limits | Risk and proposed treatment |
| --- | --- | --- |
| D&D Tools and subsequent curation | [Rules origin](../operations/data-setup.md#rules-db-origin) attributes the processed baseline to legacy data. The [upstream README](https://github.com/dndtools/dndtools) expressly describes a code-only repository. Its [2014 MIT grant](https://github.com/dndtools/dndtools/blob/master/LICENSE.md) covers software and associated documentation. The dataset release and grant could not be authenticated. Later mirrors and rebuilds are separate [credit references](../credits/english-sources.md). | **P0** for English descriptions, HTML and copied rule wording. Establish the actual dataset supplier, underlying publishers and grants. The [legacy 1.0.0 release](https://github.com/dndtools/dndtools/releases/tag/1.0.0) reports a cease-and-desist. That is an upstream account, with no finding here about legal scope, other sites or this project. |
| Spells Full v6.00 and v6.01 | The 2013 compilation notices attribute rights to the respective companies. No onward grant was established. Parsed appearances include deferred and rejected candidates. [Applied patches](../operations/rules-db-notes.md) also document inserts and corrections to components and paired English text/HTML. The compilation therefore affects more than source discovery. | **P0** for imported prose. Trace each work and edition, including third-party books, plus any original selection or editing. **P1** for independently verified facts. Crediting the compiler or matching a title in a public copy cannot establish either grant. |
| English mechanics, names and metadata | [Normalization](../../data-tools/src/rules-content/normalize.ts) carries raw casting and targeting phrases alongside structured relationships and flags. Levels, numeric values and component flags can often be stated independently. Raw fields may include expressive qualifications. | **P1** for independently collected facts, ordinary labels and newly written explanations after checking terms, marks and compilation rights. **P0** for uncleared prose even in a mechanics field. Check distinctive names, setting references and artwork separately. A publication record or image URL conveys no reproduction permission. |
| Chinese CHM and entity dictionaries | A collection notice marked v1.16 (2014) reserves translation rights to individual translators, limits use to personal purposes and discourages printing and commercial use. It gives no affirmative public web/API grant. Its relationship to every cleaned or separately mapped field is unverified. The [CHM importer](../../server/scripts/import-zh-chm.ts) stores matched names and HTML/plain bodies. [Entity translations](../operations/import-workflow.md#chm-and-entity-translations) have a separate input. | **P0** for reused translations, including retained fragments and list text. Check publisher, translator and compilation rights separately. The named restrictions cannot be read as permission everywhere else. **P1** for independently chosen factual labels after separate review. |
| Dice TXT and accepted Chinese fields | The raw collection is a candidate with no verified release-wide redistribution grant. [Non-SC acceptance](../releases/v1.4/ACCEPTANCE.md) covers selected names and bodies reviewed against matched English and mechanics. [Field assembly](../../data-tools/src/dice-intake/closeout-overlay.ts) can retain CHM or English, even inside an effective entry. Independent translations and reviewed candidates have different origins. | **P0** for unverified text. Establish the actual contributors and underlying edition for each retained portion. A new translation can remove dependence on an earlier translator while still requiring authority over the original. Never infer adoption of the entire TXT collection. |
| Spell Compendium (SC), errata and later edits | [SC review](../operations/sc-final-source-binding.md) uses original sources and errata, including retained CHM material and English corrections. Later [action](../operations/action-corrections.md) and [saving](../operations/save-corrections.md) reviews can cover only clauses. [Cross-book corrections](../operations/cross-book-corrections.md) distinguish complete bodies from selected summaries reviewed against database English. | **P0** for surviving source expression and translations. Check the untouched remainder and inherited rights as well as each editor's contribution. Accuracy checks, HTML sanitation and permission to apply a patch establish no publication right. Later handoffs do not prove live activation. |
| IMarvinTPA and English summaries | The June 2026 source-index inventory and [normalizer](../../data-tools/src/short-desc/normalize.ts) support direct short-description reuse. The [source index](https://www.imarvintpa.com/dndlive/Index_Sources.php) distinguishes open and closed material with differing permission status. Its [OGL and notices](https://www.imarvintpa.com/dndlive/License.php) include the database and multiple works. The [parser](../../data-tools/src/short-desc/en-summaries.ts) extracts text without establishing those rights for each row. | **P0** for copied or adapted lines pending a matching designation and notice chain or separate grant. Permission to the upstream site need not extend to downstream users. A database copyright notice alone cannot make closed material open. |
| Chinese summaries and both languages' derivatives | [List extraction and review](../operations/import-workflow.md#short-descriptions) use CHM class, domain and maneuver material. Both languages also have reuse, corrections and SC list-derived work, including translations. Grouping the canonical accepted summary inventory by language, variant and source kind yielded **seven distinct source kinds per language** under just one variant each. This counts classifications, not live entries or permissions. | **P0** for uncertain lines. Trace donor, original list or body, translation and subsequent edits through each reuse. A corrected number, punctuation change or same-name match does not clear the donor. **P1** for genuinely independent factual summaries. |

The [project MIT license](../../LICENSE) applies to repository code under the
[public repository boundary](../operations/public-repo-notes.md#license-status).
Keep its copyright and permission notice with software copies or substantial
portions. The [About credits](../../web/app/features/about/credits.ts) help
identify sources. They cannot supply missing permission or replace required
license notices. The reviewed spell response mapping carries some provenance
but shows no OGC designation or license delivery. Verify any separate notice
mechanism before relying on it.

## Which permissions could work?

### Facts, expression and translation

The US Copyright Office distinguishes [game methods from expressive rules
text](https://www.copyright.gov/register/tx-games.html) and [facts and short
phrases from protected expression and possible marks](https://www.copyright.gov/help/faq/faq-protect.html).
A bare number is a poor proxy for the status of a whole casting condition.
A concise independent fact and a copied descriptive sentence deserve different
review even if both fit in one summary field.

Under US law, [translations and condensations](https://www.law.cornell.edu/uscode/text/17/101)
can implicate [exclusive rights](https://www.law.cornell.edu/uscode/text/17/106).
[Protection of additions and compilations](https://www.law.cornell.edu/uscode/text/17/103)
does not transfer ownership of underlying material. Assess [fair use](https://www.law.cornell.edu/uscode/text/17/107)
case by case. Search can serve a distinct purpose while complete, substitutive
detail responses raise different amount and market questions.

If mainland Chinese law applies, review the [Copyright Law, arts. 10, 13, 15
and 24](https://ipc.court.gov.cn/zh-cn/news/view-6244.html) for online
dissemination, translation, selection and arrangement, and limited exceptions.
Personal study does not establish an exception for serving a public library.
Counsel should determine applicable territories, contracts, database rights,
marks, exceptions and whether the actual contributions require further consent.

### Wizards policies and the 3.5 boundary

- The [Creator FAQ](https://www.dndbeyond.com/creator-faq) points creators
  of tabletop material to the SRD. A website may qualify under the
  [Fan Content Policy and FAQ](https://company.wizards.com/en/legal/fancontentpolicy)
  (dated 2017), which excludes verbatim reposts of rules even when free.
  It also restricts mechanics outside its OGL exception, logos and trademarks
  absent written permission. That policy condition is distinct from copyright
  protection for a method. Check free access without registration or payment,
  the prescribed unofficial and ownership notice, preservation of existing
  notices, third-party rights and prompt removal on request. Do not represent
  this corpus as permitted merely by adding a disclaimer.
- Wizards [left OGL 1.0a in place and released SRD 5.1 under CC](https://www.dndbeyond.com/posts/1439-ogl-1-0a-creative-commons).
  Its [current SRD page](https://www.dndbeyond.com/srd) identifies CC BY 4.0
  for 5.1 and 5.2 material. Neither establishes a CC grant for this 3.5 corpus.
  The [reproduced 3.5 legal notice](https://d20.odk.com/SRD/legal.html) and
  [Hypertext SRD license](https://www.d20srd.org/ogl.htm) document the older
  OGL route. These are secondary copies with different compilation notices.
  Obtain the exact distribution and designation before relying on either.
  Prefer rebuilding an allowlist from verified 3.5 OGC and fresh, authorized
  translations over classifying a mixed import by title. This costs new
  review and reduces coverage but avoids inheriting unknown editorial layers.
  The [suspended PHB/SRD workflow](../operations/import-workflow.md#suspended-phb-work)
  is comparison evidence only. An overlapping spell name, book membership
  or matching mechanic cannot clear the full book, expansion text or translation.
- For **P1** reintroduction under OGL 1.0a, verify the precise Open Game Content
  (OGC), exclude Product Identity and avoid unlicensed compatibility claims.
  Check authority to contribute translations and edits. Identify OGC clearly,
  affix the required notice, include the full license with each distributed
  copy and reproduce applicable upstream Section 15 notices exactly, adding
  required original contribution details. Do not impose additional OGC terms
  or market with contributor names without written permission (sections 1–11).
  Verify how each API response and export carries these obligations. A footer
  link alone is unverified. If compliance cannot be shown, withhold the field.

## Apply the same decision across surfaces

1. **Restrict at selection and response time.** The [read switch](../../server/src/services/spells/spells.repo.read.ts)
   defaults to normalized content and can select legacy rules. Both feed
   [spell responses](../../server/src/services/spells/spells.mapper.ts).
   [Detail](../../server/src/routes/spells.routes.ts) at `GET /api/spells/:id`
   includes base English text and HTML even with a Chinese overlay.
   [Chinese selection](../../server/src/services/spells/spells.repo.content.ts)
   prefers an existing `effective` row, falling back to `chm` on absence.
   Explicit `variant=chm` can read the predecessor directly. The
   [web reader](../../web/app/i18n/display/spell-description.ts) can also
   display English when Chinese is missing. Check both representations and
   all fallback fields. Suppress the entire mixed field if inseparable.
2. **Cover lists and lookups.** Under `/api/spells`, `GET /search`,
   `GET /by-level`, `POST /batch` and `POST /resolve` can return names,
   casting strings, relationships and summaries. [Name resolution](../../server/src/services/spells/spells.service.resolve.ts)
   can fall back from Chinese to English and return multiple spell candidates.
   English summaries select `imarvin`. Default/effective Chinese selects
   `chm`. Other explicit Chinese variants select their own summaries.
   The [summary display](../../web/app/i18n/display/spell-short-description.ts)
   omits missing or wrong-language text. Hiding a card leaves API fields
   accessible. Review returned source keys, entity endpoints, copies,
   [offline HTML](../../data-tools/src/offline-html/export.ts) and caches too.
3. **Filter before indexing.** [Search documents](../../data-tools/src/db/content-search-documents.ts)
   include aliases, raw and normalized mechanics, bodies and selected summaries.
   [Full-text matching](../../server/src/services/spells/spells.repo.normalized-content.ts)
   can match English alongside selected Chinese, including CHM fallback.
   [Search results](../../server/src/services/spells/spells.service.ts) expose
   matches and totals even without body snippets. Rules mode lacks full-text
   search but retains name lookup. Rebuild from permitted fields only and
   invalidate stale results and exports in a separately authorized change.
4. **Require evidence to restore access.** The operator should map each field
   to edition, contributor, donor and grant, including translation, adaptation,
   indexing, public display, downloads, territories and funding conditions.
   Keep evidence private. Have counsel review disputed uses, notice delivery
   and any removal obligations. With synthetic restricted tokens, test both
   languages, explicit and missing variants, both read modes, all five routes,
   search hits and totals, cached views and exports. Require no restricted text
   or matches, and verify an allowed control still works with its notices.

If development support is considered later, keep it voluntary and GitHub-only,
with no on-site solicitation, gated access, paid data, rewards or implied
Wizards endorsement. The Fan Content Policy permits conditional donations
and limits sponsorship arrangements, including sponsor suitability and
separation from Wizards. Recheck each source's noncommercial limits and any
sponsor terms independently. Moving funding off-site cannot cure missing rights.
