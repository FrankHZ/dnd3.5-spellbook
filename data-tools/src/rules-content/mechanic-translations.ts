import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { localDataDir } from "../shared/env";
import { MECHANIC_DISPLAY_COVERAGES, MECHANIC_TYPES, type MechanicType } from "./mechanics";

const rawColumns: Record<MechanicType, string> = {
  casting_time: "castingTimeRaw",
  range: "rangeRaw",
  target: "targetRaw",
  effect: "effectRaw",
  area: "areaRaw",
  duration: "durationRaw",
  saving_throw: "savingThrowRaw",
  spell_resistance: "resistanceRaw",
};

type Decision = { rawText: string; zh: string | null; reason: string | null };
type Occurrence = {
  spellId: string;
  bookId: number;
  editionId: number;
  rawText: string | null;
  source: string | null;
  sourceField: string;
  displayCoverage: string;
  normalizedText: string | null;
};

function decisions(field: MechanicType, jsonl: string) {
  const result = new Map<string, Decision>();
  for (const [index, line] of jsonl
    .replace(/\r?\n$/, "")
    .split(/\r?\n/)
    .entries()) {
    const message = `Invalid ${field} decision at line ${index + 1}`;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      throw new Error(message);
    }
    assert(
      row &&
        isDeepStrictEqual(Object.keys(row).sort(), ["mechanicType", "rawText", "reason", "zh"]) &&
        row.mechanicType === field &&
        typeof row.rawText === "string" &&
        /[A-Za-z]/.test(row.rawText) &&
        !result.has(row.rawText),
      message,
    );
    const value = row.zh ?? row.reason;
    assert(
      (row.zh === null || row.reason === null) &&
        typeof value === "string" &&
        value.trim() &&
        value === value.trim() &&
        !/[\p{Cc}\uFFFD]/u.test(value) &&
        (row.zh === null || /\p{Script=Han}/u.test(value)),
      message,
    );
    result.set(row.rawText, row);
  }
  return result;
}

export function checkTranslations(db: DatabaseSync, field: MechanicType, jsonl: string) {
  assert(MECHANIC_TYPES.includes(field), "Unknown mechanic field");
  const input = decisions(field, jsonl);
  // Check both sides of the association, including missing facets and orphans.
  // Keep raw values intact. SQL BINARY order on UTF-8 is Unicode code point order.
  const all = db
    .prepare(
      `
    SELECT s.id AS spellId, s.sourceRulebookId AS bookId, b.editionId,
           s."${rawColumns[field]}" AS source, f.sourceField, f.rawText,
           f.displayCoverage, f.normalizedText
    FROM SpellContent s
    LEFT JOIN RulebookContent b ON b.legacyRulebookId = s.sourceRulebookId
    LEFT JOIN SpellMechanicFacet f ON f.spellId = s.id AND f.mechanicType = ?
    ORDER BY f.rawText COLLATE BINARY, s.id
  `,
    )
    .all(field) as Occurrence[];
  const count = db
    .prepare("SELECT count(*) AS n FROM SpellMechanicFacet WHERE mechanicType = ?")
    .get(field);
  assert(
    count?.n === all.length && new Set(all.map((row) => row.spellId)).size === all.length,
    "Unexpected mechanic associations",
  );
  const groups = new Map<string, Occurrence[]>();
  for (const row of all) {
    assert(
      row.spellId &&
        Number.isInteger(row.editionId) &&
        row.sourceField === field &&
        row.source === row.rawText &&
        MECHANIC_DISPLAY_COVERAGES.some((key) => key === row.displayCoverage),
      "Missing or drifted spell, book or mechanic",
    );
    if (
      !row.rawText ||
      !/[A-Za-z]/.test(row.rawText) ||
      !["partial", "review"].includes(row.displayCoverage)
    )
      continue;
    assert(row.normalizedText === null, "Unexpected normalized text");
    if (!groups.has(row.rawText)) groups.set(row.rawText, []);
    groups.get(row.rawText)!.push(row);
  }
  assert(
    isDeepStrictEqual([...groups.keys()], [...input.keys()]),
    "Missing, unknown, out-of-order or drifted mechanic group",
  );
  const associations = [];
  const byEdition: Record<number, { translated: number; deferred: number }> = {};
  let deferred = 0;
  for (const [rawText, rows] of groups) {
    const { zh, reason } = input.get(rawText)!;
    if (!zh) deferred++;
    for (const { spellId, bookId, editionId, displayCoverage } of rows) {
      const counts = (byEdition[editionId] ??= { translated: 0, deferred: 0 });
      counts[zh ? "translated" : "deferred"]++;
      associations.push({ spellId, bookId, editionId, displayCoverage, rawText, zh, reason });
    }
  }
  return {
    field,
    associations,
    summary: {
      field,
      groups: groups.size,
      deferredGroups: deferred,
      occurrences: associations.length,
      byEdition,
    },
  };
}

function projection(db: DatabaseSync, candidate: ReturnType<typeof checkTranslations>) {
  const expected = candidate.associations
    .filter((row) => row.zh !== null)
    .map(({ spellId, rawText, zh }) => ({ spellId, rawText, zh }));
  const installed = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='SpellMechanicTranslation'")
    .get();
  const rows = installed
    ? db
        .prepare(
          `SELECT spellId, rawText, zh FROM SpellMechanicTranslation
    WHERE mechanicType = ? ORDER BY rawText COLLATE BINARY, spellId`,
        )
        .all(candidate.field)
        .map((row) => ({ ...row }))
    : [];
  const changed = !isDeepStrictEqual(rows, expected);
  assert(!changed || !rows.length, "Existing translation drift");
  return { changed, expected };
}

// Rehearse the accepted projection in synthetic memory only. No persistent
// apply path until a release separately pins decisions and associations.
export function rehearseTranslations(
  db: DatabaseSync,
  accepted: ReturnType<typeof checkTranslations>,
  jsonl: string,
) {
  assert(db.location() === null, "Rehearsal requires an in-memory database");
  db.exec("BEGIN IMMEDIATE");
  try {
    const { field } = accepted;
    assert(isDeepStrictEqual(checkTranslations(db, field, jsonl), accepted), "Candidate changed");
    db.exec(`CREATE TABLE IF NOT EXISTS SpellMechanicTranslation (
      spellId TEXT NOT NULL, mechanicType TEXT NOT NULL, rawText TEXT NOT NULL, zh TEXT NOT NULL,
      PRIMARY KEY (spellId, mechanicType)
    ) WITHOUT ROWID`);
    const { changed, expected } = projection(db, accepted);
    if (changed) {
      const insert = db.prepare(`INSERT INTO SpellMechanicTranslation
        (spellId, mechanicType, rawText, zh) VALUES (?, ?, ?, ?)`);
      for (const row of expected) insert.run(row.spellId, field, row.rawText, row.zh);
      assert(!projection(db, accepted).changed, "Incomplete translation projection");
    }
    db.exec("COMMIT");
    return { changed };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function checkFile(file: string, field: MechanicType, jsonl: string) {
  const resolved = realpathSync(file);
  function requireOffline() {
    for (const suffix of ["-journal", "-wal", "-shm"]) {
      assert(!existsSync(resolved + suffix), "Content database has a SQLite sidecar");
    }
  }
  requireOffline();
  const uri = pathToFileURL(resolved).href + "?mode=ro&immutable=1";
  const db = new DatabaseSync(uri, { readOnly: true });
  try {
    db.exec("PRAGMA query_only = ON");
    assert(db.prepare("PRAGMA query_only").get()?.query_only === 1);
    const candidate = checkTranslations(db, field, jsonl);
    return { ...candidate.summary, changed: projection(db, candidate).changed };
  } finally {
    db.close();
    requireOffline();
  }
}

if (require.main === module) {
  const [field, flag, file, ...rest] = process.argv.slice(2);
  assert(
    field &&
      MECHANIC_TYPES.includes(field as MechanicType) &&
      flag === "--content-db" &&
      file &&
      path.isAbsolute(file) &&
      !rest.length,
    "Usage: rules:content:translations -- <field> --content-db <absolute offline file>",
  );
  const input = path.join(localDataDir(), "mechanic-translations", field + ".jsonl");
  console.log(JSON.stringify(checkFile(file, field as MechanicType, readFileSync(input, "utf8"))));
}
