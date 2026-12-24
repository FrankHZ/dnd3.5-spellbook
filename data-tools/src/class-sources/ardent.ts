import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { closeoutAcceptance, closeoutRevision, readFixedInput } from "./import";

type Entry = {
  id: number; classId: number; level: number; name: string; slug: string; prestige: number;
};
type Correction = {
  operation: string;
  acceptance: string;
  spell: {
    id: number; name: string; slug: string; page: number;
    bookId: number; bookName: string; editionId: number; edition: string;
  };
  target: Entry;
  preserve: Entry[];
};

function inspect(db: Database.Database, { spell, target, preserve }: Correction) {
  assert.deepEqual(db.prepare(`
    SELECT s.id,s.name,s.slug,s.page,b.id AS bookId,b.name AS bookName,
           e.id AS editionId,e.system AS edition
    FROM main.dnd_spell s JOIN main.dnd_rulebook b ON b.id=s.rulebook_id
    JOIN main.dnd_dndedition e ON e.id=b.dnd_edition_id WHERE s.id=2378`).all(),
    [spell], "Rules spell identity differs");
  assert.deepEqual(db.prepare(`
    SELECT id,legacySpellId,canonicalName,slug,sourcePage,sourceRulebookId
    FROM content.SpellContent WHERE legacySpellId=2378 OR id='spell:2378'`).all(),
    [{ id: "spell:2378", legacySpellId: spell.id, canonicalName: spell.name,
      slug: spell.slug, sourcePage: spell.page, sourceRulebookId: spell.bookId }],
    "Content spell identity differs");

  const owners = db.prepare(
    "SELECT name,slug,prestige FROM main.dnd_characterclass WHERE id=?",
  );
  for (const { classId, name, slug, prestige } of [target, ...preserve])
    assert.deepEqual(owners.all(classId), [{ name, slug, prestige }], "Class identity differs");

  // Include the entire spell, every Ardent relationship and reused source IDs.
  const legacy = db.prepare(`
    SELECT id,character_class_id AS classId,spell_id AS spellId,level,extra
    FROM main.dnd_spellclasslevel
    WHERE spell_id=2378 OR character_class_id=21 OR id=4548 ORDER BY id`).all();
  const before = legacy.length === preserve.length + 1;
  const entries = before ? [target, ...preserve] : preserve;
  assert.deepEqual(legacy, entries.map(({ id, classId, level }) =>
    ({ id, classId, spellId: spell.id, level, extra: "" })), "Legacy class set differs");
  const index = db.prepare(`
    SELECT spell_id AS spellId,class_id AS classId,level,rulebook_id AS bookId,
           edition_id AS editionId,extra FROM main.idx_spell_class_level
    WHERE spell_id=2378 OR class_id=21 ORDER BY class_id`).all();
  assert.deepEqual(index, [...entries].sort((a,b) => a.classId - b.classId)
    .map(({ classId, level }) => ({ spellId: spell.id, classId, level,
      bookId: spell.bookId, editionId: spell.editionId, extra: "" })),
    "Class index differs");
  const normalized = db.prepare(`
    SELECT * FROM content.SpellListEntry
    WHERE (listType='class' AND (spellId='spell:2378' OR ownerLegacyId=21))
       OR (sourceTable='dnd_spellclasslevel' AND (spellId='spell:2378' OR sourceRowId=4548))
       OR id='spell:2378:list:class:21:4:6:4548'
    ORDER BY sourceRowId`).all();
  assert.deepEqual(normalized, entries.map((row) => ({
    id: `spell:2378:list:class:${row.classId}:${row.level}:6:${row.id}`,
    spellId: "spell:2378", listType: "class", ownerLegacyId: row.classId,
    ownerName: row.name, ownerSlug: row.slug, ownerPrestige: row.prestige,
    level: row.level, rulebookId: spell.bookId, rawExtra: null, variantLabel: null,
    note: null, sourceRowId: row.id, sourceTable: "dnd_spellclasslevel",
    reviewStatus: "accepted", issueCode: null,
  })), "Normalized class set differs");
  return before ? "before" : "after";
}

/** Only this correction writes both DBs. Refuse non-atomic journal modes. */
export function patchArdent(dataRoot: string, rulesPath: string, contentPath: string, apply = false) {
  const pending = "rules-patches/pending/issue-781/ardent.json";
  const applied = "rules-patches/applied/issue-781/ardent.json";
  const files = [pending, applied].filter((file) => fs.existsSync(path.join(dataRoot, file)));
  assert.equal(files.length, 1, "Require exactly one pending or applied Ardent input");
  const input = readFixedInput<Correction>(dataRoot, pending, closeoutRevision, files[0]);
  assert.equal(input.acceptance, closeoutAcceptance);
  assert.equal(input.operation, "remove-isolated-class-entry");
  assert.deepEqual([input.spell.id, input.spell.bookId, input.spell.editionId,
    input.target.id, input.target.classId, input.target.level], [2378, 6, 1, 4548, 21, 4]);
  assert.equal(input.preserve.length, 8);
  assert(input.preserve.every((row) => row.classId !== 21 && row.id !== 4548));

  const db = new Database(rulesPath, { fileMustExist: true, readonly: !apply });
  try {
    if (!apply) db.pragma("query_only = ON");
    db.prepare("ATTACH DATABASE ? AS content").run(contentPath);
    for (const [schema, forbidden] of [["main", "SpellContent"], ["content", "dnd_spell"]] as const) {
      assert(!db.prepare(`SELECT 1 FROM ${schema}.sqlite_master WHERE type='table'
        AND name COLLATE NOCASE IN (?, 'User', 'FavoriteSpell', 'SpellNote')`).get(forbidden),
        "Unexpected database role");
    }
    const check = () => {
      const state = inspect(db, input);
      if (state === "after") return state;
      for (const schema of ["main", "content"]) {
        assert.equal(db.pragma(`${schema}.journal_mode`, { simple: true }), "delete",
          "Both DBs require DELETE journals for atomic apply");
        assert(Number(db.pragma(`${schema}.synchronous`, { simple: true })) >= 2,
          "Both DBs require FULL synchronous or stronger");
      }
      return state;
    };
    const state = db.transaction(check)();
    if (!apply || state === "after")
      return { state, changed: false, wouldChange: state === "before" };

    db.transaction(() => {
      assert.equal(check(), "before", "Relationship changed before write");
      const changes = () => db.prepare("SELECT total_changes()").pluck().get() as number;
      const start = changes();
      for (const sql of [
        `DELETE FROM main.idx_spell_class_level WHERE spell_id=2378 AND class_id=21
         AND level=4 AND rulebook_id=6 AND edition_id=1 AND extra=''`,
        `DELETE FROM main.dnd_spellclasslevel WHERE id=4548 AND spell_id=2378
         AND character_class_id=21 AND level=4 AND extra=''`,
        `DELETE FROM content.SpellListEntry WHERE id='spell:2378:list:class:21:4:6:4548'
         AND sourceTable='dnd_spellclasslevel' AND sourceRowId=4548`,
      ]) assert.equal(db.prepare(sql).run().changes, 1);
      assert.equal(changes() - start, 3, "Unexpected side effects");
      assert.equal(inspect(db, input), "after");
    }).immediate();
    return { state: "after", changed: true, wouldChange: false };
  } finally {
    db.close();
  }
}
