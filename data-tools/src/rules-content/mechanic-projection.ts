import assert from "node:assert/strict";
import type Database from "better-sqlite3";
import {isDeepStrictEqual as same} from "node:util";
import {contentSearchStep, requireContentSearchSource} from "../db/content-search-step";
import {readContentSearchSource} from "../db/content-search";
import {replaceContentSearchIndex} from "../db/content-search-documents";
import {requireContentStepSchema} from "./content-step-schema";
import type {NormalizedRulesContent, NormalizedSpellMechanicFacetRow as Facet} from "./normalize";

type Projection = Pick<NormalizedRulesContent, "mechanicFacets" | "issues">;
type Row = Record<string, unknown>;

// Only the fixed CLI authenticates inputs. Comparison is by complete row and
// stable key, including empty values and all non-mechanic review issues.
export function requireRows(db: Database.Database, table: string, expected: Row[]) {
  const byId = new Map(expected.map(row => [row.id, row]));
  assert.equal(byId.size, expected.length, `Duplicate candidate key in ${table}`);
  for (const row of db.prepare(`SELECT * FROM ${table}`).iterate() as Iterable<Row>) {
    const wanted = byId.get(row.id);
    assert(wanted && Object.keys(row).length === Object.keys(wanted).length &&
      Object.entries(wanted).every(([key, value]) => row[key] === (typeof value === "boolean" ? Number(value) : value)),
    `Unexpected or stale row in ${table}`);
    byId.delete(row.id);
  }
  assert(!byId.size, `Missing rows in ${table}`);
}

export function mechanicDelta(before: Projection, after: Projection) {
  const changes: Facet[] = [];
  const reviewed = new Map<string, Facet>();
  const byField: Record<string, number> = {};
  assert.equal(before.mechanicFacets.length, after.mechanicFacets.length);
  for (const [index, row] of after.mechanicFacets.entries()) {
    const old = before.mechanicFacets[index]!;
    if (same(old, row)) continue;
    // The only changed accepted bucket is partial -> complete within
    // the same category. Newly accepted reviews are all detail-only.
    assert(old.displayCoverage === "partial" || old.displayCoverage === "review");
    assert(row.displayCoverage === "complete" && row.normalizedText && row.reviewStatus === "accepted" && !row.issueCode);
    assert(same(row, {...old, displayCoverage: "complete", normalizedText: row.normalizedText,
      reviewStatus: "accepted", issueCode: null,
      ...(row.mechanicType === "duration" ? {flagsJson: row.flagsJson, unit: row.unit} : {})}),
    "Unexpected mechanic delta");
    if (old.reviewStatus === "review") {
      assert(old.issueCode && ["text", "special"].includes(old.category), "Unexpected filter membership change");
      reviewed.set(old.id, old);
    }
    byField[row.mechanicType] = (byField[row.mechanicType] ?? 0) + 1;
    changes.push(row);
  }
  const removed: string[] = [];
  const remaining = before.issues.filter(issue => {
    const id = `${issue.spellId}:mechanic:${issue.sourceField}`;
    const facet = reviewed.get(id);
    if (!facet) return true;
    assert(issue.sourceTable === "dnd_spell" && facet.issueCode === issue.issueCode && facet.rawText === issue.rawText);
    reviewed.delete(id);
    removed.push(issue.id);
    return false;
  });
  assert(!reviewed.size && same(after.issues, remaining), "Review issue delta differs from resolved facets");
  return {changes, removed, byField};
}

function protectedState(db: Database.Database) {
  const schema = db.prepare("SELECT * FROM sqlite_master ORDER BY type,name").safeIntegers().all() as Row[];
  // Capture every table outside the projection and its derived index,
  // including optional annotations and later publication migrations.
  const rows = schema.filter(r => r.type === "table").flatMap(({name}) => {
    const table = String(name);
    if (/^SpellSearch(Document(_(content|idx|data|docsize|config))?|IndexState)$/.test(table) ||
        ["SpellMechanicFacet", "RulesContentIssue", "RulesContentBuild"].includes(table)) return [];
    return [[table, db.prepare(`SELECT * FROM "${table.replaceAll('"', '""')}"`).safeIntegers().raw().all()]];
  });
  return {schema, rows};
}

/** Single commit for facets, review inventory, active count and derived FTS.
 * Caller supplies the independently authenticated, complete pair. */
export function projectMechanics(db: Database.Database, before: Projection, after: Projection,
  verifyBuild: (build: Row, byField: Record<string, number>) => void, apply = false) {
  assert(!db.inTransaction, "Mechanic projection owns its transaction");
  const delta = mechanicDelta(before, after);
  assert(delta.removed.length, "Expected a distinct accepted issue count");
  const inspect = () => {
    requireContentStepSchema(db);
    const builds = db.prepare("SELECT * FROM RulesContentBuild").all() as Row[];
    assert.equal(builds.length, 1);
    const build = builds[0]!;
    verifyBuild(build, delta.byField);
    const state = build.issueCount === before.issues.length ? "before" : "after";
    const expected = state === "before" ? before : after;
    assert.equal(build.issueCount, expected.issues.length, "Unexpected build issue count");
    requireRows(db, "SpellMechanicFacet", expected.mechanicFacets);
    requireRows(db, "RulesContentIssue", expected.issues);
    const search = contentSearchStep(db);
    assert.equal(search.state, "current", "Stale search index");
    return {state, build, documents: search.documents};
  };
  const run = db.transaction(() => {
    const {state, build, documents} = inspect();
    const report = {byField: delta.byField, resolved: delta.removed.length, documents};
    if (!apply || state === "after") return {...report, state, changed: false};
    const protectedBefore = protectedState(db);
    const update = db.prepare(`UPDATE SpellMechanicFacet SET unit=@unit, flagsJson=@flagsJson,
      normalizedText=@normalizedText, displayCoverage=@displayCoverage, reviewStatus=@reviewStatus,
      issueCode=@issueCode WHERE id=@id`);
    for (const row of delta.changes) assert.equal(update.run(row).changes, 1);
    const remove = db.prepare("DELETE FROM RulesContentIssue WHERE id=?");
    for (const id of delta.removed) assert.equal(remove.run(id).changes, 1);
    assert.equal(db.prepare("UPDATE RulesContentBuild SET issueCount=?").run(after.issues.length).changes, 1);
    replaceContentSearchIndex(db, requireContentSearchSource(readContentSearchSource(db)));
    const result = inspect();
    assert(result.state === "after" && result.documents === documents &&
      same(result.build, {...build, issueCount: after.issues.length}), "Unexpected build or document changes");
    assert(same(protectedBefore, protectedState(db)), "Mechanic projection changed protected content");
    return {...report, state: result.state, changed: true};
  });
  return apply ? run.immediate() : run();
}
