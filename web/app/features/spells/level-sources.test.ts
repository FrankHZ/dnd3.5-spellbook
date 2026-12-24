import type { PublicationStats, Rulebook } from "@dnd/contracts";
import { describe, expect, it } from "vitest";
import { buildLevelSourceIndex } from "./level-sources";

function makeRulebook(
  id: number,
  abbr: string,
  name: string,
  displayOrder: number,
): Rulebook {
  return {
    id,
    abbr,
    name,
    slug: abbr.toLowerCase(),
    publicationDisplayOrder: displayOrder,
    edition: { id: 1, name: "3.5", system: "dnd", slug: "3.5", core: true },
  };
}

describe("buildLevelSourceIndex", () => {
  const phb = makeRulebook(1, "PHB", "Player's Handbook", 1);
  const carc = makeRulebook(10, "CArc", "Complete Arcane", 10);
  const sc = makeRulebook(20, "SC", "Spell Compendium", 20);
  const cdiv = makeRulebook(15, "CDiv", "Complete Divine", 15);
  const rulebooks = [sc, carc, phb, cdiv];

  it("maps non-core class and domain sources in deterministic order while excluding PHB core classes", () => {
    const stats: PublicationStats[] = [
      {
        rulebookId: 1,
        siteSpellCount: 500,
        domainSources: {
          coverage: "bounded-candidates",
          inventoryComplete: false,
          supported: [{ domainId: 3, name: "Fire", slug: "fire" }],
        },
        classSources: {
          coverage: "bounded-candidates",
          inventoryComplete: false,
          handoffRevision: "rev-1",
          excludedCandidateCount: 0,
          uncertainCandidateCount: 0,
          supported: [
            {
              classId: 11,
              variantId: 110,
              name: "Wizard/Sorcerer",
              slug: "sorcerer-wizard",
              prestige: false,
              listKind: "spells",
              relation: "class-entry",
            },
          ],
        },
      },
      {
        rulebookId: 20,
        siteSpellCount: 1000,
        domainSources: {
          coverage: "bounded-candidates",
          inventoryComplete: false,
          supported: [
            { domainId: 3, name: "Fire", slug: "fire" },
            { domainId: 40, name: "Storm", slug: "storm" },
          ],
        },
        classSources: {
          coverage: "bounded-candidates",
          inventoryComplete: false,
          handoffRevision: "rev-1",
          excludedCandidateCount: 0,
          uncertainCandidateCount: 0,
          supported: [
            {
              classId: 30,
              variantId: 302,
              name: "Warmage",
              slug: "warmage",
              prestige: false,
              listKind: "spells",
              relation: "reprint",
            },
          ],
        },
      },
      {
        rulebookId: 10,
        siteSpellCount: 120,
        classSources: {
          coverage: "bounded-candidates",
          inventoryComplete: false,
          handoffRevision: "rev-1",
          excludedCandidateCount: 0,
          uncertainCandidateCount: 0,
          supported: [
            {
              classId: 30,
              variantId: 300,
              name: "Warmage",
              slug: "warmage",
              prestige: false,
              listKind: "spells",
              relation: "variant",
            },
            {
              classId: 30,
              variantId: 301,
              name: "Warmage",
              slug: "warmage",
              prestige: false,
              listKind: "spells",
              relation: "class-entry",
            },
          ],
        },
      },
      {
        rulebookId: 15,
        siteSpellCount: 80,
        classSources: {
          coverage: "unknown",
          inventoryComplete: false,
          handoffRevision: null,
          excludedCandidateCount: 0,
          uncertainCandidateCount: 0,
          supported: [
            {
              classId: 99,
              variantId: 990,
              name: "Ignored",
              slug: "ignored",
              prestige: false,
              listKind: "spells",
              relation: "class-entry",
            },
          ],
        },
      },
    ];

    const index = buildLevelSourceIndex(stats, rulebooks);

    // Core PHB class 11 stays unannotated.
    expect(index.classes.get(11)).toBeUndefined();
    // Unknown coverage is ignored.
    expect(index.classes.get(99)).toBeUndefined();

    // Non-core class deduplicates same-book rows keeping class-entry over variant,
    // and places class-entry before reprint.
    expect(index.classes.get(30)).toEqual([
      { rulebook: carc, relation: "class-entry" },
      { rulebook: sc, relation: "reprint" },
    ]);

    // Domain sources sort by publicationDisplayOrder (PHB before SC).
    expect(index.domains.get(3)).toEqual([
      { rulebook: phb },
      { rulebook: sc },
    ]);
    expect(index.domains.get(40)).toEqual([{ rulebook: sc }]);
  });

  it("returns empty maps when stats or rulebooks are absent", () => {
    expect(buildLevelSourceIndex(undefined, rulebooks)).toEqual({
      classes: new Map(),
      domains: new Map(),
    });
    expect(buildLevelSourceIndex([], undefined)).toEqual({
      classes: new Map(),
      domains: new Map(),
    });
  });
});
