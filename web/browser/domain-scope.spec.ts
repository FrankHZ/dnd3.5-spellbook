import { expect, spell, test } from "./fixtures";
import type { Page } from "@playwright/test";

const amber = { id: 7, name: "Amber", slug: "amber" };
const mist = { id: 22, name: "Mist", slug: "mist" };
const lost = { id: 42, name: "Lost", slug: "lost" };
const stats = {
  items: [
    {
      rulebookId: 4,
      siteSpellCount: 1,
      domainSources: {
        coverage: "bounded-candidates",
        inventoryComplete: false,
        supported: [{ ...amber, domainId: 7 }],
      },
    },
  ],
};

async function seed(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem("dnd.prefs"))
      localStorage.setItem(
        "dnd.prefs",
        JSON.stringify({
          storageVersion: 1,
          selectedRulebookIds: [],
          restrictClassSources: true,
          restrictDomainSources: true,
        }),
      );
  });
  await page.route("**/api/domains?*", (route) => {
    const books = new URL(route.request().url()).searchParams.get(
      "rulebookIds",
    );
    return route.fulfill({
      json: {
        rulebookIds: books ? books.split(",").map(Number) : [6],
        items: books === "4,6" ? [amber, mist, lost] : [amber, mist],
      },
    });
  });
}

test("source switches persist independently, update Browse across tabs and reset", async ({
  page,
  context,
}) => {
  const browse = await context.newPage();
  await seed(browse);
  let requests = 0;
  await browse.route("**/publication-stats?*", (route) => {
    requests++;
    return route.fulfill({ json: stats });
  });
  await browse.goto("/browse?classIds=7&domainIds=7&level=all");
  const chip = browse.getByRole("button", { name: /Remove .*Amber/ });
  await expect(chip).toHaveAccessibleName("Remove Out of scope · Amber");
  await expect(
    browse.getByRole("button", { name: "Remove Weaver" }),
  ).toBeVisible();
  expect(requests).toBe(1);
  await page.goto("/publications");
  const trigger = page.locator("#source-options");
  const classes = page.locator("#restrict-class-sources");
  const domains = page.locator("#restrict-domain-sources");
  await expect(trigger).toHaveAccessibleName("Source filters · 2 on");
  await trigger.press("Enter");
  await expect(classes).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(domains).toBeFocused();
  await domains.press("Space");
  await expect(classes).toBeChecked();
  await expect(chip).toHaveAccessibleName("Remove Amber");
  await page.keyboard.press("Shift+Tab");
  await expect(classes).toBeFocused();
  await classes.press("Enter");
  await expect(classes).not.toBeChecked();
  await domains.press("Enter");
  await expect(chip).toHaveAccessibleName("Remove Out of scope · Amber");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.reload();
  await expect(trigger).toHaveAccessibleName("Source filters · 1 on");
  await trigger.click();
  await expect(domains).toBeChecked();
  await expect(classes).not.toBeChecked();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Reset defaults" }).click();
  await expect(trigger).toHaveAccessibleName("Source filters");
  await expect(chip).toHaveAccessibleName("Remove Amber");
  await chip.click();
  await expect(browse).not.toHaveURL(/domainIds/);
  await expect(browse).toHaveURL(/classIds=7/);
});

test("Search retains legacy names and IDs, then only offers eligible domains", async ({
  page,
}) => {
  await seed(page);
  await page.route("**/publication-stats?*", (route) =>
    route.fulfill({ json: stats }),
  );
  await page.goto("/search?q=Opal&domainIds=42,999");
  await page
    .getByRole("button", { name: "Remove Out of scope · Lost" })
    .click();
  await page
    .getByRole("button", { name: "Remove Out of scope · #999" })
    .click();
  await expect(page).toHaveURL(/q=Opal/);
  await expect(page).not.toHaveURL(/domainIds/);
  await page.getByPlaceholder("Filter domains…").click();
  await expect(page.getByRole("option")).toHaveText([
    "Mist · Source unverified",
  ]);
});

test("pending statistics preserve selections and failure restores all candidates", async ({
  page,
}) => {
  await seed(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/publication-stats?*", async (route) => {
    await pending;
    await route.fulfill({ status: 503, json: {} });
  });
  await page.goto("/browse?domainIds=7&level=all");
  await expect(
    page.getByRole("button", { name: "Remove Amber" }),
  ).toBeVisible();
  await page.getByPlaceholder("Filter domains…").click();
  await expect(page.getByRole("option")).toHaveText(["Amber"]);
  release();
  await expect(page.getByRole("option", { name: /Mist/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /Remove Amber · Source unverified/ }),
  ).toBeVisible();
});

test("prepared domains keep their level until removed, then obey source scope", async ({
  page,
}) => {
  await seed(page);
  await page.route("**/publication-stats?*", (route) =>
    route.fulfill({ json: stats }),
  );
  await page.route("**/spells/batch?*", (route) =>
    route.fulfill({
      json: {
        ids: [42],
        missingIds: [],
        items: [
          {
            ...spell,
            domainLevels: [
              { ...amber, level: 5, extra: "" },
              { ...mist, level: 3, extra: "" },
            ],
          },
        ],
      },
    }),
  );
  await page.addInitScript(() => {
    const data = JSON.parse(localStorage.getItem("dnd.collections.v2")!);
    data.books[1].selectedClassIds = [];
    data.books[1].selectedDomainIds = [7];
    localStorage.setItem("dnd.collections.v2", JSON.stringify(data));
  });
  await page.goto("/spellbooks/prepared");
  const side = page.locator("aside");
  await expect(side.getByText("Out of scope · Amber")).toBeVisible();
  await expect(page.getByText("Level 5")).toBeVisible();
  await side.getByRole("button", { name: "Remove" }).click();
  await expect(side.getByText("Mist · Source unverified")).toBeVisible();
  await expect(side.getByText("Weaver")).toBeVisible();
  await expect(side.getByText(/Amber/)).toHaveCount(0);
  await side
    .locator(".app-compact-row")
    .filter({ hasText: "Mist" })
    .getByRole("button")
    .click();
  await expect(page.getByText("Level 3")).toBeVisible();
});

test("late book data cannot replace the active language and scope", async ({
  page,
  context,
}) => {
  await seed(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/domains?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("lang") === "en" && params.get("rulebookIds") === "4")
      await pending;
    await route.fallback();
  });
  await page.route("**/publication-stats?*", (route) =>
    route.fulfill({ json: stats }),
  );
  await page.goto("/browse?domainIds=7&level=all");
  await expect(
    page.getByRole("button", { name: "Remove Out of scope · Amber" }),
  ).toBeVisible();
  const books = await context.newPage();
  await books.goto("/publications");
  const started = page.waitForRequest(
    (req) =>
      new URL(req.url()).pathname === "/api/domains" &&
      new URL(req.url()).searchParams.get("rulebookIds") === "4",
  );
  await books.getByRole("checkbox", { name: /Amber Atlas/ }).check();
  await started;
  await page.getByPlaceholder("Filter domains…").click();
  await expect(page.getByRole("option")).toHaveText(["Amber"]);
  await page.keyboard.press("Escape");
  await books.getByRole("checkbox", { name: /Blue Atlas/ }).check();
  await expect(
    page.getByRole("button", { name: "Remove Amber" }),
  ).toBeVisible();
  await books.getByRole("checkbox", { name: /Amber Atlas/ }).uncheck();
  await expect(
    page.getByRole("button", { name: "Remove Out of scope · Amber" }),
  ).toBeVisible();
  const refreshed = page.waitForResponse("**/publication-stats?*lang=zh*");
  await page.getByRole("radio", { name: "Chinese" }).click();
  await refreshed;
  release();
  await expect(
    page.locator("aside").getByText("超出范围 · Amber"),
  ).toBeVisible();
  await page.getByPlaceholder("选择领域...").click();
  await expect(page.getByRole("option", { name: /Mist/ })).toHaveText(
    "Mist · 来源待核实",
  );
});
