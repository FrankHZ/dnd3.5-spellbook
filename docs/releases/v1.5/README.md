# v1.5 Release Notes (Draft)

Changes since v1.4.0 through [#739](https://github.com/FrankHZ/dnd3.5-spellbook/pull/739).
This draft does not announce a release or deployment.

## Reading And Reporting

- Report a content error privately from the spell detail page without signing
  in. The form includes the spell ID, language and sources of the displayed
  fields so reviewers can trace a problem even when a translation falls back
  to English.
- Page titles follow the current view. Chinese spell prose respects the
  reading font, including preformatted passages. Full spell cards group the
  source with the other details to leave more room for the text.

## Chinese Text And Summaries

- [Terminology review](https://github.com/FrankHZ/dnd3.5-spellbook/issues/596)
  corrected 62 passages across 50 targets, clarifying action types and saving
  throw conditions. The bonus and duration checks were samples. Unresolved
  wording and missing translations remain outside the accepted corrections.
- [Cross-book review](../../operations/cross-book-corrections.md) corrected
  32 Chinese bodies and 26 summaries (14 English and 12 Chinese) across 36
  spells. Each correction follows the target entry's database English and
  mechanics. A summary correction alone leaves the body unchanged.

These targeted reviews leave the [Spell Compendium source and errata
baseline](../v1.4/ACCEPTANCE.md) intact. They do not establish original-book
verification or corpus-wide QA.

## Choosing Books And Classes

Publication cards count distinct site entries, including spells, maneuvers
and infusions. Printed book totals can differ. Inspect the confirmed classes
for a book independently of selecting it. A class source identifies where
the class appears. Which classes can use a particular spell is a separate
question.

**Limit classes by source** is off by default. When enabled, any one confirmed
source among the selected books is enough. Player's Handbook classes, classes
with unknown sources and existing selections stay available. The
[reviewed mappings](https://github.com/FrankHZ/dnd3.5-spellbook/issues/677)
cover 65 classes across 28 books. Sources for Mystic, Hathran, Jester and
Sha'ir remain unknown.

## Collections And Preparation

Switch between compact and detailed cards in a collection. In a prepared
book, each copy of a spell has its own state. The table distinguishes used
and reserved entries, with actions visible on touch screens. **Reset used**
restores spent copies and leaves reservations in place. This is a basic
browser-local tracker. Players still manage their own slot limits and rules.
See the [feature map](../../features.md) for entry points and limits.

## Maintenance And Rights

Dependency updates cover routing, build tools and HTML processing. The
deployment scripts also update request handling for private reports.
The bilingual About notice explains the project's unofficial status.
The [MIT license](../../../LICENSE) covers repository code. It grants no
redistribution rights to third-party rules text, translations or databases.
See the [content rights review](../../reports/content-rights-audit.md).

## Spellbook Reliability (Candidate Only)

Include these changes in the release notes only after they merge.

- Sequential edits across tabs use the latest saved book. Simultaneous writes
  are not atomic and can still overwrite one another.
- Prepared spells outside levels 0–9 appear separately at their actual level.
  Edit the level to move a copy back into range without losing its used state.
- Before replacing a book from JSON, review valid and skipped counts and
  export the current book as a backup. Replacement stops if no entries are
  valid or the book has changed since the preview.
