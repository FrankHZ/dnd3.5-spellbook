import assert from "node:assert/strict";
import {isDeepStrictEqual} from "node:util";
import type Database from "better-sqlite3";
import {normalizeRulesContent} from "../rules-content/normalize";
import {requireAcceptedOverlayAfterRows, type AcceptedOverlayInput} from "../dice-intake/accepted-overlay";
import type {OverlayRow} from "../dice-intake/effective-writer";
import {authenticateSaveCorrections} from "../save-qa/corrections";
import {readAccepted, revision, type Target} from "./evidence";

type Row = Record<string, any>;
const noteKey = "crossBookDbEnglish";

export function overlayRow(t: Target): OverlayRow {
  const {id, book, chm, effective, issue, path, body} = t;
  assert(body);
  const common = {schemaVersion: 1, acceptedRevision: revision, targetId: id, language: "zh"};
  const reference = `chm-reference:${id}`;
  const nameProvenanceJson = effective ? effective.nameProvenanceJson : JSON.stringify({
    ...common, field: "name", origin: {kind: "chm", sourceKey: reference},
    input: {revision, path, targetId: id, field: "chinese.name"},
    evidence: {table: "I18nSpellText", id: chm.id, spellId: id, lang: "zh", variant: "chm",
      sourceKey: reference, originalSourceKey: chm.sourceKey, reviewed: false},
  });
  // The reviewed Chinese field is authored in this batch. Its key identifies
  // the DB-English review without borrowing a dice or original-book authority.
  const sourceKey = `db-english:${issue}:${id}:body`;
  const input = {revision, path, targetId: id, field: "descriptionHtml", sourceKey};
  const bodyProvenanceJson = JSON.stringify({...common, field: "body", origin: {kind: "native", sourceKey}, input,
    evidence: {...input, issue, kind: "DB-English", scope: "whole-body", rulebookId: book,
      fields: ["descriptionText", "descriptionHtml"], originalBookVerified: false}});
  return {spellId: id, rulebookId: book, name: (effective ?? chm).name, nameProvenanceJson, bodyProvenanceJson,
    descriptionText: body.descriptionText, descriptionHtml: body.descriptionHtml,
    sourceKey: effective?.sourceKey ?? null, action: effective ? "update" : "insert"};
}

function requireRows(actual: Row[], expected: Row[], label: string) {
  const ordered = (rows: Row[]) => [...rows].sort((a,b) => a.id.localeCompare(b.id));
  assert(isDeepStrictEqual(ordered(actual), ordered(expected)), label);
}

function verifyTargets(db: Database.Database, rules: Database.Database, targets: Target[], edited: Set<string>) {
  const {readLegacySpells} = require("../rules-content/cli") as typeof import("../rules-content/cli");
  const legacy = readLegacySpells(rules, null, targets.map(t => t.id));
  const normalized = normalizeRulesContent({rulebooks: [], ...legacy});
  assert.equal(normalized.spells.length, targets.length);
  const related = {
    SpellAppearance: normalized.appearances, SpellListEntry: normalized.listEntries,
    SpellMechanicFacet: normalized.mechanicFacets, SpellTaxonomyFacet: normalized.taxonomyFacets,
    SpellComponent: normalized.components.map(r => ({...r, present: Number(r.present)})),
  };
  for (const t of targets) {
    const {id, book, canonical, chm, effective} = t;
    const rulebook = rules.prepare("SELECT id AS legacyRulebookId, dnd_edition_id AS editionId, name, abbr, slug FROM dnd_rulebook WHERE id=?").get(book) as Row;
    const contentBook = db.prepare("SELECT legacyRulebookId, editionId, name, abbr, slug FROM RulebookContent WHERE legacyRulebookId=?").get(book);
    assert(isDeepStrictEqual(rulebook, contentBook) && t.bookIdentity.abbr &&
      Object.entries(t.bookIdentity).every(([key, value]) => rulebook[key] === value), `book identity drift: ${id}`);
    assert(isDeepStrictEqual(rules.prepare("SELECT * FROM dnd_spell WHERE id=?").get(id), t.rules), `rules drift: ${id}`);
    assert(isDeepStrictEqual(db.prepare("SELECT * FROM SpellContent WHERE legacySpellId=?").get(id), canonical), `canonical drift: ${id}`);
    const spell = normalized.spells.find(s => s.legacySpellId === id)!;
    assert(isDeepStrictEqual({...spell, verified: Number(spell.verified)}, canonical), `rules/content mismatch: ${id}`);
    // #726 records casting fields, but no separate mechanic rows. Regenerate
    // all facets from verified rules, including source relationships.
    for (const [table, rows] of Object.entries(related)) {
      const actual = db.prepare(`SELECT * FROM ${table} WHERE spellId=?`).all(canonical.id) as Row[];
      requireRows(actual, rows.filter(r => r.spellId === canonical.id), `${table} rules drift: ${id}`);
      if (t.facets[table]) requireRows(actual, t.facets[table], `${table} review drift: ${id}`);
    }
    assert(!db.prepare("SELECT 1 FROM I18nSpellNameAlias WHERE spellId=?").get(id), `unexpected alias: ${id}`);
    const texts = db.prepare("SELECT * FROM I18nSpellText WHERE spellId=?").all(id) as Row[];
    // The shared owner verifies complete writable predecessors or exact after.
    requireRows(texts.filter(r => !t.body || r.lang !== "zh" || r.variant !== "effective"),
      !t.body && effective ? [chm, effective] : [chm], `CHM or fallback drift: ${id}`);
    const summaries = db.prepare("SELECT * FROM I18nSpellSummaryText WHERE spellId=?").all(id) as Row[];
    const untouched = (r: Row) => !edited.has(r.id);
    requireRows(summaries.filter(untouched), t.summaries.filter(untouched), `other summary drift: ${id}`);
  }
}

export function authenticateCrossBook(root: string, rules: Database.Database): AcceptedOverlayInput {
  const {targets, edits} = readAccepted(root);
  const writable = targets.filter(t => t.body);
  const prior = authenticateSaveCorrections(root, rules);
  const edited = new Set(edits.map(e => e.before.id));
  return {
    rows: writable.map(overlayRow), summaries: edits, noteKey,
    note: {schema: "cross-book-db-english.v1", acceptedRevision: revision, issue: 730,
      bodies: writable.map(t => t.id), summaries: edits.map(e => e.after.sourceKey),
      authority: "DB-English", activation: false},
    verifyTargets(db) {
      prior.verifyTargets(db);
      requireAcceptedOverlayAfterRows(db, prior);
      verifyTargets(db, rules, targets, edited);
    },
    correction: {
      before: writable.map(t => t.effective),
      verifyPriorAnnotations(db, meta) {
        const previous = structuredClone(meta) as Row;
        assert(isDeepStrictEqual(previous.overlays?.[prior.noteKey], prior.note), "missing completed saving correction");
        delete previous.overlays[prior.noteKey];
        prior.correction!.verifyPriorAnnotations(db, previous);
      },
    },
  };
}
