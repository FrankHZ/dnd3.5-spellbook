# Complete Divine 656 clause review

[#716](https://github.com/FrankHZ/dnd3.5-spellbook/issues/716) follows the
[cross-book review](https://github.com/FrankHZ/dnd3.5-spellbook/issues/713).
The evidence supports seven proposed edits within four paragraphs. **Do not
replace the whole entry.** The number of hits for each size remains unverified.

## Evidence and limits

Both databases identify spell 656 with book 56. The English text, HTML, eight
mechanic fields, component flags, school, subschool and class level agree.
The selected Chinese row falls back to CHM. Its source key, text and HTML
match the historical CHM row for 4667. That match explains the shared wording
but cannot establish which rules apply to 656.

The size introduction leads directly into the saving throw in both databases,
including the raw record. The HTML contains no intervening table or image.
The book-specific review has no separate body candidate. The two compilations
that list counts combine versions of the spell and contradict the target on
stacking and removal. Neither establishes the missing counts or a rounding rule.

| Paragraph | Scope of the private proposal |
| --- | --- |
| 8 | Clarify the save label and keep its reference to the body. |
| 11 | Clarify that size determines the number of hits. Preserve the existing count list solely as fallback. |
| 12 | Apply the save to the number of hits. Keep the exception for the smallest sizes within the successful-save context. The wording does not settle their treatment on failure. |
| 13 | Distinguish piercing damage from embedding in living targets. Count penalties per embedded quill and assess safe removal and extra damage per quill. |

## Verification

Each original fragment occurred exactly once in its paragraph in both formats.
After each in-memory edit, all 14 parsed HTML paragraphs matched the plain text.
The attribute-free paragraph and bold tags, the count list and the ten other
paragraphs stayed intact. Reversing the edits restored both fields exactly.

This review used database English and mechanics without checking printed
editions or errata. Both databases were opened read-only. The review made no
changes to names, summaries, source records or runtime content and authorized
no import or activation.
