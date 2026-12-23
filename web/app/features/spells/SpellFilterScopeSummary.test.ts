import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import {
  SpellFilterScopeSummary,
  buildSpellFilterScopeSummaryItems,
} from "./SpellFilterScopeSummary";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => en[key as keyof typeof en] ?? key,
  }),
}));

const en = {
  "labels.classes": "Classes",
  "labels.components": "Components",
  "labels.domains": "Domains",
  "labels.filters": "Showing",
  "labels.level": "Level",
  "labels.mechanics": "Mechanics",
  "labels.rulebooks": "Rulebooks",
  "labels.taxonomy": "Taxonomy",
  "rulebooks.publications-link": "Publications",
  "rulebooks.settings-prefix": " (",
  "rulebooks.settings-suffix": ")",
};

function t(key: string, options?: { count?: number; ns: "spell-scope" }) {
  const template = en[key as keyof typeof en] ?? key;
  return options?.count
    ? template.replace("{{count}}", String(options.count))
    : template;
}

describe("buildSpellFilterScopeSummaryItems", () => {
  it("omits inactive and default scope items", () => {
    const items = buildSpellFilterScopeSummaryItems({
      classCount: 0,
      domainCount: 0,
      level: null,
      rulebookCount: 0,
      taxonomyFilterCount: 0,
      nullLevelMode: "required",
      t,
    });

    expect(items).toEqual([]);
  });

  it("summarizes active filters with compact counts", () => {
    const items = buildSpellFilterScopeSummaryItems({
      classCount: 2,
      domainCount: 3,
      level: "all",
      rulebookCount: 3,
      taxonomyFilterCount: 4,
      componentFilterCount: 2,
      mechanicFilterCount: 5,
      nullLevelMode: "any",
      t,
    });

    expect(items.map((item) => [item.key, item.value, item.isActive])).toEqual([
      ["classes", "2", true],
      ["domains", "3", true],
      ["taxonomy", "4", true],
      ["components", "2", true],
      ["mechanics", "5", true],
      ["rulebooks", "3", true],
    ]);
  });

  it("only shows concrete level filters", () => {
    const anyLevel = buildSpellFilterScopeSummaryItems({
      classCount: 0,
      domainCount: 0,
      level: null,
      rulebookCount: 0,
      taxonomyFilterCount: 0,
      nullLevelMode: "any",
      t,
    }).find((item) => item.key === "level");
    const concreteLevel = buildSpellFilterScopeSummaryItems({
      classCount: 0,
      domainCount: 0,
      level: 3,
      rulebookCount: 0,
      taxonomyFilterCount: 0,
      nullLevelMode: "any",
      t,
    }).find((item) => item.key === "level");

    expect(anyLevel).toBeUndefined();
    expect(concreteLevel).toMatchObject({ value: "3", isActive: true });
  });

  it("displays resolved class and domain names for small selections and compacts larger ones", () => {
    const items = buildSpellFilterScopeSummaryItems({
      classCount: 1,
      classLabels: ["Wizard"],
      domainCount: 3,
      domainLabels: ["Fire", "Sun", "War"],
      level: 3,
      rulebookCount: 2,
      nullLevelMode: "required",
      t,
    });

    expect(items.map((item) => [item.key, item.value])).toEqual([
      ["classes", "Wizard"],
      ["domains", "Fire, Sun +1"],
      ["level", "3"],
      ["rulebooks", "2"],
    ]);
  });

  it("renders scope items as a wrapping typographic strip without nested badges or truncation", () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        {},
        createElement(SpellFilterScopeSummary, {
          classCount: 3,
          classLabels: ["Runescarred Berserker", "Telflammar Shadowlord"],
          domainCount: 0,
          level: 3,
          rulebookCount: 2,
          nullLevelMode: "required",
        }),
      ),
    );

    expect(html).not.toContain('data-slot="badge"');
    expect(html).not.toContain("truncate");
    expect(html).toContain("[overflow-wrap:anywhere]");
    expect(html).toContain("Runescarred Berserker, Telflammar Shadowlord +1");
    expect(html).toContain("Publications");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("\u2060·");
  });
});
