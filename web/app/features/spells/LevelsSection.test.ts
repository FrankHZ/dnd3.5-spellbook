import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  PublicationStats,
  Rulebook,
  SpellDetailView,
} from "@dnd/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "~/components/ui/tooltip";
import LevelsSection from "./LevelsSection";

let mockStats: PublicationStats[] | undefined = [];
let mockRulebooks: Rulebook[] | undefined = [];

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { name?: string }) =>
      opts?.name ? `${key}:${opts.name}` : key,
  }),
}));

vi.mock("~/i18n/hooks/useMetaNames", () => ({
  useMetaNames: () => ({
    metaName: (_kind: string, item: { name: string }) => item.name,
  }),
}));

vi.mock("~/i18n/hooks/useRulebookDisplay", () => ({
  useRulebookDisplay: () => ({
    rulebookDisplay: (rb: Rulebook) => ({
      abbr: rb.abbr,
      name: rb.name,
      sourceAbbr: rb.abbr,
      sourceName: rb.name,
    }),
  }),
}));

vi.mock("~/bootstrap/useBootstrap", () => ({
  useBootstrap: () => ({
    rulebooks: { data: mockRulebooks ? { items: mockRulebooks } : undefined },
  }),
}));

vi.mock("~/bootstrap/usePublicationStats", () => ({
  usePublicationStats: () => ({
    data: mockStats ? { items: mockStats } : undefined,
  }),
}));

const baseSpell = {
  id: 100,
  name: "Fireball",
  classLevels: [
    { id: 11, slug: "sorcerer-wizard", name: "Sorcerer/Wizard", prestige: false, level: 3 },
    { id: 30, slug: "warmage", name: "Warmage", prestige: false, level: 3 },
    { id: 55, slug: "unknown-class", name: "Unknown Mage", prestige: true, level: 3 },
  ],
  domainLevels: [
    { id: 40, slug: "storm", name: "Storm", level: 3 },
    { id: 41, slug: "mystery", name: "Mystery", level: 3 },
  ],
} as unknown as SpellDetailView;

describe("LevelsSection", () => {
  beforeEach(() => {
    mockRulebooks = [
      {
        id: 10,
        abbr: "CArc",
        name: "Complete Arcane",
        slug: "carc",
        publicationDisplayOrder: 10,
        edition: { id: 1, name: "3.5", system: "dnd", slug: "3.5", core: true },
      },
      {
        id: 20,
        abbr: "SC",
        name: "Spell Compendium",
        slug: "sc",
        publicationDisplayOrder: 20,
        edition: { id: 1, name: "3.5", system: "dnd", slug: "3.5", core: true },
      },
    ];
    mockStats = [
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
              classId: 11,
              variantId: 1,
              name: "Sorcerer/Wizard",
              slug: "sorcerer-wizard",
              prestige: false,
              listKind: "spells",
              relation: "class-entry",
            },
            {
              classId: 30,
              variantId: 2,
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
        rulebookId: 20,
        siteSpellCount: 900,
        domainSources: {
          coverage: "bounded-candidates",
          inventoryComplete: false,
          supported: [{ domainId: 40, name: "Storm", slug: "storm" }],
        },
        classSources: {
          coverage: "unknown",
          inventoryComplete: false,
          handoffRevision: null,
          excludedCandidateCount: 0,
          uncertainCandidateCount: 0,
          supported: [],
        },
      },
    ];
  });

  it("renders dotted source triggers only for mapped non-core classes and mapped domains", () => {
    const html = renderToStaticMarkup(
      createElement(TooltipProvider, {
        children: createElement(LevelsSection, { spell: baseSpell }),
      }),
    );

    // Mapped non-core class and mapped domain get dotted source buttons.
    expect(html).toContain('aria-label="levels.source-trigger-label:Warmage"');
    expect(html).toContain('aria-label="levels.source-trigger-label:Storm"');
    expect(html).toContain("decoration-dotted");

    // PHB core class and unmapped class/domain stay plain text without triggers.
    expect(html).not.toContain("levels.source-trigger-label:Sorcerer/Wizard");
    expect(html).not.toContain("levels.source-trigger-label:Unknown Mage");
    expect(html).not.toContain("levels.source-trigger-label:Mystery");

    // Middot separators and prestige marker are present.
    expect(html).toContain("·");
    expect(html).toContain("(P)");
  });

  it("degrades cleanly to plain text when publication stats are unavailable", () => {
    mockStats = undefined;

    const html = renderToStaticMarkup(
      createElement(TooltipProvider, {
        children: createElement(LevelsSection, { spell: baseSpell }),
      }),
    );

    expect(html).toContain("Sorcerer/Wizard");
    expect(html).toContain("Warmage");
    expect(html).toContain("Storm");
    expect(html).not.toContain("decoration-dotted");
    expect(html).not.toContain("levels.source-trigger-label");
  });
});
