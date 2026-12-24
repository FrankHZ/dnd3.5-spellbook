import assert from "node:assert/strict";
import {join} from "node:path";
import {isDeepStrictEqual} from "node:util";
import type Database from "better-sqlite3";
import {load} from "cheerio";
import {bindCommittedInputs} from "../dice-intake/db-english-handoff";
import type {AcceptedOverlayInput} from "../dice-intake/accepted-overlay";
import {readSummaryJsonlText} from "../short-desc/summary-row-schema";
import {completedCrossBook, overlayRow, verifyTargets} from "./activation";
import {revision, type Target} from "./evidence";

type Row = Record<string, any>;
const six = "term-qa/issue-704/candidates.jsonl";
const snapshot = "term-qa/issue-705/before.json";
const text = "term-qa/issue-705/candidate.txt";
const html = "term-qa/issue-705/candidate.html";
const summaries = "short-desc-normalized/summaries.generated.jsonl";

export function verifyVersionBody(body: NonNullable<Target["body"]>, tables: boolean) {
  const $ = load(body.descriptionHtml, null, false);
  const allowed = tables ? ["p", "br", "strong", "table", "thead", "tbody", "tr", "th", "td"] : ["p", "b"];
  assert($("*").toArray().every(e => e.type === "tag" && allowed.includes(e.tagName) && !Object.keys(e.attribs).length));
  assert.equal($("table").length, tables ? 5 : 0);
  assert.equal($("tbody tr").length, tables ? 31 : 0);
  $("br").replaceWith("\n");
  const blocks = $.root().children().toArray().map(e => {
    if (e.tagName === "p") return $(e).text();
    assert.equal(e.tagName, "table");
    return $(e).find("tr").toArray().map(tr =>
      $(tr).children().toArray().map(cell => $(cell).text()).join("\t")).join("\n");
  });
  assert(body.descriptionText.trim() && blocks.join("\n\n") === body.descriptionText, "body text/HTML mismatch");
}

export function readVersionBodies(root: string): Target[] {
  const files = bindCommittedInputs(root, revision, [six, snapshot, text, html, summaries].map(p => join(root, p)));
  const read = (path: string) => files.get(join(root, path))!.toString("utf8");
  const before = JSON.parse(read(snapshot));
  const b = before.target;
  assert(before.issue === 705 && b.I18nSpellText.length === 2 && b.I18nSpellNameAlias.length === 0);
  const book = b.RulebookContent;
  // #704 captured no summary rows. Bind their exact inventory (including
  // absence) and the common import timestamps recorded in #705.
  const inventory = readSummaryJsonlText(read(summaries));
  assert.equal(inventory.errors.length, 0);
  const {createdAt, updatedAt} = b.I18nSpellSummaryText[0];
  const targets: Target[] = read(six).trim().split(/\r?\n/).map(line => {
    const x = JSON.parse(line), id = x.spellId, old = x.before;
    assert(x.issue === 704 && x.source.investigation === 703 && x.accepted === false && x.activated === false);
    const retained = old.effective ?? old.chm;
    assert(old.selectedVariant === retained.variant && x.canonicalName === old.canonical.canonicalName);
    assert(isDeepStrictEqual(x.retainedName, {name: retained.name, sourceRowId: retained.id,
      sourceKey: retained.sourceKey, nameProvenanceJson: retained.nameProvenanceJson}));
    return {id, book: x.rulebookId, issue: 704, path: six, body: x.proposed,
      canonical: old.canonical, rules: old.rulesCleanSpell, bookIdentity: {name: x.book},
      chm: old.chm, effective: old.effective, facets: {...old, SpellAppearance: [old.appearance]},
      summaries: inventory.rows.filter(s => s.spellId === id).map(s => ({...s, createdAt, updatedAt}))};
  });
  targets.push({id: 1024, book: 92, issue: 705, path: html,
    body: {descriptionText: read(text), descriptionHtml: read(html)},
    canonical: b.SpellContent, rules: b.dnd_spell, bookIdentity: {name: book.name, abbr: book.abbr,
      slug: book.slug, editionId: book.editionId, legacyRulebookId: book.legacyRulebookId},
    chm: b.I18nSpellText.find((r: Row) => r.variant === "chm"),
    effective: b.I18nSpellText.find((r: Row) => r.variant === "effective"),
    facets: b, summaries: b.I18nSpellSummaryText});
  targets.sort((a,b) => a.id - b.id);
  assert.deepEqual(targets.map(t => [t.id, t.book]), [
    [719, 56], [1024, 92], [1267, 68], [1534, 72], [1964, 75], [1972, 75], [1992, 75],
  ]);
  for (const t of targets) {
    const {id, book, canonical, rules, chm, effective} = t;
    assert(canonical.legacySpellId === id && canonical.sourceRulebookId === book && rules.id === id && rules.rulebook_id === book);
    assert(chm.spellId === id && chm.rulebookId === book && chm.lang === "zh" && chm.variant === "chm" && chm.name && chm.sourceKey);
    if (id === 1024 || id === 1992) {
      assert(effective && effective.id === `dice-effective:${book}:${id}` && effective.variant === "effective" &&
        effective.spellId === id && effective.lang === "zh" && effective.rulebookId === book && effective.nameProvenanceJson);
    } else assert.equal(effective, null);
    assert(t.facets.SpellMechanicFacet?.length === 8 && t.body);
    verifyVersionBody(t.body, t.issue === 705);
  }
  return targets;
}

export function authenticateVersionBodies(root: string, rules: Database.Database): AcceptedOverlayInput {
  const targets = readVersionBodies(root);
  const prior = completedCrossBook(root, rules);
  return {
    rows: targets.map(overlayRow), noteKey: "crossBookVersionBodies",
    note: {schema: "cross-book-version-bodies.v1", issue: 795, acceptedRevision: revision,
      bodies: targets.map(t => t.id), authority: "DB-English", activation: false},
    verifyTargets(db) {
      prior.verifyTargets(db);
      verifyTargets(db, rules, targets, new Set(), "snapshot");
    },
    correction: {before: targets.map(t => t.effective), verifyPriorAnnotations: prior.verifyPriorAnnotations},
  };
}
