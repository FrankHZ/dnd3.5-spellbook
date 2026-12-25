import { test as base, expect } from "@playwright/test";
import type { SpellDetailView } from "@dnd/contracts";
import { fileURLToPath } from "node:url";

const origin = "https://spellbook.test";
const edition = {
  id: 1,
  slug: "sample",
  name: "Sample",
  system: "3.5",
  core: true,
};
const book = {
  id: 4,
  slug: "atlas",
  abbr: "AT",
  name: "Amber Atlas",
  edition,
  publicationCategory: "core" as const,
};
const caster = { id: 7, slug: "weaver", name: "Weaver", prestige: false };
export const spell: SpellDetailView = {
  id: 42,
  slug: "opal",
  name: "Opal Ray",
  rulebook: book,
  page: 73,
  school: { id: 9, name: "Prism", slug: "prism" },
  subSchool: null,
  descriptors: [],
  classLevels: [{ ...caster, level: 2, extra: "" }],
  domainLevels: [],
  components: {
    V: true,
    S: false,
    M: false,
    AF: false,
    DF: false,
    XP: false,
    metabreath: false,
    truename: false,
    corrupt: false,
  },
  casting: {
    castingTime: "Seven beats, plus one beat for each silver bell in the circle (see text)",
    range: "37 feet",
    duration: "3 rounds",
    mechanics: {
      castingTime: {
        category: "special",
        amount: null,
        unit: null,
        flags: {},
        normalizedText: null,
        displayCoverage: "review",
        translationZh: {
          rawText: "Seven beats, plus one beat for each silver bell in the circle (see text)",
          text: "7拍，圈内每有一枚银铃就额外增加1拍（见正文）",
        },
      },
      range: {
        category: "fixed",
        amount: 37,
        unit: "ft",
        flags: {},
        normalizedText: "37 feet",
        displayCoverage: "complete",
      },
      duration: {
        category: "rounds",
        amount: 3,
        unit: "round",
        flags: {},
        normalizedText: null,
        displayCoverage: "partial",
        dismissible: true,
      },
    },
  },
  added: "2020-01-01T00:00:00Z",
  verified: { verified: false },
  description: {
    text: "Gem effect",
    html: "<table><thead><tr><th>Gem</th><th>Effect</th></tr></thead><tbody><tr><td>Ruby</td><td>Glow</td></tr></tbody></table>",
  },
  i18n: { lang: "zh", name: "欧泊射线" },
};

const empty = { mode: "any", buckets: [] };
const responses = new Map<string, unknown>([
  ["GET /api/rulebooks/editions", { items: [edition] }],
  [
    "GET /api/rulebooks",
    {
      items: [
        book,
        { ...book, id: 6, name: "Blue Atlas", slug: "blue", abbr: "BA" },
      ],
    },
  ],
  [
    "GET /api/classes",
    { items: [caster], includePrestige: false, rulebookIds: [4, 6] },
  ],
  ["GET /api/domains", { items: [], rulebookIds: [4, 6] }],
  [
    "GET /api/meta/i18n",
    {
      i18n: { lang: "zh" },
      classes: {},
      domains: {},
      rulebooks: {},
      schools: {},
      subschools: {},
      descriptors: {},
    },
  ],
  [
    "GET /api/meta/filters",
    {
      i18n: { lang: "en" },
      taxonomy: { schools: [], subschools: [], descriptors: [] },
      components: {
        queryParam: "componentKeys",
        mode: "all",
        base: [{ key: "verbal", label: "Verbal", abbreviation: "V" }],
      },
      mechanics: {
        castingTimes: empty,
        ranges: empty,
        durations: empty,
        savingThrows: empty,
        spellResistances: empty,
      },
    },
  ],
  [
    "GET /api/rulebooks/publication-stats",
    {
      items: [
        {
          rulebookId: 4,
          siteSpellCount: 1,
          classSources: {
            coverage: "bounded-candidates",
            inventoryComplete: false,
            handoffRevision: null,
            supported: [
              {
                ...caster,
                classId: 7,
                variantId: 1,
                listKind: "spells",
                relation: "class-entry",
              },
            ],
            excludedCandidateCount: 0,
            uncertainCandidateCount: 0,
          },
        },
      ],
    },
  ],
  ["GET /api/spells/42", spell],
  ["GET /api/spells/search", { items: [], total: 0, page: 1, pageSize: 20 }],
  ["POST /api/spells/batch", { ids: [42], items: [spell], missingIds: [] }],
]);

export { expect };
export const test = base.extend({
  baseURL: origin,
  serviceWorkers: "block",
  storageState: {
    cookies: [],
    origins: [
      {
        origin,
        localStorage: [
          {
            name: "dnd.collections.v2",
            value: JSON.stringify({
              version: 2,
              activePreparedBookId: "prepared",
              books: [
                {
                  id: "default",
                  kind: "spellbook",
                  name: "Default",
                  spellIds: [],
                },
                {
                  id: "prepared",
                  kind: "prepared",
                  name: "Practice",
                  selectedClassIds: [7],
                  selectedDomainIds: [],
                  entries: [{ entryId: "one", spellId: 42, state: "ok" }],
                },
              ],
            }),
          },
        ],
      },
    ],
  },
  context: async ({ context }, use) => {
    const errors: string[] = [];
    context.on("weberror", (event) => errors.push(event.error().message));
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const key = request.method() + " " + url.pathname;
      if (url.origin === origin) {
        if (responses.has(key))
          return route.fulfill({ json: responses.get(key) });
        if (key === "GET /api/spells/by-level") {
          const match =
            url.searchParams.get("classIds") === "7" &&
            ["all", "2"].includes(url.searchParams.get("level")!);
          return route.fulfill({
            json: {
              page: 1,
              pageSize: 20,
              total: match ? 1 : 0,
              groups: match ? [{ level: 2, items: [spell] }] : [],
            },
          });
        }
        const path =
          request.isNavigationRequest() && !url.pathname.startsWith("/api/")
            ? "/index.html"
            : url.pathname;
        if (
          /^\/(index\.html|favicon\.ico|(?:assets|locales)\/[\w./-]+)$/.test(
            path,
          )
        ) {
          return route.fulfill({
            path: fileURLToPath(
              new URL("../build/client" + path, import.meta.url),
            ),
          });
        }
      }
      errors.push(url.origin + " " + key);
      await route.abort();
    });
    await use(context);
    expect(errors).toEqual([]);
  },
});
