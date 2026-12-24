import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {isDeepStrictEqual as same} from "node:util";
import Database from "better-sqlite3";
import {authenticateCrossBook} from "../cross-book/activation";
import {localDataDir, repoRoot} from "../shared/env";
import {assertImportableRulesContentArtifact} from "./artifact";
import {GENERATED_CONTENT_TABLES, readGenerated, readLegacySpells} from "./cli";
import {normalizeRulesContent} from "./normalize";
import {projectMechanics, requireRows} from "./mechanic-projection";

const parser = "9bac1c5c733d93093fcd9ac8ad47e45108cf4fc2";
const predecessor = "1883389c3a588badff3ff65d51f22c8774968ba8";
const artifact = "dice-qa/books/86/issue-473/final-handoff-preparation/operator/operator.normalized.generated.json";
const ardent = "spell:2378:list:class:21:4:6:4548";

function acceptedSource() {
  // Both versions use v9. Bind the actual parser and projection code to #785.
  for (const file of ["mechanics.ts", "normalize.ts"]) {
    const relative = `data-tools/src/rules-content/${file}`;
    const committed = execFileSync("git", ["-C", repoRoot(), "show", `${parser}:${relative}`], {encoding: "utf8"});
    assert(fs.readFileSync(path.join(repoRoot(), relative), "utf8").replaceAll("\r\n", "\n") === committed,
      "Projection differs from the accepted generator");
  }
  const bytes = execFileSync("git", ["-C", localDataDir(), "show", `${predecessor}:${artifact}`],
    {maxBuffer: 100 * 1024 * 1024});
  const before = readGenerated(path.join(localDataDir(), artifact), bytes);
  assertImportableRulesContentArtifact(before);
  return {before, sourceSha256: createHash("sha256").update(bytes).digest("hex")};
}

function run(rules: Database.Database, db: Database.Database, apply: boolean) {
  const {before, sourceSha256} = acceptedSource();
  const generation = before.artifact.provenance;
  const prior = authenticateCrossBook(localDataDir(), rules);
  const candidate = normalizeRulesContent({rulebooks: [], ...readLegacySpells(rules, null)});
  assert.equal(rules.prepare("SELECT count(*) FROM dnd_spell").pluck().get(), before.spells.length);
  // #796 may already have removed exactly one relationship. Never replay the
  // historical list. Require the legacy row, index and content to agree.
  const retained = candidate.listEntries.some(row => row.id === ardent);
  const expectedLists = retained ? before.listEntries : before.listEntries.filter(row => row.id !== ardent);
  assert(same(candidate.listEntries, expectedLists), "Unexpected rules list changes");
  assert.equal(rules.prepare("SELECT count(*) FROM idx_spell_class_level WHERE class_id=21").pluck().get(), Number(retained));
  assert.equal(rules.prepare("SELECT count(*) FROM dnd_spellclasslevel WHERE character_class_id=21 OR id=4548")
    .pluck().get(), Number(retained));
  for (const key of ["spells", "components", "appearances", "taxonomyFacets"] as const)
    assert(same(before[key], candidate[key]), `Rules source drift in ${key}`);
  assert.equal(before.mechanicFacets.length, 40776);
  assert.equal(before.issues.length, 3518);
  assert.equal(candidate.issues.length, 2226);
  const result = projectMechanics(db, before, candidate, (build, byField) => {
    assert.deepEqual(byField, {target: 1795, effect: 122, area: 100, range: 142, duration: 360,
      casting_time: 12, saving_throw: 145, spell_resistance: 25});
    const {issueCount, buildMetaJson, ...historical} = build;
    assert(same(historical, {
      id: `rules-content:${before.generatedAt}`, sourceKind: "rules-clean", sourceSha256,
      generatorVersion: before.generatorVersion, generatedAt: before.generatedAt, spellCount: before.spells.length,
      parentRepoCommit: generation.parentRepo.commit, dataRepoCommit: generation.dataRepo!.commit,
      rulesManifestSha256: generation.canonicalInputs.rulesManifest!.sha256, rulesDbSha256: generation.rulesDb.sha256,
      migrationSetSha256: generation.contentMigrations.sha256,
    }), "Historical normalized build differs");
    const meta = JSON.parse(String(buildMetaJson));
    assert(same(meta.artifact.generation, generation) && same(meta.artifact.sourceTotals, before.artifact.sourceTotals) &&
      meta.importer.generatedInputSha256 === sourceSha256 && same(meta.overlays[prior.noteKey], prior.note),
    "Historical generation or cross-book receipt differs");
    // Validate the six historical annotations with their existing owners.
    // Additional sibling receipts remain opaque and byte-preserved.
    const keys = ["scFinalNameBody", "diceDbEnglishCloseout", "actionClauseCorrections",
      "actionClauseRollout", "saveClauseCorrections"];
    prior.correction!.verifyPriorAnnotations(db, {...meta,
      overlays: Object.fromEntries(keys.map(key => [key, meta.overlays[key]]))});
    for (const [table, key] of Object.entries(GENERATED_CONTENT_TABLES)) {
      if (key !== "mechanicFacets" && key !== "issues")
        requireRows(db, table, key === "listEntries" ? expectedLists : before[key]);
    }
  }, apply);
  return {...result, parser, predecessor, ardentRetained: retained};
}

function main(args: string[]) {
  const [rulesFlag, rulesFile, contentFlag, contentFile, flag] = args;
  assert(rulesFlag === "--rules-db" && rulesFile && path.isAbsolute(rulesFile) &&
    contentFlag === "--content-db" && contentFile && path.isAbsolute(contentFile) &&
    (args.length === 4 || (args.length === 5 && flag === "--apply")),
  "Usage: rules:content:mechanics -- --rules-db <absolute file> --content-db <absolute file> [--apply]");
  const apply = flag === "--apply";
  const rules = new Database(rulesFile, {readonly: true, fileMustExist: true});
  try {
    const db = new Database(contentFile, {readonly: !apply, fileMustExist: true});
    try {
      if (apply) {
        assert.equal(db.pragma("journal_mode", {simple: true}), "delete");
        assert(Number(db.pragma("synchronous", {simple: true})) >= 2);
      }
      const result = rules.transaction(() => run(rules, db, apply))();
      console.log(JSON.stringify(result));
    } finally {db.close();}
  } finally {rules.close();}
}

if (require.main === module) main(process.argv.slice(2));
