import type { Page } from "@playwright/test";
import { expect, spell, test } from "./fixtures";

const trap = {
  id: 382,
  name: "Trapsmith",
  slug: "trapsmith",
  prestige: true,
  level: 3,
  extra: "",
};
const longName = "Order of the Shimmering Wand";
const detail = {
  ...spell,
  classLevels: [
    ...spell.classLevels,
    trap,
    {
      ...trap,
      id: 90,
      name: longName,
      extra: "Three Shimmering Wand techniques",
    },
    { ...trap, id: 91, name: "Unmapped" },
  ],
  domainLevels: [{ id: 3, name: "Storm", slug: "storm", level: 4, extra: "" }],
};

const items = [63, 4, 6].map((rulebookId, index) => ({
  rulebookId,
  siteSpellCount: index === 0 ? 0 : 1,
  classSources: {
    coverage: "bounded-candidates",
    supported: [
      {
        classId: index === 0 ? trap.id : 90,
        relation: ["class-entry", "variant", "reprint"][index],
      },
      { classId: 7, relation: "class-entry" },
    ],
  },
  domainSources: {
    coverage: "bounded-candidates",
    supported: index === 1 ? [{ domainId: 3 }] : [],
  },
}));

async function mockDetail(page: Page) {
  await page.route("**/api/spells/42*", (route) =>
    route.fulfill({ json: detail }),
  );
}

const stats = "**/api/rulebooks/publication-stats*";

test("late stats enhance plain levels without dropping zero-spell sources", async ({
  page,
}) => {
  await mockDetail(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(stats, async (route) => {
    await pending;
    await route.fulfill({ json: { items } });
  });
  await page.goto("/spells/42");
  await expect(page.getByText(trap.name, { exact: true })).toBeVisible();
  const triggers = page.locator("button.decoration-dotted");
  await expect(triggers).toHaveCount(0);
  release();
  await expect(triggers).toHaveText([trap.name, longName, "Storm"]);
  const tip = page.locator('[role="tooltip"]:not([data-state="closed"])');
  await triggers.first().hover();
  await expect(tip).toContainText(/Du\s*Dungeonscape/);
  await triggers.first().click();
  await expect(tip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();
  await triggers.first().focus();
  await page.keyboard.press("Tab");
  await expect(triggers.nth(1)).toBeFocused();
  await expect(triggers.nth(1)).not.toHaveCSS("box-shadow", "none");
  await expect(tip).toContainText(/Amber Atlas.*Variant.*Blue Atlas.*Reprint/);
  await page.keyboard.press("Shift+Tab");
  await expect(triggers.first()).toBeFocused();
  await page.keyboard.press("Escape");
  await triggers.first().press("Enter");
  await expect(tip).toBeVisible();
  await triggers.first().press("Space");
  await expect(tip).toBeHidden();
});

test.describe("narrow touch detail", () => {
  test.use({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  test("long qualifiers wrap and taps switch or dismiss sources", async ({
    page,
  }) => {
    await mockDetail(page);
    await page.route(stats, (route) => route.fulfill({ json: { items } }));
    await page.goto("/spells/42");
    const trigger = page.getByRole("button", { name: /Trapsmith/ });
    await expect(trigger).toBeVisible();
    expect(await page.evaluate(() => matchMedia("(hover: none)").matches)).toBe(
      true,
    );
    const levels = trigger.locator("xpath=ancestor::section[1]");
    expect(
      await levels.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    const name = page.getByRole("button", { name: /Shimmering/ });
    const number = name.locator("xpath=following-sibling::span[1]");
    expect(
      await number.evaluate((el) => el.getBoundingClientRect().bottom),
    ).toBeCloseTo(
      await name.evaluate((el) => el.getBoundingClientRect().bottom),
      0,
    );
    await trigger.tap();
    const tip = page.locator('[role="tooltip"]:not([data-state="closed"])');
    await expect(tip).toContainText("Dungeonscape");
    const domain = page.getByRole("button", { name: /Storm/ });
    await domain.tap();
    await expect(tip).toContainText("Amber Atlas");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await domain.tap();
    await expect(tip).toBeHidden();
    await trigger.tap();
    await page.getByText("Unmapped", { exact: true }).tap();
    await expect(tip).toBeHidden();
  });
});

test("failed publication stats leave all levels readable", async ({ page }) => {
  await mockDetail(page);
  await page.route(stats, (route) => route.fulfill({ status: 503, json: {} }));
  const failure = page.waitForResponse(stats);
  await page.goto("/spells/42");
  await failure;
  await expect(page.getByText(trap.name, { exact: true })).toBeVisible();
  await expect(page.getByText("Storm", { exact: true })).toBeVisible();
  await expect(page.locator("button.decoration-dotted")).toHaveCount(0);
});

test("full browse cards clamp long level rows without source controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() =>
    localStorage.setItem(
      "dnd.prefs",
      JSON.stringify({
        storageVersion: 1,
        displayPrefs: { spellCardDetails: "full" },
      }),
    ),
  );
  await page.route("**/api/spells/by-level*", (route) =>
    route.fulfill({
      json: {
        page: 1,
        pageSize: 20,
        total: 1,
        groups: [
          {
            level: 2,
            items: [
              {
                ...detail,
                domainLevels: Array(12).fill(detail.domainLevels[0]),
              },
            ],
          },
        ],
      },
    }),
  );
  await page.goto("/browse?classIds=7&level=all");
  const card = page.locator(".app-spell-card-details");
  const rows = card.locator(".line-clamp-2");
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) {
    expect(
      await row.evaluate(
        (el) =>
          el.scrollHeight > el.clientHeight &&
          el.clientHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight) &&
          el.scrollWidth <= el.clientWidth,
      ),
    ).toBe(true);
  }
  await expect(card.locator("button.decoration-dotted")).toHaveCount(0);
  await page.getByRole("link", { name: "Opal Ray" }).press("Enter");
  await expect(page).toHaveURL(/spells\/42$/);
});
