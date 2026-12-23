# Design Notes

This document is the lightweight design inventory for the current spellbook UI.

It is not a roadmap and does not introduce committed feature scope. Use it to
keep future UI work grounded in the existing product shape before making a
focused implementation plan.

## Positioning

The app is a dense tabletop reference tool, not a marketing site or a broad
rules engine. The design should make repeated lookup, comparison, and local
spell management feel calm and fast.

Design direction:

- Reference-first: prioritize scan speed, stable layout, and readable spell
  text.
- Tabletop-practical: support common in-session workflows such as browse,
  search, favorites, and prepared spell review.
- Bilingual by default: English and Chinese modes should remain equally usable,
  with enough room for longer translated labels.
- Quietly polished: use restrained spacing, typography, and feedback rather
  than decorative fantasy framing.

## Visual Direction

The app should feel like a modern rules reference book: structured,
print-informed, and fast to scan, without faux parchment, ornamental fantasy
chrome, or novelty typography.

Useful cues come from rulebook and rules-index structure rather than skinning:

- clear title hierarchy for spell names, sections, and metadata groups
- compact source labels, page references, abbreviations, and rulebook scope
  indicators
- fine separators, bordered reading surfaces, and stable metadata columns
- rule text that feels readable and citable, with controls kept visually
  secondary
- restrained accent colors that suggest binding, ink, or source labels without
  turning the app into a themed prop

The accepted site identity is a modern rules index. Use a near-neutral paper
background, slightly raised reading/control surfaces, dark ink text, fine
neutral rules, and one restrained binding accent. The binding accent may orient
the brand, selected navigation, section rules, and source context; it should not
wash whole pages, ordinary borders, or every control in one hue.

Keep the styling division explicit:

- content surfaces carry the rules-reference identity through hierarchy,
  source gutters, section lines, and reading rhythm
- controls remain contemporary and predictable through the existing local UI
  wrappers
- Search/Browse may read like an index, Spell Detail like a reference page,
  and Publications like a compact contents/catalog surface without forcing all
  three into one template
- typography should use the existing font stack; establish identity through
  size, weight, alignment, and rules rather than novelty display fonts

External references such as 5etools, Pf2eTools, Foundry sheets, or printed SRD
style guides are useful for information structure and rules-reference
conventions. Do not copy their visual skin wholesale. Translate useful ideas
back into this app's Tailwind tokens, React Router routes, local UI wrappers,
and bilingual requirements.

## Current Screen Inventory

The current user-facing surface is defined by `docs/features.md` and mapped in
`docs/frontend-map.md`.

Primary screens:

- Browse: filtered spell discovery by class, domain, spell level, and rulebook
  scope.
- Search: name lookup with optional Browse-equivalent filters.
- Spell Detail: rule text, mechanics, components, levels, and related spell
  references.
- Publications: publication/rulebook metadata browsing and scope management.
- Spellbooks and Favorites: browser-local spell-id collections.
- Prepared Spells: class/domain-oriented prepared spell review and editing.
- Settings: language, display, and class-related preferences.

Shared shell:

- `web/app/layout/TopBar.tsx` owns brand navigation, global search, mobile nav,
  and language switching.
- `web/app/app.css` owns page-width classes, theme tokens, and shared Tailwind
  theme variables.
- `web/app/components/ui/` contains the local shadcn-style component wrappers.

## Layout System

Keep the existing page classes as the first layout vocabulary:

- `.page-single` for focused settings, index, or simple single-column pages.
- `.page-side` for primary app work surfaces with a left control panel and
  right content area.
- `.page-wide` only when a naturally wide tool, such as prepared spell review,
  needs more horizontal room.

For Browse/Search and Spell Detail, preserve the established side-column
desktop patterns through shared CSS helpers:

```tsx
<div className="app-filter-layout">...</div>
<div className="app-fixed-side-layout">...</div>
```

Use `app-filter-layout` when the left filter component owns its expanded and
collapsed width. Use `app-fixed-side-layout` for 320px metadata/control columns.
Use the main column for results, rule text, or the work surface. On mobile, the
same areas should stack without requiring hidden duplicate flows.

Do not introduce landing-page sections, hero blocks, oversized headings, or
decorative page bands for core app screens.

Keep the root scrollbar gutter stable so opening portal controls does not shift
the page. Selects, dialogs, and sheets that lock body scrolling must not add a
second scrollbar-width margin compensation on top of that reserved gutter.

For simple page titles, use the shared `PageHeader` component so settings,
collections, about/status, and similar utility screens keep the same title,
description, and action alignment. Anchor the left binding rule to the heading
block rather than the outer flex container so wrapped mobile actions stay clean.
Feature-specific reading surfaces such as Spell Detail may keep their own
header when rule text, local actions, or metadata hierarchy need a custom
reading layout.

Responsive presentation must keep one semantic page title. Reorder or restyle
the same heading through CSS layout instead of rendering separate desktop and
mobile `h1` elements.

For empty, loading, validation, and error states on primary pages, use the
shared `StatusCard` component instead of hand-rolling one-off `CardHeader`
blocks. Keep status copy concise and put recovery actions in the card action
area so Browse, Search, Spell Detail, and collection workflows present these
states consistently.

For page-level actions in headers, use normal small buttons (`size="sm"`) so
import/export, destructive collection actions, and navigation controls remain
legible. Reserve extra-small and icon-only buttons for dense table rows,
segmented toolbars, and repeated inline controls where compactness is part of
the workflow. Keep these actions in the shared action rail: it may wrap beside
the title on wider screens and should take the available row on narrow screens
without forcing labels to clip.

For spell metadata badges, keep the vocabulary strictly bounded to two semantic
roles: `SpellMetaBadge` for quiet source labels (`PH`, `PH · p. 286`) and
`SpellComponentBadge` for spell components (`M`, `AF`, `DF`, `XP`, and full
component labels in Spell Detail). Render passive metadata such as active
filter-scope summaries and school/subschool/descriptor lines (`SpellTaxonomyLine`)
as crisp rulebook typography rather than wrapping every field in a bordered chip.

For Browse/Search filter sidebars, use the shared collapsible card wrapper. The
sidebar stays open by default on desktop and can collapse to a narrow rail that
matches the prepared-spellbook sidebar pattern. On mobile, keep the filter
controls as a top-of-page card that defaults collapsed so users can reach
results without scrolling past every filter. Reserve sheet/drawer behavior for
secondary filter panels such as Advanced filters.

For side-column cards such as Browse/Search filters, prepared-spellbook filters,
and Spell Detail overview metadata, use the shared `app-side-card`,
`app-side-card-header`, and `app-side-card-content` CSS helpers so outer padding
and side-card density stay aligned across pages. The side card owns the frame;
grouped fields inside it should use flat control sections and separators rather
than nested bordered cards. A disclosure may keep its own compact boundary when
the boundary communicates collapsed state.

Keep active scope and feedback visually distinct. A scope summary is a quiet,
compact context strip immediately before the affected results. Loading, empty,
validation, and error feedback belongs in `StatusCard`, with enough surface
weight to read as a state rather than another filter control.

For common side-column page skeletons, prefer the shared `app-filter-layout`,
`app-fixed-side-layout`, and `app-prepared-layout` CSS helpers over repeating
breakpoint grid/flex column definitions in feature files.

## Information Density

The app should feel compact but not cramped.

Preferred patterns:

- Put controls close to the data they affect.
- Use short scope summaries before result lists so users understand the active
  filter state.
- Keep paginated spell lists in one bordered surface with internal separators.
- Treat the top and bottom pagination rows as quiet index toolbars, and align
  group headings with spell-row content rather than centering them as
  standalone display headings.
- Use cards for framed tools, repeated collection items, empty states, and
  error states.
- Use unframed text, separators, and compact badges for supporting metadata.
- On utility pages such as Settings and About / Status, let one outer section
  frame own the boundary. Keep subsections and repeated data fields flat, using
  headings and separators instead of bordered mini-panels nested inside it.

Avoid:

- Nested cards for ordinary page layout.
- Large explanatory blocks that repeat what controls already show.
- Visual decoration that competes with rule text.
- Layouts that depend on exact English string length.

### Spell Field Hierarchy

Spell rows should read like a compact rules index. Keep the source abbreviation
available early in the row, but visually quiet; it is orientation metadata, not
the primary action. The spell name is the main scan target, but should avoid
hero-like weight inside dense lists.

Special component markers such as material, focus, divine focus, XP, truename,
or other unusual component flags deserve more visual emphasis than source
labels because they can change preparation, cost, or table handling. Keep these
markers compact and near the spell name.

Use the shared spell component badge treatment for component chips across spell
rows, component filters, and Spell Detail. Dense list/filter surfaces may use
compact component abbreviations, especially in English sidebar filters where
full labels are too wide. Spell Detail should use the same visual chip language
with full component names so the reading surface stays explicit.

Short descriptions should help recognition without becoming the row's visual
center. Use muted text and flexible wrapping so the name, source, component
markers, and description remain readable in English and Chinese.

## Visual Language

The current baseline is Tailwind v4 with shadcn-style primitives and neutral
OKLCH tokens in `web/app/app.css`.

Use that baseline unless a focused design pass intentionally changes it.

Current defaults:

- Background and cards use near-neutral warm paper and raised-surface roles
  with clear contrast so dense rows and controls stay distinct without feeling
  like parchment.
- Radius is modest, based on `--radius: 0.625rem`.
- Fine neutral borders and separators carry most structure; a restrained
  binding accent marks major page, index, active navigation, primary control,
  and reading boundaries so controls and content belong to one palette.
- Primary actions use existing button variants rather than custom one-off
  colors.
- Source badges use a quiet tint of the binding accent, while component badges
  keep a single neutral monochrome treatment; taxonomy and scope summaries use
  plain reference-book typography without extra badge frames.
- Icons should come from `lucide-react` when an icon is helpful.

Prefer modern reference-book polish over decorative theming:

- use typography scale, source badges, dividers, and metadata alignment before
  introducing new colors or textures
- keep backgrounds near-neutral; avoid parchment, aged paper, heavy gradients,
  ornate borders, and large fantasy illustrations in core app screens
- use accent colors sparingly for source, state, or navigation meaning rather
  than as broad page washes
- keep form controls, dialogs, sheets, and action buttons modern and predictable

Future visual exploration may use Stitch, Figma, or external `DESIGN.md`
examples for inspiration, but generated output should not be treated as the
implementation source of truth. Convert useful ideas back into the existing
React Router, Tailwind, and local UI-wrapper patterns.

## Component Rules

Reuse the local UI wrappers before adding new primitives:

- buttons: `web/app/components/ui/button.tsx`
- cards: `web/app/components/ui/card.tsx`
- dialogs and sheets: `dialog.tsx`, `sheet.tsx`
- select, combobox, toggle group, checkbox, input, textarea, tooltip, and
  related wrappers under `web/app/components/ui/`

When a feature needs a repeated pattern, prefer extracting a domain component
near the feature folder first. Promote it to `web/app/components/` only when it
is genuinely shared across feature areas.

For controls:

- Use toggles or segmented controls for view modes.
- Use checkboxes or switches for binary choices.
- Use select or combobox controls for option sets.
- Use icon buttons only when the action is familiar or has an accessible label.
- Keep destructive or replacement actions explicit.

## Bilingual Behavior

Design for English and Chinese content from the beginning.

Rules:

- UI copy changes are i18n work and should follow `docs/i18n.md`.
- Do not assume translated labels are the same width as English labels.
- Prefer flexible wrapping for labels, badges, and summaries.
- Spell names may show localized names with English fallback; leave enough room
  in list rows and detail headers.
- Search validation and empty states should remain clear in both language modes.

Chinese spell text and entity names are content overlays, not ordinary UI copy.
Keep their display behavior aligned with the existing i18n helpers rather than
hardcoding alternate display rules in page components.

## Screen Notes

### Browse

Browse is a filter-first discovery screen. The left panel should stay focused on
view options, class/domain selection, and level selection. The right column
should start with the shared filter scope summary, then validation, empty,
error, or paginated results.

Preserve the result-list card with internal separators so spell rows scan like a
reference index.

### Search

Search should feel like direct lookup with optional narrowing. The top bar
search remains navigation-level UI, while the Search page owns editable scope.

Search and Browse should keep matching scope summary behavior so users can move
between the two without relearning filter state.

### Spell Detail

Spell Detail is a reading surface. The metadata/sidebar column should support
orientation, while the main column should prioritize spell text and related
references.

Keep the desktop header near the rule text and the mobile header above the
stacked content. The header should focus on the spell name, short description,
and local spell actions. Source badge and school/subschool/descriptor taxonomy
line belong in the sidebar overview with the other spell metadata instead of
competing with the title.

Loading placeholders should use the same responsive grid and reading order as
the resolved detail page. Within the metadata card, use separators and flat
definition rows instead of another bordered panel, omit empty optional spatial
mechanics rows (`Target`, `Effect`, `Area`), and prevent class/domain entries
from splitting mid-name across lines. Keep rendered spell prose and embedded
tables readable with explicit spacing and horizontal scroll protection, and
place any `sourceKey` provenance footnote at the bottom of the reading surface
rather than above the opening paragraph. Related spell references should stay
secondary to the current spell description and reuse the compact spell-index
row vocabulary.

### Publications

Publications is a scope-management index. Keep it denser than a marketing or
catalog page: compact controls first, then grouped publication families with
compact rulebook cards. Grouping should reflect API-provided publication
metadata rather than visual parsing of abbreviations or edition names.

Use equal-sized cards across all categories and families at each viewport
width. Keep empty columns when a group or search has fewer books. Give the
title a consistent position and allow room for wrapping. Show the curated
abbreviation (or the source abbreviation), date and selection above it.
Do not render copyrighted book cover thumbnails, raw edition labels, or review
metadata on cards; keep selected cards clearly distinguishable with a quiet
binding tint and border.

Explain site counts and partial class coverage once above the catalog.
Keep counts and source actions in the footer. Only books with confirmed
class sources have a class button. Show the class icon and confirmed count
at every width. Hover, keyboard focus or a tap reveals names and list types
in a floating panel so rows stay aligned. The card and checkbox select the book.
Opening a source or the class list leaves selection unchanged.

Sorting controls may reorder cards within a publication family by date or display
abbreviation, but should not change the category/family hierarchy. Treat missing
dates as unknown and place them after dated rows rather than presenting fallback
display order as chronology.

### Spellbooks And Favorites

Collection screens should make local persistence understandable without heavy
explanation. Import, export, merge, replace, and clear actions should stay
explicit because they affect browser-local data.

Use repeated directory cards for distinct local collections, but keep the
spell list inside a collection in the same bordered index surface used by
Browse and Search where practical.

### Prepared Spells

Prepared Spells is the densest workflow. It should favor efficient review over
visual spaciousness.

Preserve:

- class/domain side selection
- responsive per-level cards
- sticky action surface for common mode and copy actions
- clear loading and batch-error states

Treat spreadsheet-friendly copy/export behavior as a core design constraint.
The sticky toolbar and per-level sections should share the same restrained work
surface vocabulary. Ready, used, and reserved slot rows should stay within the
warm paper/crimson/amber reference-book palette rather than using clashing
neon greens or saturated red blocks; hide empty level cards by default when
slots exist while offering a one-click toggle to show all 0–9 levels. Import is
a neutral data action; use outlined destructive emphasis for header clear and
replacement actions.

### Settings

Settings should remain utilitarian. Language, display, and class choices affect
many other screens, so settings surfaces should emphasize current state, clear
selection, and predictable persistence. Publication/rulebook browsing and scope
management belong on Publications; Settings should not retain rulebook tabs,
entries, selectors, or display controls.

Use one framed section per major settings area, with flat field groups and
subsection dividers inside it. Do not turn related switches or radio groups into
additional cards merely to create hierarchy.

## Do / Avoid

Do:

- Ground design changes in `docs/features.md` and current page entry points.
- Keep app screens dense, stable, and readable.
- Prefer shared scope summaries and consistent result-list treatment.
- Verify mobile stacking whenever changing a two-column page.
- Use existing UI wrappers and Tailwind tokens.
- Update this document when a durable UI principle changes.

Avoid:

- Treating unaccepted design ideas as feature scope without an owning GitHub issue.
- Copying a generic external design system into the repo.
- Introducing decorative fantasy chrome around core workflows.
- Replacing dense tool screens with landing-page layouts.
- Adding one-off color palettes or component variants without a repeated need.
- Putting long design guidance inside old MVP history documents.

## Open Questions

These are investigation prompts, not planned work:

- Should the app eventually have a root `DESIGN.md` for stronger agent-facing
  design guidance, or is `docs/design.md` enough?
- Should visual exploration produce a small screenshot gallery or stay
  text-only until a concrete UI refresh begins?
- Does the neutral shadcn-style palette need a subtle tabletop identity, or is
  the current reference-tool neutrality the right long-term direction?
- Should browser smoke tests eventually include visual checks for the shared
  Browse/Search/Spell Detail shell?
