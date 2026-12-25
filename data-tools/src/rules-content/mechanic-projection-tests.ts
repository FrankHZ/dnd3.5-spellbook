import assert from "node:assert/strict";
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {prepareSequenceFixture, sequenceSnapshot} from "../db/content-sequence-test-fixtures";
import {contentSearchStep} from "../db/content-search-step";
import {mechanicDelta, projectMechanics} from "./mechanic-projection";
import type {NormalizedRulesContent} from "./normalize";

async function test(temp: string) {
  const file = path.join(temp, "content.sqlite");
  const {before} = await prepareSequenceFixture(temp, file);
  const db = new Database(file);
  try {
    db.exec(`DELETE FROM RulesContentIssue;
      DELETE FROM SpellMechanicFacet;
      UPDATE SpellContent SET targetRaw='You', rangeRaw='Personal or touch',
        durationRaw='End of turn', savingThrowRaw='Will negates; see text' WHERE legacySpellId=100;
      INSERT INTO SpellMechanicFacet
        (id,spellId,mechanicType,rawText,category,flagsJson,displayCoverage,sourceField,reviewStatus,issueCode)
      VALUES ('spell:100:mechanic:target','spell:100','target','You','text','{}','review','target','review','target_effect_area.review'),
             ('spell:100:mechanic:duration','spell:100','duration','End of turn','special','{}','review','duration','review','duration.review'),
             ('spell:100:mechanic:saving_throw','spell:100','saving_throw','Will negates; see text','will','{"negates":true}','partial','saving_throw','accepted',NULL),
             ('spell:100:mechanic:range','spell:100','range','Personal or touch','personal','{}','partial','range','accepted',NULL);
      INSERT INTO RulesContentIssue(id,spellId,sourceTable,sourceField,rawText,issueCode,severity,detail)
        VALUES ('issue','spell:100','dnd_spell','target','You','target_effect_area.review','warning','synthetic'),
               ('duration','spell:100','dnd_spell','duration','End of turn','duration.review','warning','synthetic'),
               ('control','spell:100','dnd_spell','extra_components','other','component.extra.review','warning','retained');
      UPDATE RulesContentBuild SET issueCount=3;
      CREATE TABLE DomainSourceControl(id INTEGER PRIMARY KEY);
      INSERT INTO DomainSourceControl VALUES(1)`);
    contentSearchStep(db, "apply");
    before.mechanicFacets = db.prepare("SELECT * FROM SpellMechanicFacet").all() as NormalizedRulesContent["mechanicFacets"];
    before.issues = db.prepare("SELECT * FROM RulesContentIssue").all() as NormalizedRulesContent["issues"];
    const meta = db.prepare("SELECT buildMetaJson FROM RulesContentBuild").pluck().get();
    const after = structuredClone(before);
    after.issues = after.issues.filter(row => row.id === "control");
    for (const row of after.mechanicFacets) {
      row.reviewStatus = "accepted";
      row.issueCode = null;
      row.displayCoverage = "complete";
      row.normalizedText = row.rawText;
    }
    const delta = mechanicDelta(before, after);
    assert.deepEqual(delta.byField, {target: 1, duration: 1, range: 1, saving_throw: 1});
    assert.deepEqual(delta.removed.sort(), ["duration", "issue"]);
    const invalid = structuredClone(after);
    invalid.mechanicFacets.find(row => row.mechanicType === "saving_throw")!.category = "none";
    assert.throws(() => mechanicDelta(before, invalid), /Unexpected mechanic delta/);
    assert.throws(() => mechanicDelta(before, {...after, issues: []}), /Review issue delta/);
    const run = (apply = true, target = db) => projectMechanics(target, before, after,
      build => assert.equal(build.buildMetaJson, meta, "buildMetaJson drift"), apply);
    const initial = sequenceSnapshot(db);
    assert.equal(run(false).state, "before");
    assert.deepEqual(sequenceSnapshot(db), initial);
    for (const change of [
      "UPDATE RulesContentBuild SET issueCount=1",
      "UPDATE RulesContentBuild SET buildMetaJson='{}'",
      "UPDATE SpellMechanicFacet SET normalizedText=rawText, displayCoverage='complete' WHERE mechanicType='range'",
      "UPDATE SpellMechanicFacet SET flagsJson='{}' WHERE mechanicType='saving_throw'",
      "UPDATE RulesContentIssue SET detail='drift' WHERE id='control'",
      "UPDATE SpellSearchIndexState SET documentCount=0",
      "CREATE TRIGGER fail BEFORE INSERT ON SpellSearchIndexState BEGIN SELECT RAISE(ABORT,'index failure'); END",
      "CREATE TRIGGER collateral AFTER DELETE ON RulesContentIssue BEGIN DELETE FROM DomainSourceControl; END",
    ]) {
      const target = new Database(db.serialize());
      try {
        target.exec(change);
        const fault = sequenceSnapshot(target);
        assert.throws(() => run(true, target), /issue count|buildMetaJson|SpellMechanicFacet|RulesContentIssue|Stale search|index failure|protected content/);
        assert.deepEqual(sequenceSnapshot(target), fault);
      } finally {target.close();}
    }
    assert.equal(run().changed, true);
    const done = sequenceSnapshot(db);
    assert.equal(run().changed, false);
    assert.deepEqual(sequenceSnapshot(db), done);
    assert.equal(db.prepare("SELECT count(*) FROM RulesContentIssue WHERE id='control'").pluck().get(), 1);
    assert(db.prepare("SELECT 1 FROM SpellSearchDocument WHERE SpellSearchDocument MATCH 'mechanics:text'").get());
    const mixed = new Database(db.serialize());
    try {
      mixed.exec("UPDATE SpellMechanicFacet SET normalizedText=NULL, displayCoverage='partial' WHERE mechanicType='saving_throw'");
      const snapshot = sequenceSnapshot(mixed);
      assert.throws(() => run(true, mixed), /SpellMechanicFacet/);
      assert.deepEqual(sequenceSnapshot(mixed), snapshot);
    } finally {mixed.close();}
    db.exec("UPDATE SpellMechanicFacet SET reviewStatus='review' WHERE mechanicType='target'");
    assert.throws(() => run(), /SpellMechanicFacet/);
  } finally {db.close();}
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mechanic-projection-"));
test(temp).finally(() => fs.rmSync(temp, {recursive: true, force: true}));
