import { describe, expect, it } from "vitest";
import type { PreparedBook } from "~/storage/collections.type";
import { importIds, sameImportTarget, verifiedImport } from "./book-import";

const book: PreparedBook = {
  kind: "prepared",
  id: "test",
  name: "Test",
  selectedClassIds: [2],
  selectedDomainIds: [3],
  entries: [
    { spellId: 5, entryId: "a", state: "used", notes: "first" },
    { spellId: 5, entryId: "b", state: "ok", levelOverride: 4 },
    { spellId: 9, entryId: "c", state: "reserved" },
    { spellId: 9, entryId: "d", state: "ok" },
  ],
};

describe("book import", () => {
  it("checks each ID once and counts skipped copies without losing metadata", () => {
    const parsed = { ...book, invalidEntriesCount: 1 };
    expect(importIds(parsed)).toEqual([5, 9]);
    expect(
      verifiedImport(parsed, { items: [{ id: 5 }], missingIds: [9] }),
    ).toEqual({
      value: { ...parsed, entries: book.entries.slice(0, 2) },
      count: 2,
      skipped: 3,
      missingIds: [9],
    });
  });

  it("keeps verified favorites in file order and reports zero usable IDs", () => {
    const parsed = { spellIds: [5, 9, 2], invalidEntriesCount: 0 };
    expect(
      verifiedImport(parsed, { items: [{ id: 2 }, { id: 5 }], missingIds: [9] })
        .value,
    ).toEqual({ ...parsed, spellIds: [5, 2] });
    expect(
      verifiedImport(parsed, { items: [], missingIds: parsed.spellIds }).count,
    ).toBe(0);
  });

  it("rejects incomplete or contradictory verification", () => {
    const parsed = { spellIds: [5, 9], invalidEntriesCount: 0 };
    for (const missingIds of [[], [5, 9]]) {
      expect(() =>
        verifiedImport(parsed, { items: [{ id: 5 }], missingIds }),
      ).toThrow();
    }
  });

  it("detects same-count changes, preference changes and removed targets", () => {
    expect(sameImportTarget(book, structuredClone(book))).toBe(true);
    expect(sameImportTarget(book, null)).toBe(false);
    expect(sameImportTarget(book, { ...book, selectedDomainIds: [] })).toBe(
      false,
    );
    expect(
      sameImportTarget(book, {
        ...book,
        entries: book.entries.map((e) => ({ ...e, notes: "edited" })),
      }),
    ).toBe(false);
    const favorites = {
      kind: "spellbook" as const,
      id: "a",
      name: "A",
      spellIds: [1],
    };
    expect(sameImportTarget(favorites, { ...favorites, spellIds: [2] })).toBe(
      false,
    );
  });
});
