import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { constants, DatabaseSync } from "node:sqlite";
import { repoRoot } from "../shared/env";
import { MECHANIC_TYPES } from "./mechanics";
import { checkFile, checkTranslations } from "./mechanic-translations";
import { rehearseTranslations, runImport } from "./mechanic-translations-import";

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
for (const key of MECHANIC_TYPES.slice(1)) {
  const column =
    key === "spell_resistance" ? "resistance" : key === "saving_throw" ? "savingThrow" : key;
  db.exec(`UPDATE SpellContent SET ${column}Raw=castingTimeRaw;
    INSERT INTO SpellMechanicFacet SELECT spellId,'${key}','${key}',rawText,displayCoverage,normalizedText
    FROM SpellMechanicFacet WHERE mechanicType='casting_time'`);
}
const digest = "b5846f1461afe64e2d7386e76cee0c718acce89af105338cfb4b832defe2f4eb";
const inputs = new Map(MECHANIC_TYPES.map((key) => [key, input.replaceAll(field, key)]));
const apply = (text = input) => rehearseTranslations(db, new Map(inputs).set(field, text), digest);
for (const change of [
  "UPDATE SpellContent SET sourceRulebookId=2 WHERE id='b'",
  "UPDATE RulebookContent SET editionId=3 WHERE legacyRulebookId=2",
  "UPDATE SpellMechanicFacet SET displayCoverage='partial' WHERE spellId='d'",
]) {
  db.exec(change);
  assert.throws(() => apply(), /Changed translation/);
  db.exec("UPDATE SpellContent SET sourceRulebookId=1 WHERE id='b';" +
    "UPDATE RulebookContent SET editionId=2 WHERE legacyRulebookId=2;" +
    "UPDATE SpellMechanicFacet SET displayCoverage='review' WHERE spellId='d'");
}
assert.throws(() => apply(input.replace("日出前", "日出后")), /Changed translation/);
assert.throws(() => apply(input.replace("冲突", "歧义")), /Changed translation/);
const original = () => db.prepare("SELECT * FROM SpellMechanicFacet").all();
const baseline = original();
// Deny the final integrity check after all eight fields have been inserted.
const changes = () => db.prepare("SELECT total_changes() AS n").get()!.n as number;
const before = changes();
db.setAuthorizer((action, arg) =>
  action === constants.SQLITE_PRAGMA && arg === "integrity_check"
    ? constants.SQLITE_DENY : constants.SQLITE_OK);
assert.throws(() => apply(), /authorized/);
db.setAuthorizer(null);
assert.equal(changes() - before, 24);
assert.equal(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='SpellMechanicTranslation'").get(), undefined);
assert.deepEqual(apply(), { changed: true, translated: 24, deferred: 16 });
const installed = changes();
assert.deepEqual(apply(), { changed: false, translated: 24, deferred: 16 });
assert.equal(changes(), installed);
assert.deepEqual(original(), baseline);
for (const key of MECHANIC_TYPES) {
  assert.deepEqual(db.prepare(`SELECT spellId FROM SpellMechanicTranslation
    WHERE mechanicType=? ORDER BY spellId`).all(key).map((row) => row.spellId), ["a", "b", "c"]);
}
for (const change of [
  "DELETE FROM SpellMechanicTranslation WHERE spellId='b'",
  "DELETE FROM SpellMechanicTranslation WHERE mechanicType='area'",
  "DELETE FROM SpellMechanicTranslation",
  "UPDATE SpellMechanicTranslation SET zh='日出后' WHERE spellId='a'",
  "INSERT INTO SpellMechanicTranslation VALUES ('a','unknown','Before sunrise','日出前')",
  "INSERT INTO SpellMechanicTranslation VALUES ('d','duration','Variable chime','变更')",
  "ALTER TABLE SpellMechanicTranslation ADD COLUMN extra TEXT",
  "CREATE INDEX extra ON SpellMechanicTranslation(zh)",
]) {
  db.exec(change);
  assert.throws(() => apply(), /translation/i);
  db.exec("DROP TABLE SpellMechanicTranslation");
  assert.equal(apply().changed, true);
}
db.close();

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "translations-"));
try {
  const file = path.join(temp, "fixture #1.sqlite");
  const disk = new DatabaseSync(file);
  disk.exec(fixture);
  assert.throws(() => rehearseTranslations(disk, inputs, digest), /in-memory/);
  disk.close();
  const bytes = fs.readFileSync(file);
  const target = path.join(temp, "content.sqlite");
  for (const args of [[], ["--content-db", "content.sqlite"], ["--content-db", target, "--apply"],
    ["--content-db", target, "--apply", "--expect-sha256", "invalid"]]) {
    assert.throws(() => runImport(args), /Usage/);
  }
  assert.throws(() => runImport(["--content-db", target]), /ENOENT/);
  assert(!fs.existsSync(target));
  assert.throws(() => runImport(["--content-db", file]), /target/);
  fs.copyFileSync(file, target);
  const args = ["--content-db", target, "--apply", "--expect-sha256", "0".repeat(64)];
  assert.throws(() => runImport(args), /fingerprint/);
  const wal = new DatabaseSync(target);
  wal.exec("PRAGMA journal_mode=WAL");
  wal.close();
  assert.throws(() => runImport(args), /rollback-journal/);
  assert(!fs.existsSync(target + "-wal"));
  fs.copyFileSync(file, target);
  fs.writeFileSync(target + "-journal", "");
  assert.throws(() => runImport(args), /sidecar/);
  assert.deepEqual(fs.readFileSync(target), bytes);
  assert.deepEqual(checkFile(file, field, input), { ...accepted.summary, changed: true });
  assert.deepEqual(fs.readFileSync(file), bytes);
  fs.writeFileSync(file + "-wal", "");
  assert.throws(() => checkFile(file, field, input), /sidecar/);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
