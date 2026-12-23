import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import type { PublicationStats, Rulebook } from "@dnd/contracts";
import { describe, expect, it, vi } from "vitest";
import en from "../../../public/locales/en/publications.json";
import zh from "../../../public/locales/zh/publications.json";
import { TooltipProvider } from "~/components/ui/tooltip";
import { PublicationCard } from "./PublicationCard";

// Static rendering omits portals. Keep the real trigger and inspect the panel separately.
vi.mock("~/components/ui/tooltip", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/components/ui/tooltip")>()),
  TooltipContent: ({ children }: { children: ReactNode }) =>
    createElement("aside", null, children),
}));

const book: Rulebook = {
  id: 6,
  name: "Player's Handbook",
  abbr: "PH",
  slug: "players-handbook",
  edition: {
    id: 1,
    name: "Core (3.5)",
    slug: "core-35",
    system: "DnD 3.5",
    core: true,
  },
};
const known: PublicationStats = {
  rulebookId: 6,
  siteSpellCount: 1001,
  classSources: {
    coverage: "bounded-candidates",
    inventoryComplete: false,
    handoffRevision: "private-revision",
    excludedCandidateCount: 1,
    uncertainCandidateCount: 1,
    supported: [
      {
        classId: 1,
        variantId: 11,
        name: "First",
        slug: "first",
        prestige: false,
        listKind: "spells",
        relation: "class-entry",
        i18n: { lang: "zh", name: "首个职业" },
      },
      {
        classId: 2,
        variantId: 12,
        name: "Martial",
        slug: "martial",
        prestige: false,
        listKind: "maneuvers",
        relation: "class-entry",
      },
      {
        classId: 3,
        variantId: 13,
        name: "Infuser",
        slug: "infuser",
        prestige: true,
        listKind: "infusions",
        relation: "variant",
      },
      {
        classId: 4,
        variantId: 14,
        name: "Fourth hidden class",
        slug: "fourth",
        prestige: false,
        listKind: "spells",
        relation: "class-entry",
      },
    ],
  },
};

async function render(
  stats: PublicationStats | undefined,
  lang: "en" | "zh" = "en",
  options: {
    book?: Rulebook;
    withEnglish?: boolean;
  } = {},
) {
  const i18n = createInstance();
  await i18n.init({
    lng: lang,
    resources: { en: { publications: en }, zh: { publications: zh } },
    defaultNS: "publications",
    keySeparator: false,
    interpolation: { escapeValue: false },
  });
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(
        TooltipProvider,
        null,
        createElement(PublicationCard, {
          rulebook: options.book ?? book,
          displayName: lang === "zh" ? "玩家手册" : "Player's Handbook",
          lang,
          classNamesWithEnglish: options.withEnglish ?? false,
          selected: true,
          stats,
          onCheckedChange: () => {},
        }),
      ),
    ),
  );
}

describe("publication card", () => {
  it("omits raw edition labels in both languages", async () => {
    for (const lang of ["en", "zh"] as const) {
      expect(await render(known, lang)).not.toContain(book.edition.name);
    }
  });

  it("shows counts on the card and keeps class names and types in the floating panel", async () => {
    const html = await render(known);
    expect(html).toContain("1,001");
    expect(html).toContain("entries on this site");
    const [preview, panel] = html.split("<aside>");
    expect(preview).toContain(">4</span>");
    expect(preview).toContain("4 confirmed classes");
    expect(preview).not.toContain("First");
    expect(preview).not.toContain("Maneuvers");
    expect(panel).toContain("First");
    expect(preview).not.toContain("Fourth hidden class");
    expect(preview).not.toContain("Confirmed classes");
    expect(preview).toContain('aria-expanded="false"');
    expect(panel).toContain("Confirmed classes (partial)");
    expect(panel).toContain("Maneuvers");
    expect(panel).toContain("Infusions");
    expect(panel).toContain("Prestige");
    expect(panel).toContain("Fourth hidden class");
    expect(html).toContain('id="publication-rulebook-6"');
    expect(html).not.toContain("private-revision");
    expect(html).not.toContain("bounded-candidates");
    expect(await render({ ...known, siteSpellCount: 1 })).toContain(
      "entry on this site",
    );
  });

  it("labels a single confirmed class without showing its name on the card", async () => {
    const html = await render({
      ...known,
      classSources: {
        ...known.classSources,
        supported: known.classSources.supported.slice(0, 1),
      },
    });
    const [card, panel] = html.split("<aside>");
    expect(card).toContain("View 1 confirmed class for");
    expect(card).not.toContain("First");
    expect(panel).toContain("First");
  });

  it("keeps counts when an older response omits class evidence", async () => {
    const legacy = { ...known };
    Reflect.deleteProperty(legacy, "classSources");
    const html = await render(legacy);
    expect(html).toContain("1,001");
    expect(html).not.toContain("aria-expanded");
  });

  it("distinguishes a true zero site spell count from unknown or excluded-only class sources", async () => {
    for (const coverage of ["unknown", "bounded-candidates"] as const) {
      const html = await render({
        ...known,
        siteSpellCount: 0,
        classSources: { ...known.classSources, coverage, supported: [] },
      });
      expect(html).not.toContain("aria-expanded");
      expect(html).toContain(">0</span>");
      expect(html).not.toContain("0 classes");
      expect(html).not.toContain("Class sources not yet confirmed");
    }
  });

  it("keeps selection available without inventing counts when stats are absent", async () => {
    const html = await render(undefined);
    expect(html).toContain("—");
    expect(html).toContain("entries on this site");
    expect(html).not.toContain(">0</span>");
    expect(html).not.toContain("aria-expanded");
    expect(html).toContain('aria-checked="true"');
  });

  it("uses Chinese display names and localized type labels with English fallback", async () => {
    const html = await render(known, "zh");
    expect(html.split("<aside>")[0]).not.toContain("首个职业");
    expect(html).toContain("已确认 4 个职业");
    expect(html).toContain("首个职业");
    expect(html).toContain("Martial");
    expect(html).toContain("武技");
    expect(html).toContain("注能");
    expect(html).toContain("进阶");
    expect(html).toContain("本站收录条目");
    expect(html).not.toContain("清单尚不完整");
    expect(html).toContain("部分已确认职业");
    expect(await render(known, "zh", { withEnglish: true })).toContain(
      "首个职业 - First",
    );
  });

  it("uses only accepted cover metadata and supplies a normal layout when it is missing", async () => {
    const image = "https://example.invalid/accepted-cover.jpg";
    expect(
      await render(known, "en", {
        book: {
          ...book,
          publicationImage: image,
          publicationReviewStatus: "accepted",
        },
      }),
    ).toContain(image);
    expect(
      await render(known, "en", {
        book: {
          ...book,
          publicationImage: image,
          publicationReviewStatus: "review",
        },
      }),
    ).not.toContain(image);
    expect(await render(known)).not.toContain("<img");
  });
});
