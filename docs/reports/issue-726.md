# Complete Divine cross-book review

[Issue #726](https://github.com/FrankHZ/dnd3.5-spellbook/issues/726) covers
ten entries from [the cross-book screen](https://github.com/FrankHZ/dnd3.5-spellbook/issues/706).
Four have complete Chinese body proposals. Six have **fragments only**.
The fragments cannot replace a whole entry or certify the surrounding text.

| CD ID | SC comparison | Body proposal and limits | Summary proposals |
| --- | --- | --- | --- |
| 634 | 4325 | Fragments distinguish personal range from the mist radius and restore separate level comparisons for negation and a save bonus. Equal levels and the lower-level dragon case remain unspecified. | Neither |
| 639 | 4249 | Full. Correct the area, wind and concealment. Movement inside remains possible. Size determines passage at the boundary without a save. Spellcasting restrictions differ from damage absorption. | English and Chinese |
| 652 | 4628 | Full. Limit trampling to eligible enemies and omit the other version’s save formula. Check the charge, carrying limits, cumulative abilities and mounted spell references. Retain the selected name. | Neither |
| 653 | 4630 | Full. Restore the command and range conditions and the complete creature statistics. Preserve separate attack and full attack values. Include the fear trigger, immunity scope and exceptions to incorporeal defenses. | Neither |
| 717 | 4145 | Full. Correct terrain costs, the source of the save difficulty and the fraction of affected spaces. Check all seven terrains, weather rolls and traveler exemptions. The caster designates local guardians and gains their friendship, without a grant of command. The exact elevation boundary remains open. | English and Chinese |
| 722 | 3910 | A fragment restores the melee touch requirement, recurring temporary damage and the effect of each successful save. No caster action is required by the damage clause. One removal reference lacks an exact database match. | Neither |
| 740 | 4267 | Fragments correct the class level, construct eligibility, damage dice and cap. The save gives partial relief of unspecified extent. The size table remains unverified. | English |
| 746 | 4335 | Fragments correct the ray, duration, save and cumulative Strength penalty. Distinguish the two effects when countering and restore the helplessness threshold. Leave arithmetic grouping open. | Chinese |
| 750 | 4227 | Fragments correct targeting, duration and what can carry passengers. Straight movement and landing agree. The size table and extra travel conditions remain unverified even with an identical English body in another book. | Neither |
| 759 | 4764 | Fragments correct all three class levels, range, held weapon, casting prerequisite and list scope. The progression and double-weapon restriction agree. Individual assignments remain unverified. | Neither |

## How the decisions were checked

Both databases agreed on book 56, IDs, names, absent page numbers, English
text and HTML, casting fields, component flags, taxonomy and spell lists.
For 653, the English HTML uses dashes where the text uses paired hyphens
for two absent statistics. For 634 and 759, empty save and resistance fields
cannot establish a rule. The existing rows remain fallback.

All ten historical matches expanded a single Spell Compendium label by
English name. Each pair shared a CHM source key, Chinese text and HTML.
That explains reuse. The rule differences above depend on comparison with
the target entry. For example, both English versions of 717 support the
same save reference despite the shared Chinese error. Only 652 selected an
effective row, with an independent name and the same CHM body. The other
nine selected CHM directly.

The twenty selected summaries were checked separately. English uses accepted
imarvin rows. Chinese uses accepted CHM rows, including eight reused summaries
and two list entries. Six proposed changes address incorrect effects or values.
The other fourteen stay unchanged.

Read-only replay matched the complete prior rows. All 72 paragraphs in the
four full proposals and all 22 replacement fragments matched their parsed
HTML. New markup uses only attribute-free paragraphs and bold labels.
Each fragment matched once in both formats. In-memory replay preserved the
tables and reversed exactly. The surviving text in 750 and 759 can conflict
with proposed fragments and must stay outside any complete replacement.

This review used database English and mechanics. Printed editions and errata
were outside scope. No names, sources, acceptance records, databases or
runtime behavior changed. All proposals remain private and inactive.
