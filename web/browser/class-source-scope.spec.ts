import { expect, test } from "./fixtures";

const caster = { id: 68, name: "Legacy caster", slug: "legacy", prestige: false };
const core = { id: 7, name: "Weaver", slug: "weaver", prestige: false };

for (const { books, outside } of [
  { books: [], outside: true },
  { books: [4, 6], outside: true },
  { books: [4, 6, 96], outside: false },
]) {
  test(`retains an old class selection with books ${books.join(",") || "default"}`, async ({
    page,
  }) => {
    await page.addInitScript((selectedRulebookIds) => {
      localStorage.setItem(
        "dnd.prefs",
        JSON.stringify({
          storageVersion: 1,
          selectedRulebookIds,
          restrictClassSources: true,
        }),
      );
    }, books);
    await page.route("**/api/classes?*", (route) => {
      const query = new URL(route.request().url()).searchParams;
      const ids = query.get("rulebookIds")?.split(",").map(Number) ?? [4, 6];
      return route.fulfill({
        json: { items: [core, caster], rulebookIds: ids, includePrestige: false },
      });
    });
    await page.route("**/publication-stats?*", (route) =>
      route.fulfill({
        json: {
          items: [
            {
              rulebookId: 96,
              siteSpellCount: 0,
              classSources: {
                coverage: "bounded-candidates",
                inventoryComplete: false,
                handoffRevision: "test",
                excludedCandidateCount: 0,
                uncertainCandidateCount: 0,
                supported: [
                  {
                    ...caster,
                    classId: 68,
                    variantId: 85,
                    listKind: "spells",
                    relation: "class-entry",
                  },
                ],
              },
            },
          ],
        },
      }),
    );
    for (const path of ["/browse?level=all", "/search?q=Opal"]) {
      await page.goto(path + "&classIds=7,68");
      const chip = page.getByRole("button", {
        name: outside ? "Remove Out of scope · Legacy caster" : "Remove Legacy caster",
        exact: true,
      });
      await expect(chip).toBeVisible();
      await expect(page).toHaveURL(/classIds=7(,|%2C)68/);
      await chip.click();
      await expect(page).toHaveURL(/classIds=7(&|$)/);
      await page.getByPlaceholder("Filter classes…").click();
      await expect(page.getByRole("option")).toHaveText(
        outside ? ["Weaver"] : ["Weaver", "Legacy caster"],
      );
    }
  });
}
