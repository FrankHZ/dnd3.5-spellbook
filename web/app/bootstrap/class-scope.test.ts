import { describe, expect, it } from "vitest";
import type { PublicationStats, ClassListResponse } from "@dnd/contracts";
import { classScope } from "./source-scope";

function available(rulebookIds = [86], ids = [1, 16, 99]): ClassListResponse {
  return {
    includePrestige: ids.includes(99),
    rulebookIds,
    items: ids.map((id) => ({
      id,
      name: "Wizard",
      slug: String(id),
      prestige: id === 99,
    })),
  };
}

function book(rulebookId: number, ids: number[]): PublicationStats {
  return {
    rulebookId,
    siteSpellCount: 0,
    classSources: {
      coverage: "bounded-candidates",
      handoffRevision: "test",
      inventoryComplete: false,
      excludedCandidateCount: 1,
      uncertainCandidateCount: 1,
      supported: ids.map((classId) => ({
        classId,
        name: "Wizard",
        slug: String(classId),
        variantId: rulebookId,
        prestige: false,
        listKind: "spells",
        relation: "class-entry",
      })),
    },
  };
}
const sources = [book(55, [16]), book(75, [16]), book(86, [101])];

describe("class source scope", () => {
  it("switches modes using the same availability without adding source-only lists", () => {
    const sc = available();
    expect([...classScope(sc, false, sources).candidates]).toEqual([1, 16, 99]);
    expect([...classScope(sc, true, sources).candidates]).toEqual([1, 99]);
    expect([...classScope(sc, false, sources).unknown]).toEqual([]);
    expect([...classScope(sc, true, sources).unknown]).toEqual([99]);
  });
  it.each([55, 75])(
    "accepts Warmage with source %i and respects prestige exclusions",
    (id) => {
      expect([
        ...classScope(available([86, id], [1, 16]), true, sources).candidates,
      ]).toEqual([1, 16]);
    },
  );
  it("exempts only PHB IDs regardless of identical names", () => {
    const core = Array.from({ length: 11 }, (_, i) => i + 1);
    expect([
      ...classScope(available([86], [...core, 16]), true, [
        book(4, [...core, 16]),
      ]).candidates,
    ]).toEqual(core);
  });
  it("retains uncovered 3.0 identities and supports missing stats", () => {
    expect([
      ...classScope(available([300], [99]), true, sources).unknown,
    ]).toEqual([99]);
    expect([...classScope(available(), true).unknown]).toEqual([16, 99]);
    expect([
      ...classScope(available([], []), true, sources).candidates,
    ]).toEqual([]);
  });
});
