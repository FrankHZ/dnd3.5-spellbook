import { test, expect, spell } from "./fixtures";
import type { Page } from "@playwright/test";

const statsUrl = "**/api/rulebooks/publication-stats*";
const books = [
  [128, 9, 13],
  [1001, 0, 75],
  [605, 7, 22],
].map(([siteSpellCount, classes, domains], i) => ({
  rulebookId: 4 + i,
  siteSpellCount,
  classSources: {
    coverage: "bounded-candidates",
    supported: Array.from({ length: classes }, (_, j) => ({
      variantId: j + 1,
      name: "Weaver " + j,
    })),
  },
  domainSources: {
    coverage: "bounded-candidates",
    supported: Array.from({ length: domains }, (_, j) => ({
      domainId: j + 1,
      name: j === 1 ? "Evergreen".repeat(8) : "Light " + (j + 1),
    })),
  },
}));

async function catalog(page: Page) {
  await page.route("**/api/rulebooks?*", (route) =>
    route.fulfill({
      json: {
        items: books.map(({ rulebookId: id }) => ({
          ...spell.rulebook,
          id,
          abbr: "AT" + id,
          name:
            "Atlas " + id + " of the Mountains and the Ancient Woodland Realms",
          publicationUrl: "https://example.test/source",
        })),
      },
    }),
  );
  let calls = 0;
  await page.route(statsUrl, (route) => {
    calls++;
    return route.fulfill({ json: { items: books } });
  });
  await page.goto("/publications");
  return () => calls;
}

test("domain preview scrolls from the keyboard and stays independent of selection and filters", async ({
  page,
  context,
}) => {
  const calls = await catalog(page);
  const trigger = page.getByRole("button", { name: /75 confirmed domains/ });
  const panel = page.locator('[data-slot="tooltip-content"]');
  await trigger.hover();
  await expect(page.getByRole("tooltip")).toContainText("Light 75");
  await page.mouse.move(0, 0);
  const card = page.locator("article").filter({ has: trigger });
  const checkbox = card.getByRole("checkbox");
  await checkbox.focus();
  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();
  await expect(panel).toBeVisible();
  await trigger.press("End");
  await expect(
    panel.locator("ul").first().locator("li").last(),
  ).toBeInViewport();
  await trigger.press("Home");
  await expect(
    panel.locator("ul").first().locator("li").first(),
  ).toBeInViewport();
  await trigger.press("Escape");
  await expect(trigger).toBeFocused();
  for (const key of ["Enter", "Space"]) {
    await trigger.press(key);
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await trigger.press(key);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  }
  await page.keyboard.press("Tab");
  await expect(card.getByRole("link")).toBeFocused();
  await context.route("https://example.test/**", (route) =>
    route.fulfill({ body: "Source" }),
  );
  const popup = page.waitForEvent("popup");
  await page.keyboard.press("Enter");
  await (await popup).close();
  await page.keyboard.press("Shift+Tab");
  await expect(trigger).toBeFocused();
  await expect(checkbox).not.toBeChecked();
  await card.locator("label").click();
  await expect(checkbox).toBeChecked();
  await page.locator("#source-options").click();
  await page.locator("#restrict-domain-sources").click();
  await page.keyboard.press("Escape");
  await page.getByLabel("Search publications").fill("AT5");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(trigger).toBeVisible();
  expect(calls()).toBe(1);
});

test.describe("narrow catalog", () => {
  test.use({
    viewport: { width: 360, height: 740 },
    locale: "zh-CN",
    hasTouch: true,
    isMobile: true,
  });
  test("class and domain taps switch a single preview without toggling the book", async ({
    page,
    context,
  }) => {
    await catalog(page);
    expect(await page.evaluate(() => matchMedia("(hover: none)").matches)).toBe(
      true,
    );
    const domain = page.getByRole("button", { name: /13 个领域/ });
    const classes = page.getByRole("button", { name: /9 个职业/ });
    const card = page.locator("article").filter({ has: domain });
    await expect(domain).toBeVisible();
    for (const row of await page.locator("article > div:last-child").all()) {
      expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
        true,
      );
    }
    await classes.tap();
    await expect(page.getByRole("tooltip")).toContainText("Weaver");
    await domain.tap();
    await expect(page.getByRole("tooltip")).toHaveCount(1);
    await expect(page.getByRole("tooltip")).toContainText("Light 13");
    await domain.tap();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await context.route("https://example.test/**", (route) =>
      route.fulfill({ body: "Source" }),
    );
    const popup = page.waitForEvent("popup");
    await card.getByRole("link").tap();
    await (await popup).close();
    await expect(card.getByRole("checkbox")).toBeChecked();
    await card.locator("label").tap();
    await expect(card.getByRole("checkbox")).not.toBeChecked();
  });
});

test("delayed and failed statistics leave books selectable without source controls", async ({
  page,
}) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(statsUrl, async (route) => {
    await pending;
    await route.fulfill({ status: 503 });
  });
  await page.goto("/publications");
  await expect(page.getByText(/Loading counts/)).toBeVisible();
  const book = page.getByRole("checkbox", { name: /Amber/ });
  await book.uncheck();
  release();
  await expect(
    page.getByText(/Counts and sources are unavailable/),
  ).toBeVisible();
  await expect(page.locator("article [aria-expanded]")).toHaveCount(0);
  await expect(book).not.toBeChecked();
});

test("language changes reuse one aggregate per locale and localize an open preview when metadata arrives", async ({
  page,
}) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/meta/i18n*", async (route) => {
    await pending;
    await route.fulfill({
      json: { domains: { 1: { name: "光辉" } }, classes: {}, rulebooks: {} },
    });
  });
  const calls = await catalog(page);
  await expect(
    page.getByRole("button", { name: /13 confirmed domains/ }),
  ).toBeVisible();
  await page.getByRole("radio", { name: "Chinese" }).click();
  const trigger = page.getByRole("button", { name: /13 个领域/ });
  await trigger.focus();
  const panel = page.getByRole("tooltip");
  await expect(panel).toContainText("Light 1");
  release();
  await expect(panel).toContainText("光辉");
  await expect(panel).toContainText("Light 13");
  await expect(trigger).toBeFocused();
  expect(calls()).toBe(2);
});

test("moving directly between counts replaces the previous preview", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 770 });
  await catalog(page);
  const classes = page.getByRole("button", { name: /9 confirmed classes/ });
  const domains = page.getByRole("button", { name: /13 confirmed domains/ });
  const other = page.getByRole("button", { name: /75 confirmed domains/ });
  const panel = page.getByRole("tooltip");
  await classes.hover();
  await expect(panel).toContainText("Weaver");
  for (const target of [domains, classes, other]) {
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(target).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toHaveCount(1);
    await expect(panel).toContainText(
      target === classes
        ? "Weaver"
        : target === domains
          ? "Light 13"
          : "Light 75",
    );
  }
  const content = page.locator('[data-slot="tooltip-content"]');
  await content.hover();
  await page.mouse.wheel(0, 1200);
  await expect(
    content.locator("ul").first().locator("li").last(),
  ).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});

test("loading counts preserves the narrow catalog position", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(statsUrl, async (route) => {
    await pending;
    await route.fulfill({ json: { items: books } });
  });
  await page.goto("/publications");
  await expect(page.getByText(/Loading counts/)).toBeVisible();
  const card = page.locator("article").first();
  await expect(card).toBeVisible();
  const before = await card.boundingBox();
  release();
  await expect(
    page.getByRole("button", { name: /13 confirmed domains/ }),
  ).toBeVisible();
  expect(await card.boundingBox()).toEqual(before);
});
