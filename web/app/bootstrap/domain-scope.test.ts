import { describe, expect, it } from "vitest";
import type { PublicationStats } from "@dnd/contracts";
import { domainScope } from "./source-scope";

const domain = (id: number) => ({ id, name: "Shared", slug: String(id) });
function available(rulebookIds: number[], ids = [7, 16, 19]) {
  return { rulebookIds, items: ids.map(domain) };
}
function book(rulebookId: number, ids: number[]): PublicationStats {
  return {
    rulebookId,
    siteSpellCount: 0,
    classSources: {
      coverage: "unknown",
      inventoryComplete: false,
      supported: [],
      handoffRevision: null,
      excludedCandidateCount: 0,
      uncertainCandidateCount: 0,
    },
    domainSources: {
      coverage: "bounded-candidates",
      inventoryComplete: false,
      supported: ids.map((domainId) => ({ ...domain(domainId), domainId })),
    },
  };
}
const stats = [book(4, [7, 16]), book(6, [16, 97, 20])];

describe("domain sources", () => {
  it.each([
    [4, [7, 16, 19]],
    [6, [16, 19]],
    [8, [19]],
  ] as const)(
    "uses effective book %i without adding unavailable domains",
    (id, expected) => {
      const data = available([id]);
      expect([...domainScope(data, false, stats).candidates]).toEqual([
        7, 16, 19,
      ]);
      const { candidates, unknown } = domainScope(data, true, stats);
      expect([...candidates]).toEqual(expected);
      expect([...unknown]).toEqual([19]);
    },
  );
  it("exempts exactly the 22 PHB identities, even with identical names", () => {
    const core = Array.from({ length: 22 }, (_, i) => 97 + i);
    const ids = [96, ...core, 119];
    expect([
      ...domainScope(available([6], ids), true, [book(4, ids)]).candidates,
    ]).toEqual(core);
  });
  it("keeps residual lists without positive evidence and tolerates absent statistics", () => {
    const partial = book(4, [7]);
    delete partial.domainSources;
    for (const evidence of [undefined, [partial]]) {
      const result = domainScope(available([300], [7, 97]), true, evidence);
      expect([...result.candidates]).toEqual([7, 97]);
      expect([...result.unknown]).toEqual([7]);
    }
    expect(domainScope(undefined, true, stats).candidates.size).toBe(0);
    expect(domainScope(available([], []), true, stats).candidates.size).toBe(0);
  });
});
