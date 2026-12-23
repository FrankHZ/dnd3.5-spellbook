# Chinese body review for spell 1024

[Issue #705](https://github.com/FrankHZ/dnd3.5-spellbook/issues/705) follows
[the version investigation](https://github.com/FrankHZ/dnd3.5-spellbook/issues/703).
The effective Chinese body still matches the CHM text and HTML shared with
Spell Compendium entry 3831. That version uses an elemental template. The
Draconomicon entry in book 92 defines a construct, so inserting a missing
action clause would leave the wrong target, components and creature rules.

The private proposal covers only the effective Chinese body in text and HTML.
It keeps the existing name. Review covered the casting action and breath use,
the distinction between the initial breath and later attacks, damage types,
construct traits, saves, abilities and both sample stat blocks.

## Checks and limits

- Read-only comparisons matched the target's English text, HTML and core
  mechanics across the content and rules databases. The canonical and selected
  rows also matched the earlier review. Database file identity, size and
  modification time were unchanged.
- All 31 data rows across five tables matched the English labels and values in
  order. Checks covered dice, signs and absent scores in the examples. The
  attribute-free HTML reproduced the proposed plain text including table cells.
- The proposal preserves the force clause despite its omission from the
  eligibility list. It retains the old red dragon's armor class figures despite
  a discrepancy with the armor table. Neither issue has a verified resolution.
  The English summary still describes a different creature type.

Independent review can assess fidelity to database English. Original print
and errata verification, summary changes and any database write remain outside
scope. The proposal is unapplied and the existing fallback remains in place.
