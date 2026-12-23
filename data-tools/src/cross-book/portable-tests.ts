import assert from "node:assert/strict";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import Database from "better-sqlite3";
import {prepareSequenceFixture, sequenceSnapshot} from "../db/content-sequence-test-fixtures";
import {contentSearchStep} from "../db/content-search-step";
import {acceptedOverlay, type AcceptedOverlayInput} from "../dice-intake/accepted-overlay";
import {requireHandoffDbRoles} from "../dice-intake/db-english-handoff";
import {requireKnownAnnotations} from "../rules-content/known-annotations";
import {overlayRow} from "./activation";
import {summaryCorrection, type Target} from "./evidence";

async function test(temp: string) {
  const file = join(temp, "content.sqlite");
  await prepareSequenceFixture(temp, file);
  const db = new Database(file);
  try {
    const wrong = new Database(file, {readonly: true});
    try {
      wrong.pragma("query_only=ON");
      assert.throws(() => requireHandoffDbRoles(wrong, wrong), /wrong rules DB role/);
    } finally { wrong.close(); }
    db.exec(`UPDATE I18nSpellText SET id='dice-effective:6:100', nameProvenanceJson='retained'
      WHERE id='effective'`);
    const effective = db.prepare("SELECT * FROM I18nSpellText WHERE variant='effective' AND spellId=100").get() as Record<string, any>;
    const target: Target = {id: 100, book: 6, issue: 715, path: "synthetic", canonical: {}, rules: {}, bookIdentity: {abbr: "T"},
      chm: {id: "chm", name: "retained", sourceKey: "internal/name"}, effective, facets: {},
      summaries: db.prepare("SELECT * FROM I18nSpellSummaryText WHERE spellId=100").all() as Record<string, any>[],
      body: {descriptionText: "newbodytoken", descriptionHtml: "<p>newbodytoken</p>"}};
    const retained = JSON.parse(overlayRow({...target, effective: null}).nameProvenanceJson!);
    assert.deepEqual(retained.origin, {kind: "chm", sourceKey: "chm-reference:100"});
    assert.equal(retained.evidence.reviewed, false);
    const row = overlayRow(target);
    assert.equal(row.nameProvenanceJson, "retained");
    assert.equal(JSON.parse(row.bodyProvenanceJson).evidence.kind, "DB-English");
    const proposal = {lang: "zh", variant: "chm", summaryText: "newsummarytoken"};
    assert.throws(() => summaryCorrection(target, 718, {...proposal, variant: "other"}));
    const edit = summaryCorrection(target, 718, proposal);
    const other = {...target, id: 101, body: null, effective: null,
      summaries: db.prepare("SELECT * FROM I18nSpellSummaryText WHERE spellId=101").all() as Record<string, any>[]};
    const summaryOnly = summaryCorrection(other, 725, {lang: "en", variant: "imarvin", summaryText: "englishonlytoken"});
    const input: AcceptedOverlayInput = {rows: [row], summaries: [edit, summaryOnly], noteKey: "crossBookDbEnglish",
      note: {synthetic: true}, verifyTargets() {}, correction: {before: [effective], verifyPriorAnnotations: requireKnownAnnotations}};
    const run = (fault?: Parameters<typeof acceptedOverlay>[3]) => acceptedOverlay(db, () => input, "apply", fault);
    const snapshot = () => sequenceSnapshot(db);
    const initial = snapshot();
    const check = acceptedOverlay(db, () => input);
    assert.equal(check.state, "before");
    assert.equal(check.scope?.targets, 2);
    assert.deepEqual(check.scope?.acceptedSummaries, {en: 1, zh: 1});
    assert.throws(() => run(p => {if (p === "inside-overlay") throw new Error("interrupted");}), /interrupted/);
    assert.deepEqual(snapshot(), initial);
    db.exec("CREATE TRIGGER side_effect AFTER UPDATE ON I18nSpellSummaryText BEGIN UPDATE Control SET value='changed'; END");
    const withTrigger = snapshot();
    assert.throws(() => run(), /protected rows/);
    assert.deepEqual(snapshot(), withTrigger);
    db.exec("DROP TRIGGER side_effect");
    const drift = db.prepare("UPDATE I18nSpellSummaryText SET sourceKey=? WHERE id=?");
    assert.throws(() => run(p => {if (p === "before-overlay") drift.run("changed", edit.before.id);}), /summary or source drift/);
    drift.run(edit.before.sourceKey, edit.before.id);
    assert.deepEqual(snapshot(), initial);
    assert.throws(() => run(p => {if (p === "after-overlay") throw new Error("stopped");}), /stopped/);
    assert.equal(contentSearchStep(db).state, "stale");
    const resumed = run();
    assert.equal(resumed.overlay, "no-op");
    assert.equal(resumed.search, "committed");
    const match = db.prepare("SELECT variant FROM SpellSearchDocument WHERE SpellSearchDocument MATCH ? ORDER BY variant").pluck();
    assert.deepEqual(match.all("summary:newsummarytoken"), ["chm", "effective"]);
    assert.deepEqual(match.all("body:newbodytoken"), ["effective"]);
    assert.deepEqual(match.all("summary:zhsummaryoldtoken"), []);
    assert.deepEqual(match.all("summary:englishonlytoken"), ["default", "imarvin"]);
    assert(!db.prepare("SELECT 1 FROM I18nSpellText WHERE spellId=101 AND variant='effective'").get());
    const after = snapshot();
    const changes = () => db.prepare("SELECT total_changes()").pluck().get();
    const count = changes();
    assert(run().complete);
    assert.equal(changes(), count);
    assert.deepEqual(snapshot(), after);
    db.prepare("UPDATE I18nSpellSummaryText SET summaryText=? WHERE id=?").run(edit.before.summaryText, edit.before.id);
    assert.throws(() => run(), /summary or source drift/);
    console.log("Cross-book overlay, summary ownership, rollback, search recovery and no-op passed");
  } finally { db.close(); }
}

const temp = mkdtempSync(join(tmpdir(), "cross-book-"));
test(temp).finally(() => rmSync(temp, {recursive: true, force: true}));
