import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { repoRoot } from "../shared/env";
import { contentStepColumns } from "../rules-content/content-step-schema";
import { createClassSourceFixture, seedPreviousClassSources } from "./import-test-fixture";
import { closeoutRevision, importClassSources, loadClassSourceCloseout } from "./import";
import { patchArdent } from "./ardent";
import { projectClassEntries, seedArdent } from "./ardent-test-fixture";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "class-closeout-"));
const fixture = createClassSourceFixture(root);
const rules = new Database(fixture.rulesPath, { readonly: true });
const legacy = path.join(root, "legacy.sqlite");
const normalized = path.join(root, "content.sqlite");
const db = new Database(normalized);
const r = new Database(legacy);
const load = () => fixture.withGit(() => loadClassSourceCloseout(root, rules));
const patch = (apply = false) => fixture.withGit(() => patchArdent(root, legacy, normalized, apply));
const snapshot = () => [fs.readFileSync(legacy), fs.readFileSync(normalized)];

try {
  const handoff = load();
  const ids = [26, 669, 975, 978];
  assert.equal(handoff.revision, closeoutRevision);
  for (const row of handoff.rows) {
    const old = handoff.previous.rows.find((item) => item.variantId === row.variantId)!;
    if (!ids.includes(row.variantId)) {
      assert.deepEqual(row, old);
      continue;
    }
    assert.equal(old.disposition, "source-uncertain");
    assert.equal(row.relation, "class-entry");
    const evidence = JSON.parse(row.evidenceJson);
    assert.deepEqual(evidence.previous, JSON.parse(old.evidenceJson));
    assert.equal(evidence.investigation.proposedStatus, "unknown");
    assert.equal(evidence.authority, "user-accepted-publication-identity");
    assert.equal(evidence.sources.length, 1);
  }
  assert.equal(handoff.rows.filter((row) => row.disposition === "excluded").length, 11);
  assert.equal(handoff.rows.filter((row) => row.disposition === "supported").length, 73);
  assert(!handoff.rows.some((row) => row.disposition === "source-uncertain"));

  const decisions = "class-sources/issue-781/decisions.json";
  const file = path.join(root, decisions);
  const key = closeoutRevision + ":" + decisions;
  const original = fixture.committed.get(key)!;
  for (const field of ["key", "page", "name", "sourceIds"]) {
    const drift = JSON.parse(original.toString());
    drift.rows[0][field] = field === "sourceIds" ? ["absent"] : "changed";
    const changed = Buffer.from(JSON.stringify(drift));
    fs.writeFileSync(file, changed);
    assert.throws(load, /Changed accepted input/);
    fixture.committed.set(key, changed);
    assert.throws(load);
    fs.writeFileSync(file, original);
    fixture.committed.set(key, original);
  }

  db.exec(fs.readFileSync(path.join(repoRoot(),
    "server/db/content/migrations/20261008200000_add_class_source_mapping/migration.sql"), "utf8"));
  const rows = () => db.prepare("SELECT * FROM ClassSourceMapping ORDER BY variantId").all();
  seedPreviousClassSources(db, handoff);
  assert.equal(importClassSources(db, handoff).predecessor, "previous");
  const previous = rows();
  db.exec(`CREATE TRIGGER reject BEFORE UPDATE ON ClassSourceImport BEGIN SELECT RAISE(ABORT,'stop'); END`);
  assert.throws(() => importClassSources(db, handoff, true), /stop/);
  assert.deepEqual(rows(), previous);
  db.exec(`DROP TRIGGER reject;
    CREATE TABLE Changed(id);
    CREATE TRIGGER audit AFTER UPDATE ON ClassSourceMapping BEGIN INSERT INTO Changed VALUES(NEW.variantId); END`);
  assert.throws(() => importClassSources(db, handoff, true), /side effects/);
  assert.deepEqual(rows(), previous);
  db.exec("DROP TRIGGER audit");
  const total = () => db.prepare("SELECT total_changes()").pluck().get() as number;
  const start = total();
  assert(importClassSources(db, handoff, true).changed);
  assert.equal(total() - start, 5); // four specific rows plus metadata
  assert.deepEqual(rows(), handoff.rows);
  assert(!importClassSources(db, handoff, true).changed);
  assert.throws(() => importClassSources(db, handoff.previous, true), /metadata/);
  db.exec("UPDATE ClassSourceMapping SET evidenceJson='{}' WHERE variantId=26");
  assert.throws(() => importClassSources(db, handoff, true), /differs/);
  db.exec("DELETE FROM ClassSourceImport; DELETE FROM ClassSourceMapping");
  seedPreviousClassSources(db, handoff.previous);
  assert.equal(importClassSources(db, handoff).predecessor, "original");
  assert(importClassSources(db, handoff, true).changed);
  assert.deepEqual(rows(), handoff.rows);

  r.exec(`
    CREATE TABLE dnd_dndedition(id,system);
    INSERT INTO dnd_dndedition VALUES(1,'DnD 3.5');
    CREATE TABLE dnd_rulebook(id,name,dnd_edition_id);
    INSERT INTO dnd_rulebook VALUES(6,'Example',1);
    CREATE TABLE dnd_spell(id,added,rulebook_id,page,name,school_id,description,slug,description_html);
    CREATE TABLE dnd_characterclass(id,name,slug,prestige,short_description,short_description_html);
    CREATE TABLE dnd_spellclasslevel(id,character_class_id,spell_id,level,extra);
    CREATE TABLE idx_spell_class_level(spell_id,class_id,level,rulebook_id,edition_id,extra);
  `);
  db.exec(`CREATE TABLE SpellContent(${contentStepColumns.SpellContent.replaceAll(" ", ",")});
    CREATE TABLE SpellListEntry(${contentStepColumns.SpellListEntry.replaceAll(" ", ",")});
    INSERT INTO SpellListEntry(id,spellId,listType,ownerLegacyId) VALUES('protected','spell:2378','domain',21);
    CREATE TABLE I18nSpellSummaryText(summary);
    INSERT INTO I18nSpellSummaryText VALUES('untouched');`);
  seedArdent(r, db);
  const before = snapshot();
  assert.deepEqual(patch(), { state: "before", changed: false, wouldChange: true });
  assert.deepEqual(snapshot(), before);
  const patchFile = path.join(root, "rules-patches/pending/issue-781/ardent.json");
  const accepted = fs.readFileSync(patchFile);
  fs.appendFileSync(patchFile, " ");
  assert.throws(() => patch(true), /Changed accepted input/);
  fs.writeFileSync(patchFile, accepted);
  for (const [connection, change, restore] of [
    [r, "UPDATE dnd_spell SET page=2", "UPDATE dnd_spell SET page=1"],
    [r, "UPDATE dnd_spellclasslevel SET extra='x' WHERE id=4548", "UPDATE dnd_spellclasslevel SET extra=''"],
    [r, "INSERT INTO dnd_spellclasslevel VALUES(1,21,123,4,'')", "DELETE FROM dnd_spellclasslevel WHERE id=1"],
    [r, "UPDATE idx_spell_class_level SET edition_id=2 WHERE class_id=21", "UPDATE idx_spell_class_level SET edition_id=1"],
    [db, "UPDATE SpellListEntry SET ownerSlug='changed' WHERE sourceRowId=5000",
      "UPDATE SpellListEntry SET ownerSlug='owner-0' WHERE sourceRowId=5000"],
    [db, "UPDATE SpellListEntry SET sourceRowId=NULL WHERE ownerSlug='ardent'",
      "UPDATE SpellListEntry SET sourceRowId=4548 WHERE ownerSlug='ardent'"],
    [db, "CREATE TRIGGER stop BEFORE DELETE ON SpellListEntry BEGIN SELECT RAISE(ABORT,'rollback'); END", "DROP TRIGGER stop"],
    [db, "CREATE TRIGGER side AFTER DELETE ON SpellListEntry BEGIN DELETE FROM I18nSpellSummaryText; END", "DROP TRIGGER side"],
  ] as const) {
    connection.exec(change);
    const drift = snapshot();
    assert.throws(() => patch(true));
    assert.deepEqual(snapshot(), drift);
    connection.exec(restore);
  }
  db.exec("CREATE TABLE FavoriteSpell(id)");
  assert.throws(() => patch(true), /role/);
  db.exec("DROP TABLE FavoriteSpell");
  db.pragma("journal_mode = WAL");
  assert.throws(() => patch(), /journal/);
  assert.throws(() => patch(true), /journal/);
  db.pragma("journal_mode = DELETE");
  assert.equal(patch(true).changed, true);
  const appliedFile = path.join(root, "rules-patches/applied/issue-781/ardent.json");
  fs.mkdirSync(path.dirname(appliedFile), { recursive: true });
  fs.copyFileSync(patchFile, appliedFile);
  assert.throws(() => patch(), /exactly one/);
  fs.unlinkSync(patchFile);
  fs.appendFileSync(appliedFile, " ");
  assert.throws(() => patch(), /Changed accepted input/);
  fs.writeFileSync(appliedFile, accepted);
  const after = snapshot();
  assert.deepEqual(patch(true), { state: "after", changed: false, wouldChange: false });
  assert.deepEqual(snapshot(), after);
  const projected = projectClassEntries(r);
  assert.equal(projected.length, 8);
  assert.deepEqual(db.prepare("SELECT * FROM SpellListEntry WHERE listType='class' ORDER BY sourceRowId").all(), projected);
  assert.equal(db.prepare("SELECT count(*) FROM SpellListEntry WHERE id='protected'").pluck().get(), 1);
  assert.equal(db.prepare("SELECT descriptionText FROM SpellContent").pluck().get(), "Protected body");
  assert.equal(db.prepare("SELECT summary FROM I18nSpellSummaryText").pluck().get(), "untouched");
  assert.deepEqual(rows(), handoff.rows);
  r.exec("INSERT INTO idx_spell_class_level VALUES(2378,21,4,6,1,'')");
  assert.throws(() => patch(true), /index/);
  // Recover both sides from the same pre-change snapshot, then retry.
  r.close(); db.close();
  fs.writeFileSync(legacy, before[0]!);
  fs.writeFileSync(normalized, before[1]!);
  assert.equal(patch().state, "before");
  assert.equal(patch(true).changed, true);
  assert.equal(patch().state, "after");
  console.log("Class closeout passed: precise upgrades, stale states, rollback, repeat and normalized projection");
} finally {
  rules.close(); if (r.open) r.close(); if (db.open) db.close();
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
