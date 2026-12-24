import type { SpellItemView } from "@dnd/contracts";
import type { PreparedEntry } from "~/storage/collections.type";

const PREPARED_MIN_LEVEL = 0;
const PREPARED_MAX_LEVEL = 9;

export type PreparedColumns = Map<number, PreparedEntry[]>;

export function isStandardPreparedLevel(level: number): boolean {
  return (
    Number.isInteger(level) &&
    level >= PREPARED_MIN_LEVEL &&
    level <= PREPARED_MAX_LEVEL
  );
}

export function getPreparedSpellIds(entries: PreparedEntry[]): number[] {
  const set = new Set<number>();
  for (const entry of entries) set.add(entry.spellId);
  return Array.from(set);
}

function getEffectivePreparedLevelWithSets(
  entry: PreparedEntry,
  spell: SpellItemView,
  selectedClassSet: Set<number>,
  selectedDomainSet: Set<number>,
): number {
  if (typeof entry.levelOverride === "number") {
    return entry.levelOverride;
  }

  const selectedClassLvls: number[] = [];
  for (const cl of spell.classLevels ?? []) {
    if (selectedClassSet.has(cl.id) && typeof cl.level === "number") {
      selectedClassLvls.push(cl.level);
    }
  }
  const selectedDomainLvls: number[] = [];
  for (const dl of spell.domainLevels ?? []) {
    if (selectedDomainSet.has(dl.id) && typeof dl.level === "number") {
      selectedDomainLvls.push(dl.level);
    }
  }

  const selectedLvls = [...selectedClassLvls, ...selectedDomainLvls];
  const metamagicLevelAdj = (entry.metamagic ?? []).reduce(
    (sum, tag) => sum + (typeof tag.levelAdj === "number" ? tag.levelAdj : 0),
    0,
  );

  if (selectedLvls.length > 0) {
    return Math.min(...selectedLvls) + metamagicLevelAdj;
  }

  // fallback: lowest possible level across all available sources
  const nums: number[] = [];
  for (const cl of spell.classLevels ?? []) {
    if (typeof cl.level === "number") nums.push(cl.level);
  }
  for (const dl of spell.domainLevels ?? []) {
    if (typeof dl.level === "number") nums.push(dl.level);
  }
  if (spell.corrupt?.level != null && typeof spell.corrupt.level === "number") {
    nums.push(spell.corrupt.level);
  }

  return (nums.length ? Math.min(...nums) : 0) + metamagicLevelAdj;
}

export function getEffectivePreparedLevel(
  entry: PreparedEntry,
  spell: SpellItemView,
  selectedClassIds: number[],
  selectedDomainIds: number[],
): number {
  return getEffectivePreparedLevelWithSets(
    entry,
    spell,
    new Set(selectedClassIds),
    new Set(selectedDomainIds),
  );
}

export function buildPreparedColumns({
  entries,
  spellsById,
  selectedClassIds,
  selectedDomainIds,
}: {
  entries: PreparedEntry[];
  spellsById: Map<number, SpellItemView>;
  selectedClassIds: number[];
  selectedDomainIds: number[];
}): PreparedColumns {
  // Keep the standard columns in order, then append exceptions as encountered.
  const cols: PreparedColumns = new Map();
  for (let level = PREPARED_MIN_LEVEL; level <= PREPARED_MAX_LEVEL; level++) {
    cols.set(level, []);
  }
  const selectedClassSet = new Set(selectedClassIds);
  const selectedDomainSet = new Set(selectedDomainIds);

  for (const entry of entries) {
    const spell = spellsById.get(entry.spellId);
    const level = spell
      ? getEffectivePreparedLevelWithSets(
          entry,
          spell,
          selectedClassSet,
          selectedDomainSet,
        )
      : 0;
    const column = cols.get(level);
    if (column) column.push(entry);
    else cols.set(level, [entry]);
  }

  return cols;
}
