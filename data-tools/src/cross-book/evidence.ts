import assert from "node:assert/strict";
import {join} from "node:path";
import {isDeepStrictEqual} from "node:util";
import {load} from "cheerio";
import {bindCommittedInputs} from "../dice-intake/db-english-handoff";
import {selectedSummaryVariant} from "../db/content-search-documents";
import type {SummaryCorrection} from "../dice-intake/accepted-overlay";

export const revision = "ff83f5392a92c4825640b8bc482021693ded4d1f";
// #730 accepts complete fields only. The private records remain inactive candidates.
const bodies = {
  715: [1938, 1939, 1941, 1944, 1966, 1971, 1988],
  724: [1945, 1948, 1949, 1950, 1951, 1959, 1975, 1980, 1987, 1989, 1991, 1994, 1998],
  725: [433, 442, 579, 817, 919, 1484, 2390, 2540],
  726: [639, 652, 653, 717],
};
const summaries = {
  718: {en: [1938, 1941, 1971, 1988], zh: [1941]},
  724: {en: [1942, 1950, 1989], zh: [1975, 1987, 1989, 1994]},
  725: {en: [433, 579, 1171, 2540], zh: [433, 579, 1171, 2540]},
  726: {en: [639, 717, 740], zh: [639, 717, 746]},
};
type Row = Record<string, any>;
export type Target = {
  id: number; book: number; issue: number; path: string;
  canonical: Row; rules: Row; bookIdentity: Row; chm: Row; effective: Row | null;
  facets: Record<string, Row[]>; summaries: Row[];
  body: {descriptionText: string; descriptionHtml: string} | null;
};

export function summaryCorrection(target: Target, issue: number, proposal: Row): SummaryCorrection {
  const {lang, variant, summaryText} = proposal;
  assert(lang === "en" || lang === "zh");
  assert.equal(variant, selectedSummaryVariant(lang, "effective"));
  const matches = target.summaries.filter(s => s.lang === lang && s.variant === variant);
  assert.equal(matches.length, 1, "require one selected predecessor");
  const before = matches[0]!;
  assert(before.spellId === target.id && before.rulebookId === target.book && before.reviewStatus === "accepted");
  assert(before.sourceKey && before.sourceKind && before.sourceName && before.summaryText);
  assert(typeof summaryText === "string" && summaryText.trim() && !/[<>\r\n]/.test(summaryText) && summaryText !== before.summaryText);
  return {before: before as SummaryCorrection["before"], after: {summaryText,
    sourceKind: "reviewed-summary-correction", sourceName: `DB-English summary review (#${issue})`,
    sourceKey: `summary-review:${issue}:${target.id}:${lang}`}};
}

function readTarget(x: Row, issue: number, path: string): Target {
  const b = x.before, id = x.spellId;
  const canonical = b.canonical ?? b.content, rules = b.rulesCleanSpell ?? b.rules;
  const book = canonical.sourceRulebookId;
  const retained = b.effective ?? b.chm;
  const selection = x.selection ?? x;
  const variant = b.selectedVariant ?? selection.selectedVariant ?? x.selected;
  const name = issue === 715 ? x.retainedName.name : selection.retainedName ?? x.selectedName;
  assert(id === canonical.legacySpellId && rules.id === id && rules.rulebook_id === book && book !== 86);
  assert(variant === retained.variant && name === retained.name && name.trim());
  assert(b.chm.variant === "chm" && b.chm.sourceKey && b.chm.name);
  for (const row of [b.chm, retained]) {
    assert(row.spellId === id && row.lang === "zh" && row.rulebookId === book);
    assert(row.descriptionText === b.chm.descriptionText && row.descriptionHtml === b.chm.descriptionHtml);
  }
  if (b.effective) assert(b.effective.variant === "effective" && b.effective.nameProvenanceJson && b.effective.bodyProvenanceJson);
  else assert.equal(b.effective, null);
  let bookIdentity: Row;
  if (issue === 715) {
    bookIdentity = b.book;
    assert(x.issue === issue && x.accepted === false && x.activated === false && x.retainedName.row === retained.id);
  } else {
    const history = x.history ?? x.historicalMatch ?? selection.historicalMatches.find((h: Row) => h.spellId === id);
    bookIdentity = x.book ?? {abbr: history.rulebookAbbr};
    assert(x.active === false && history.spellId === id && history.rulebookId === book && history.sourceKey === b.chm.sourceKey);
  }
  const body = issue === 715 ? x.proposed : x.bodyStatus === "propose" ? x.body : null;
  if (body) {
    const $ = load(body.descriptionHtml, null, false);
    assert($("*").toArray().every(e => e.type === "tag" && ["p", "b", "i"].includes(e.tagName) && !Object.keys(e.attribs).length));
    assert(body.descriptionText.trim() && $("p").toArray().map(p => $(p).text()).join("\n\n") === body.descriptionText,
      "body text/HTML mismatch");
  }
  const facets = x.facets ?? {
    SpellComponent: b.SpellComponent ?? selection.components,
    SpellListEntry: b.SpellListEntry ?? x.classes ?? selection.lists,
    SpellTaxonomyFacet: b.SpellTaxonomyFacet ?? x.taxonomy ?? selection.facets,
    ...(issue === 726 ? {} : {SpellMechanicFacet: b.SpellMechanicFacet ?? x.mechanics}),
  };
  return {id, book, issue, path, canonical, rules, bookIdentity, chm: b.chm, effective: b.effective, facets,
    summaries: b.I18nSpellSummaryText ?? b.summaries, body};
}

export function readAccepted(root: string) {
  const path = (issue: number) => `term-qa/issue-${issue}/` +
    (issue === 715 ? "candidates.jsonl" : issue === 718 ? "candidates.json" : "evidence.jsonl");
  const baseline = "term-qa/issue-718/before.json";
  const issues = [715, 724, 725, 726] as const;
  const files = bindCommittedInputs(root, revision, [...issues.map(path), path(718), baseline].map(p => join(root, p)));
  const read = (file: string) => files.get(join(root, file))!.toString("utf8").trim();
  const targets: Target[] = [];
  const edits: SummaryCorrection[] = [];
  function addSummaries(issue: keyof typeof summaries, rows: SummaryCorrection[]) {
    for (const lang of ["en", "zh"] as const) {
      const ids = rows.filter(r => r.before.lang === lang).map(r => r.before.spellId);
      assert.deepEqual(ids.sort((a,b) => a-b), summaries[issue][lang], "unaccepted summary selection");
    }
    edits.push(...rows);
  }
  for (const issue of issues) {
    const rows: Row[] = read(path(issue)).split(/\r?\n/).map(line => JSON.parse(line));
    const batch = rows.map(x => readTarget(x, issue, path(issue)));
    assert.deepEqual(batch.filter(t => t.body).map(t => t.id).sort((a,b) => a-b), bodies[issue], "unaccepted body selection");
    targets.push(...batch);
    if (issue !== 715) addSummaries(issue, rows.flatMap((x,i) => x.summaries.map((s: Row) => {
      assert.equal(x.summaryStatus[s.lang], "propose");
      return summaryCorrection(batch[i]!, issue, s);
    })));
  }
  const snapshots = JSON.parse(read(baseline)).spells;
  addSummaries(718, JSON.parse(read(path(718))).map((x: Row) => {
    const {spellId, lang, variant} = x.before;
    const target = targets.find(t => t.id === spellId && t.issue === 715)!;
    assert(x.active === false && x.stableKey === `${spellId}:${lang}:${variant}`);
    const snapshot = snapshots[spellId];
    assert(isDeepStrictEqual(target.canonical, snapshot.content) && isDeepStrictEqual(target.rules, snapshot.rules));
    const {legacyRulebookId, name, abbr, slug} = target.bookIdentity;
    assert(isDeepStrictEqual(snapshot.bookContent, {legacyRulebookId, name, abbr, slug}) &&
      isDeepStrictEqual(snapshot.bookRules, {id: legacyRulebookId, name, abbr, slug}), "summary book mismatch");
    const edit = summaryCorrection(target, 718, {lang, variant, summaryText: x.proposed.summaryText});
    assert(isDeepStrictEqual(edit.before, x.before), "summary baseline differs across reviews");
    return edit;
  }));
  assert.equal(new Set(targets.map(t => t.id)).size, 46);
  return {targets: targets.sort((a,b) => a.id-b.id), edits};
}
