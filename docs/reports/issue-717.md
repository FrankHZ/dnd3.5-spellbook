# Reference check for Miniatures Handbook spell 2002

[Issue #717](https://github.com/FrankHZ/dnd3.5-spellbook/issues/717) isolates
one discrepancy from [#713](https://github.com/FrankHZ/dnd3.5-spellbook/issues/713).
The English body of entry 2002 in book 75 identifies **2835** by name.
Entries 2834 and 2835 share page 250 of book 6. The distinguishing modifier
in both English formats resolves the reference even though 2835 itself
refers to 2834.

## Scope of the correction

The selected Chinese row falls back to CHM. Its final paragraph points to
2834. The source key, text and HTML match the CHM row for Spell Compendium
entry 4307, whose English body explicitly links to 2834. That entry has its
own effective Chinese row and supplies no authority for the mechanics of 2002.

The private proposal covers only the final reference clause. It uses the
selected Chinese name for 2835, retains the page citation and preserves the
exception for the preceding spell details. The English summary covers only
part of the referenced effects. It cannot establish the full inheritance
rules. The proposal leaves the spell name, preceding paragraphs and summary
untouched.

## Unresolved fields

| Field | Limit of the evidence for 2002 |
| --- | --- |
| Range | The stored value describes a recipient. The range facet flags it for review. |
| Target | The target identifies the caster and also carries a review flag. Neither the reference nor the extra scene in the fallback resolves the conflict. |
| Saving throw | The raw field is null. A derived classification cannot establish whether a save applies. |
| Spell resistance | The raw field is null. No explicit ruling follows from the omission. |

Both databases reproduce the conflict. The proposal leaves the fields
in place without borrowing values from another entry. **Do not replace the entire body with
this fragment.** The existing fallback remains in place.

## Verification

Read-only checks matched book and spell identities, English text and HTML,
and eight casting fields across both databases, accounting for empty strings
normalized to null. The target's school, components and class level also
matched. The previous fallback decision agreed with the selected name and
plain text.

All seven existing Chinese paragraphs matched their parsed HTML. The old
clause occurred once in each format. The proposed HTML reproduced the
plain text exactly and used only attribute-free paragraph and italic tags.
Database file identities, sizes and modification times were unchanged.

This was a database-English review. It did not verify print editions or
errata, activate a candidate or change any database, source or runtime logic.
