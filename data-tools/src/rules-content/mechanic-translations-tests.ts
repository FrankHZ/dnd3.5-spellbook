import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { repoRoot } from "../shared/env";
import { MECHANIC_TYPES } from "./mechanics";
import { checkFile, checkTranslations, rehearseTranslations } from "./mechanic-translations";

const field = "casting_time";
const input = fs.readFileSync(
  path.join(repoRoot(), "server/db/content/fixtures/portable/mechanic-translations.jsonl"),
  "utf8",
);
const lines = input.trimEnd().split(/\r?\n/);
const fixture = `
  CREATE TABLE SpellContent(id TEXT PRIMARY KEY, sourceRulebookId INTEGER, castingTimeRaw TEXT,
    rangeRaw TEXT, targetRaw TEXT, areaRaw TEXT, effectRaw TEXT, durationRaw TEXT,
    savingThrowRaw TEXT, resistanceRaw TEXT);
  CREATE TABLE RulebookContent(legacyRulebookId INTEGER PRIMARY KEY, editionId INTEGER);
  CREATE TABLE SpellMechanicFacet(spellId TEXT, mechanicType TEXT, sourceField TEXT,
    rawText TEXT, displayCoverage TEXT, normalizedText TEXT);
  INSERT INTO RulebookContent VALUES (1,1),(2,2);
  INSERT INTO SpellContent(id, sourceRulebookId, castingTimeRaw) VALUES
    ('a',1,' Before sunrise'),('b',1,'Before sunrise'),('c',2,'Before sunrise'),
    ('d',1,'Variable chime'),('e',2,'Variable chime'),('f',1,'12'),('g',1,'Known'),('h',2,NULL);
  INSERT INTO SpellMechanicFacet
    SELECT id,'casting_time','casting_time',castingTimeRaw,
      CASE id WHEN 'g' THEN 'complete' WHEN 'h' THEN 'empty' WHEN 'c' THEN 'partial' ELSE 'review' END,
      CASE id WHEN 'g' THEN 'Known' END FROM SpellContent;
`;
const db = new DatabaseSync(":memory:");
db.exec(fixture);
const check = (text = input) => checkTranslations(db, field, text);
const accepted = check();
assert.deepEqual(accepted.summary, {
  field,
  groups: 3,
  deferredGroups: 1,
  occurrences: 5,
  byEdition: { 1: { translated: 2, deferred: 1 }, 2: { translated: 1, deferred: 1 } },
});
assert.throws(() => checkTranslations(db, "unknown" as typeof field, input));
for (const invalid of [
  "",
  "{",
  lines.slice(1).join("\n"),
  lines.toReversed().join("\n"),
  input + lines[0],
  input.replace(" Before", "Before"),
  input.replace("Before", "before"),
  input.replace("casting_time", "duration"),
  input.replace("Variable chime", "Known"),
  input.replace("Variable chime", "12"),
  input.replace("日出前", " "),
  input.replace("日出前", "TODO"),
  input.replace('"reason":null', '"reason":"conflict"'),
  input.replace('"zh":null,', ""),
  input.replace('"zh":null', '"other":1,"zh":null'),
  input.replace('"日出前"', "null"),
])
  assert.throws(() => check(invalid));

for (const change of [
  "UPDATE SpellContent SET castingTimeRaw='Before sunrise' WHERE id='a'",
  "UPDATE SpellMechanicFacet SET sourceField='area' WHERE spellId='b'",
  "DELETE FROM SpellMechanicFacet WHERE spellId='d'",
  "INSERT INTO SpellMechanicFacet SELECT * FROM SpellMechanicFacet LIMIT 1",
  "DELETE FROM SpellContent WHERE id='a'",
  "DELETE FROM RulebookContent WHERE legacyRulebookId=2",
  "UPDATE SpellMechanicFacet SET normalizedText='stale' WHERE spellId='b'",
]) {
  db.exec("SAVEPOINT drift;" + change);
  assert.throws(() => check());
  db.exec("ROLLBACK TO drift; RELEASE drift");
}
const apply = (text = input) => rehearseTranslations(db, accepted, text);
db.exec("UPDATE SpellContent SET sourceRulebookId=2 WHERE id='b'");
assert.throws(() => apply(), /Candidate changed/);
db.exec("UPDATE SpellContent SET sourceRulebookId=1 WHERE id='b'");
assert.throws(() => apply(input.replace("日出前", "日出后")), /Candidate changed/);
assert.throws(() => apply(input.replace("冲突", "歧义")), /Candidate changed/);
const original = () => db.prepare("SELECT * FROM SpellMechanicFacet").all();
const baseline = original();
assert.deepEqual(apply(), { changed: true });
assert.deepEqual(apply(), { changed: false });
assert.deepEqual(original(), baseline);
const projected = () =>
  db
    .prepare("SELECT spellId FROM SpellMechanicTranslation ORDER BY spellId")
    .all()
    .map((row) => row.spellId);
assert.deepEqual(projected(), ["a", "b", "c"]);
db.exec("DELETE FROM SpellMechanicTranslation WHERE spellId='b'");
assert.throws(() => apply(), /Existing translation drift/);
db.exec(`DELETE FROM SpellMechanicTranslation;
  CREATE TRIGGER fail BEFORE INSERT ON SpellMechanicTranslation WHEN NEW.spellId='c'
  BEGIN SELECT RAISE(ABORT,'stop'); END`);
assert.throws(() => apply(), /stop/);
assert.deepEqual(projected(), []);
assert.deepEqual(original(), baseline);
db.exec("DROP TRIGGER fail");
for (const key of MECHANIC_TYPES.slice(1)) {
  const column =
    key === "spell_resistance" ? "resistance" : key === "saving_throw" ? "savingThrow" : key;
  db.exec(`UPDATE SpellContent SET ${column}Raw=castingTimeRaw;
    INSERT INTO SpellMechanicFacet SELECT spellId,'${key}','${key}',rawText,displayCoverage,normalizedText
    FROM SpellMechanicFacet WHERE mechanicType='casting_time'`);
  const other = input.replaceAll(field, key);
  rehearseTranslations(db, checkTranslations(db, key, other), other);
}
assert.equal(apply().changed, true);
assert.equal(projected().length, 3 * MECHANIC_TYPES.length);
db.close();

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "translations-"));
try {
  const file = path.join(temp, "fixture #1.sqlite");
  const disk = new DatabaseSync(file);
  disk.exec(fixture);
  assert.throws(() => rehearseTranslations(disk, accepted, input), /in-memory/);
  disk.close();
  const bytes = fs.readFileSync(file);
  assert.deepEqual(checkFile(file, field, input), { ...accepted.summary, changed: true });
  assert.deepEqual(fs.readFileSync(file), bytes);
  fs.writeFileSync(file + "-wal", "");
  assert.throws(() => checkFile(file, field, input), /sidecar/);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
