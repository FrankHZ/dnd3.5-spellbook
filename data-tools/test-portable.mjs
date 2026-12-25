import { run } from "node:test";
import { spec } from "node:test/reporters";

// Schedule the longest scripts early. The QA and effective-write entries
// already execute the other three dice test files through imports.
const files = [
  "src/dice-intake/prismatic-ray-upgrade-portable-tests.ts",
  "src/save-qa/corrections-portable-tests.ts",
  "src/dice-intake/qa-portable-tests.ts",
  "src/db/content-sequence-portable-tests.ts",
  "src/action-qa/rollout-portable-tests.ts",
  "src/dice-intake/db-english-overlay-portable-tests.ts",
  "src/cross-book/portable-tests.ts",
  "src/units-qa/portable-tests.ts",
  "src/bonus-qa/portable-tests.ts",
  "src/save-qa/portable-tests.ts",
  "src/action-qa/portable-tests.ts",
  "src/action-qa/corrections-portable-tests.ts",
  "src/offline-html/portable-tests.ts",
  "src/shared/env-portable-tests.ts",
  "src/dice-intake/portable-tests.ts",
  "src/dice-intake/db-english-handoff-portable-tests.ts",
  "src/dice-intake/closeout-portable-tests.ts",
  "src/dice-intake/effective-write-portable-tests.ts",
  "src/dice-intake/final-write-portable-tests.ts",
  "src/dice-intake/source-pairs-upgrade-portable-tests.ts",
  "src/dice-intake/source-fidelity-portable-tests.ts",
  "src/dice-intake/source-punctuation-portable-tests.ts",
  "src/dice-intake/source-clarifications-portable-tests.ts",
  "src/dice-intake/domain-summary-upgrade-portable-tests.ts",
  "src/rules-content/mechanic-projection-tests.ts",
  "src/rules-content/mechanic-translations-tests.ts",
  "src/rules-content/artifact-tests.ts",
  "src/short-desc/en-summaries-write-safety-tests.ts",
  "src/short-desc/normalize-portable-tests.ts",
  "src/phb/portable-tests.ts",
  "src/phb/errata-inventory-portable-tests.ts",
  "src/phb/pilot-input-portable-tests.ts",
  "src/phb/pilot-extraction-portable-tests.ts",
  "src/phb/pilot-entities-portable-tests.ts",
  "src/phb/pilot-errata-portable-tests.ts",
  "src/phb/pilot-comparison-portable-tests.ts",
  "src/phb/pilot-row-review-portable-tests.ts",
  "src/phb/pilot-review-portable-tests.ts",
  "src/phb/full-manifest-portable-tests.ts",
  "src/phb/full-mineru-portable-tests.ts",
  "src/phb/mineru-page-run-portable-tests.ts",
  "src/phb/mineru-batch-run-portable-tests.ts",
  "src/phb/mineru-recall-portable-tests.ts",
  "src/phb/mineru-recall-provenance-portable-tests.ts",
  "src/phb/mineru-dual-review-portable-tests.ts",
  "src/phb/mineru-dual-run-portable-tests.ts",
  "src/phb/full-extraction-portable-tests.ts",
  "src/phb/full-lists-portable-tests.ts",
  "src/phb/full-errata-hints-portable-tests.ts",
  "src/phb/full-comparison-portable-tests.ts",
  "src/phb/full-row-review-portable-tests.ts",
  "src/phb/full-pipeline-portable-tests.ts",
  "src/phb/srd-source-portable-tests.ts",
  "src/phb/srd-extraction-portable-tests.ts",
  "src/phb/srd-adjudication-portable-tests.ts",
  "src/phb-review/service-portable-tests.ts",
  "src/rules/spells-step-portable-tests.ts",
  "src/harness/portable-tests.ts",
  "src/rules-content/portable-import-acceptance.ts",
  "src/rules-content/import-step-portable-tests.ts",
  "src/db/content-search-step-portable-tests.ts",
  "src/short-desc/import-step-portable-tests.ts",
  "src/zh-parser/pdf-typography-portable-tests.ts",
  "src/spell-list-markers/portable-tests.ts",
  "src/spell-list-markers/automatic-tests.ts",
  "src/dice-intake/closeout-overlay-portable-tests.ts",
  "src/domain-sources/portable-tests.ts",
  "src/class-sources/portable-tests.ts",
  "src/class-sources/import-tests.ts",
  "src/class-sources/closeout-tests.ts",
];

// These scripts change cwd, set DB URLs, spawn npm, and report async failures
// via process.exitCode. Keep each in its own process and bound concurrent I/O.
const tests = run({
  cwd: import.meta.dirname,
  files,
  execArgv: ["--import", "tsx"],
  isolation: "process",
  concurrency: 4,
});

// Each script is one test. A skipped or incomplete run must fail the gate.
process.exitCode = 1;
tests.on("test:summary", ({ file, success, counts }) => {
  if (!file && success && counts.passed === files.length) process.exitCode = 0;
});
tests.compose(spec).pipe(process.stdout);
