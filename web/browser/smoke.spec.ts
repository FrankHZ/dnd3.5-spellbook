import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test("Browse updates level, results and URL together", async ({ page }) => {
  await page.goto("/browse?classIds=7&level=all");
  const link = page.getByRole("link", { name: "Opal Ray" });
  await expect(link).toBeVisible();
  await page.getByRole("button", { name: "3", exact: true }).click();
  await expect(page).toHaveURL(/level=3\b/);
  await expect(page.getByText(/No spells found .* level 3/)).toBeVisible();
  await expect(link).toHaveCount(0);
  await page.getByRole("button", { name: "2", exact: true }).click();
  await expect(page).toHaveURL(/level=2\b/);
  await expect(link).toHaveAttribute("href", "/spells/42");
});

test("detail preserves table semantics and partial duration metadata", async ({
  page,
}) => {
  await page.goto("/spells/42");
  await expect(page.getByText(/Seven beats.*silver bell.*see text/)).toBeVisible();
  await expect(
    page.getByRole("term").filter({ hasText: "Duration" }),
  ).toBeVisible();
  await expect(
    page.getByRole("definition").filter({ hasText: "3 rounds" }),
  ).toContainText("Dismissible");
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveText(["Gem", "Effect"]);
  await expect(table.getByRole("row", { name: "Ruby Glow" })).toBeVisible();
});

test("publication selection persists independently of class preview", async ({
  page,
}) => {
  await page.goto("/publications");
  const selection = page.getByRole("checkbox", { name: /Amber Atlas/ });
  await selection.uncheck();
  await page.reload();
  await expect(selection).not.toBeChecked();
  const trigger = page.getByRole("button", {
    name: /confirmed class for Amber Atlas/,
  });
  await trigger.click();
  await expect(page.getByRole("tooltip")).toContainText("Weaver");
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(selection).not.toBeChecked();
});

const slot = (page: Page) =>
  page.getByRole("button", { name: /Opal Ray|欧泊射线/ });
const prepared = "/spellbooks/prepared";

test("Enter and Space toggle the prepared slot across tabs", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto(prepared);
    await expect(slot(tab)).toHaveClass(/app-slot-ready/);
  }
  await slot(page).press("Enter");
  await expect(slot(page)).toHaveClass(/app-slot-used/);
  await expect(slot(other)).toHaveClass(/app-slot-used/);
  await slot(other).press("Space");
  await expect(slot(page)).toHaveClass(/app-slot-ready/);
  await expect(slot(other)).toHaveClass(/app-slot-ready/);
});

test("nested detail link handles Space and Enter without using a slot", async ({
  page,
  context,
}) => {
  await page.goto(prepared);
  const link = slot(page).getByRole("link", { name: "Open spell detail" });
  await link.press("Space");
  await expect(slot(page)).toHaveClass(/app-slot-ready/);
  const opened = context.waitForEvent("page");
  await link.press("Enter");
  const detail = await opened;
  await expect(detail.getByRole("heading", { name: "Opal Ray" })).toBeVisible();
  await expect(slot(page)).toHaveClass(/app-slot-ready/);
});

test.describe("390px touch", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    locale: "zh-CN",
    isMobile: true,
    hasTouch: true,
  });

  async function checkWidth(page: Page) {
    const widths = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      main: document.querySelector("main")!.scrollWidth,
    }));
    expect(widths.viewport).toBe(390);
    expect(widths.document).toBeLessThanOrEqual(390);
    expect(widths.main).toBeLessThanOrEqual(390);
  }

  test("a tap uses one slot and survives reload", async ({ page }) => {
    await page.goto(prepared);
    await expect(slot(page)).toHaveClass(/app-slot-ready/);
    await expect(slot(page).getByRole("link")).toHaveCSS("opacity", "1");
    await slot(page).tap();
    await expect(slot(page)).toHaveClass(/app-slot-used/);
    await page.reload();
    await expect(slot(page)).toHaveClass(/app-slot-used/);
    await checkWidth(page);
  });

  test("tapping a class preview keeps the publication selected", async ({
    page,
  }) => {
    await page.goto("/publications");
    const trigger = page.getByRole("button", { name: /Amber Atlas已确认/ });
    await trigger.tap();
    await expect(page.getByRole("tooltip")).toContainText("Weaver");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await checkWidth(page);
    await trigger.tap();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(
      page.getByRole("checkbox", { name: /Amber Atlas/ }),
    ).toBeChecked();
  });

  test("Chinese detail keeps table and notes inside viewport", async ({
    page,
  }) => {
    await page.goto("/spells/42");
    await expect(page.getByRole("heading", { name: /欧泊射线/ })).toBeVisible();
    await expect(page.getByText("可解除")).toBeVisible();
    await expect(page.getByText("7拍，圈内每有一枚银铃就额外增加1拍（见正文）")).toBeVisible();
    await expect(page.getByText(/Seven beats/)).toHaveCount(0);
    await expect(page.getByRole("cell", { name: "Glow" })).toBeVisible();
    const bounds = await page.getByRole("table").boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
    await checkWidth(page);
  });
});
