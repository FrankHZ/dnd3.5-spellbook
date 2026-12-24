import type { SpellBook } from "~/storage/collections.type";
import { normalizePreparedEntries } from "~/storage/prepared-normalize";
import type { PreparedCollectionImportParsed } from "./prepared/prepared-json-export";
import type { SpellIdBookImportParsed } from "./spell-id/spell-id-json";

type Parsed = PreparedCollectionImportParsed | SpellIdBookImportParsed;

export function importIds(parsed: Parsed) {
  return "entries" in parsed
    ? [...new Set(parsed.entries.map((entry) => entry.spellId))]
    : parsed.spellIds;
}

export function verifiedImport(
  parsed: Parsed,
  batch: { items: { id: number }[]; missingIds: number[] },
) {
  const found = new Set(batch.items.map((item) => item.id));
  const missing = new Set(batch.missingIds);
  // Every requested ID must have exactly one verdict before any replacement.
  if (importIds(parsed).some((id) => found.has(id) === missing.has(id))) {
    throw new Error("Inconsistent spell verification");
  }
  const value =
    "entries" in parsed
      ? {
          ...parsed,
          entries: parsed.entries.filter((entry) => found.has(entry.spellId)),
        }
      : { ...parsed, spellIds: parsed.spellIds.filter((id) => found.has(id)) };
  const count =
    "entries" in value ? value.entries.length : value.spellIds.length;
  const total =
    "entries" in parsed ? parsed.entries.length : parsed.spellIds.length;
  return {
    value,
    count,
    skipped: total - count + parsed.invalidEntriesCount,
    missingIds: [...missing].sort((a, b) => a - b),
  };
}

export function sameImportTarget(
  original: SpellBook,
  current: SpellBook | null,
) {
  if (!current || original.id !== current.id || original.kind !== current.kind)
    return false;
  if (original === current) return true;
  // Compare in storage order, including per-copy edits and resolution preferences.
  const content = (book: SpellBook) =>
    book.kind === "prepared"
      ? [
          normalizePreparedEntries(book.entries, book.id),
          book.selectedClassIds,
          book.selectedDomainIds,
        ]
      : book.spellIds;
  return JSON.stringify(content(original)) === JSON.stringify(content(current));
}
