import type Database from "better-sqlite3";
import { normalizeRulesContent, type LegacyListEntryRow } from "../rules-content/normalize";

// Exercise the same projection as a future normalized rebuild from corrected rules.
export function projectClassEntries(rules: Database.Database) {
  const listEntries = rules.prepare(`
    SELECT l.id,l.spell_id AS spellId,'class' AS listType,c.id AS ownerId,
      c.name AS ownerName,c.slug AS ownerSlug,c.prestige AS ownerPrestige,l.level,
      i.rulebook_id AS rulebookId,l.extra,'dnd_spellclasslevel' AS sourceTable
    FROM dnd_spellclasslevel l JOIN dnd_characterclass c ON c.id=l.character_class_id
    LEFT JOIN idx_spell_class_level i ON i.spell_id=l.spell_id AND i.class_id=c.id
      AND i.level=l.level AND i.extra=l.extra WHERE l.spell_id=2378 ORDER BY l.id
  `).all() as LegacyListEntryRow[];
  return normalizeRulesContent({
    rulebooks: [], descriptors: [], listEntries,
    spells: [{ id: 2378, added: "2020-01-01", rulebookId: 6, name: "Fixture Pulse",
      slug: "fixture-pulse", schoolId: 1, schoolName: "Evocation", schoolSlug: "evocation",
      verbalComponent: false, somaticComponent: false, materialComponent: false,
      arcaneFocusComponent: false, divineFocusComponent: false, xpComponent: false,
      metaBreathComponent: false, trueNameComponent: false, corruptComponent: false,
      description: "Protected body", verified: false }],
  }).listEntries;
}

export function seedArdent(rules: Database.Database, content: Database.Database) {
  rules.exec(`
    UPDATE dnd_rulebook SET name='Fixture Book' WHERE id=6;
    INSERT INTO dnd_spell(id,added,rulebook_id,page,name,school_id,description,slug,description_html)
      VALUES(2378,'2020-01-01',6,1,'Fixture Pulse',1,'Protected body','fixture-pulse','');
    INSERT INTO dnd_characterclass(id,name,slug,prestige,short_description,short_description_html)
      VALUES(21,'Ardent','ardent',0,'','');
    INSERT INTO dnd_spellclasslevel VALUES(4548,21,2378,4,'');
  `);
  for (let i = 0; i < 8; i++) {
    rules.prepare("INSERT INTO dnd_characterclass VALUES(?,?,?,0,'','')").run(
      2000 + i, `Owner ${i}`, `owner-${i}`,
    );
    rules.prepare("INSERT INTO dnd_spellclasslevel VALUES(?,?,2378,4,'')").run(5000 + i, 2000 + i);
  }
  rules.exec(`INSERT INTO idx_spell_class_level
    SELECT spell_id,character_class_id,level,6,1,extra FROM dnd_spellclasslevel WHERE spell_id=2378`);
  content.exec(`INSERT INTO SpellContent(id,legacySpellId,canonicalName,slug,sourceRulebookId,
    sourcePage,descriptionText,descriptionHash,addedAt)
    VALUES('spell:2378',2378,'Fixture Pulse','fixture-pulse',6,1,'Protected body','synthetic','2020-01-01')`);
  for (const row of projectClassEntries(rules)) {
    const fields = Object.keys(row);
    content.prepare(`INSERT INTO SpellListEntry (${fields.join(",")})
      VALUES (${fields.map((key) => "@" + key).join(",")})`).run(row);
  }
}
