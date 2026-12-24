import { expect, spell, test } from "./fixtures";

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((release) => {
    resolve = release;
  });
  return { promise, resolve };
}

test("retain the same detail and related rows through the first Chinese refresh", async ({
  page,
}) => {
  const related = { ...spell, id: 43, name: "Opal Ray, Greater" };
  const releaseDetail = gate();
  const releaseSearch = gate();
  const releaseMeta = gate();
  await page.route("**/api/meta/i18n?*", async (route) => {
    await releaseMeta.promise;
    await route.fallback();
  });
  await page.route("**/api/spells/42?*", async (route) => {
    if (route.request().url().includes("lang=zh")) {
      await releaseDetail.promise;
      return route.fallback();
    }
    await route.fulfill({ json: { ...spell, i18n: undefined } });
  });
  await page.route("**/api/spells/search?*", async (route) => {
    const zh = route.request().url().includes("lang=zh");
    if (zh) await releaseSearch.promise;
    await route.fulfill({
      json: {
        items: [
          {
            ...related,
            i18n: zh ? { lang: "zh", name: "高等欧泊射线" } : undefined,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 50,
      },
    });
  });
  await page.goto("/spells/42");
  const row = page.locator('main a[href="/spells/43"]');
  await expect(row).toContainText("Opal Ray, Greater");
  await expect(page.getByText("37 feet", { exact: true })).toBeVisible();
  const meta = page.waitForRequest("**/api/meta/i18n?*");
  const detail = page.waitForRequest("**/api/spells/42?*");
  await page.getByRole("radio", { name: "Chinese" }).click();
  const [, request] = await Promise.all([meta, detail]);
  expect(new URL(request.url()).searchParams.get("variant")).toBe("effective");
  await expect(page.locator("header + div.border-b")).toHaveCount(0);
  await expect(page.locator("h1")).toContainText("Opal Ray");
  await expect(row).toBeVisible();
  const search = page.waitForRequest("**/api/spells/search?*");
  releaseDetail.resolve();
  expect(new URL((await search).url()).searchParams.get("variant")).toBe(
    "effective",
  );
  await expect(page.locator("h1")).toContainText("欧泊射线");
  await expect(row).toContainText("Opal Ray, Greater");
  releaseSearch.resolve();
  await expect(row).toContainText("高等欧泊射线");
  await expect(page.getByText("37尺", { exact: true })).toBeVisible();
  await expect(page.locator("header + div.border-b")).toHaveCount(0);
  releaseMeta.resolve();

  const next = gate();
  await page.route("**/api/spells/43?*", async (route) => {
    await next.promise;
    await route.fulfill({
      json: { ...related, i18n: { lang: "zh", name: "高等欧泊射线" } },
    });
  });
  await row.press("Enter");
  await expect(page).toHaveURL(/spells\/43/);
  await expect(page.locator("main h1")).toHaveCount(0);
  await expect(row).toHaveCount(0);
  next.resolve();
  await expect(page.locator("h1")).toContainText("高等欧泊射线");
});

test("prepared edits keep loaded rows and only copy a complete table", async ({
  context,
  page,
}) => {
  const requests: number[][] = [];
  const added = gate();
  await page.route("**/api/spells/batch?*", async (route) => {
    const { ids } = route.request().postDataJSON();
    requests.push(ids);
    if (ids.includes(45)) {
      return route.fulfill({ json: { ids, items: [], missingIds: ids } });
    }
    if (ids.includes(44)) return route.fulfill({ status: 500, json: {} });
    if (ids.includes(43)) await added.promise;
    await route.fulfill({
      json: {
        ids,
        items: ids.map((id: number) =>
          id === 42 ? spell : { ...spell, id, name: "Amber Light" },
        ),
        missingIds: [],
      },
    });
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (text: string) => sessionStorage.setItem("copy", text),
      },
    });
  });
  await page.goto("/spellbooks/prepared");
  const copy = page.getByRole("button", { name: "Copy table" });
  await expect(copy).toBeEnabled();
  const other = await context.newPage();
  await other.goto("/spells/42");
  const sync = (ids: number[]) =>
    other.evaluate((ids) => {
      const key = "dnd.collections.v2";
      const state = JSON.parse(localStorage.getItem(key)!);
      const book = state.books.find((b: { id: string }) => b.id === "prepared");
      book.entries = [
        book.entries[0],
        ...ids.map((spellId) => ({
          spellId,
          entryId: String(spellId),
          state: "ok",
        })),
      ];
      localStorage.setItem(key, JSON.stringify(state));
    }, ids);

  await sync([43]);
  await expect(copy).toBeDisabled();
  await expect(page.getByText("Opal Ray", { exact: true })).toBeVisible();
  added.resolve();
  await expect(copy).toBeEnabled();
  await sync([43, 45]);
  await expect(page.getByText(/Some spells are missing.*45/)).toBeVisible();
  await expect(copy).toBeDisabled();
  await sync([43, 44]);
  await expect(page.getByText("Some spells failed to load")).toBeVisible();
  await expect(page.getByText("Amber Light", { exact: true })).toBeVisible();
  await expect(copy).toBeDisabled();
  await sync([43]);
  await expect(copy).toBeEnabled();
  await page.getByLabel("Toggle edit mode").click();
  await page
    .getByRole("button", { name: "Remove", exact: true })
    .last()
    .press("Enter");
  await expect(page.getByText("Amber Light", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit entry" })).toBeFocused();
  await expect(copy).toBeEnabled();
  await copy.press("Space");
  const output = await page.evaluate(() => sessionStorage.getItem("copy"));
  expect(output).toContain("Opal Ray");
  expect(output).not.toContain("Amber Light");
  expect(requests.slice(0, 3)).toEqual([[42], [43], [45]]);
  expect(requests.slice(3).flat()).toEqual([44, 44]); // one retry
});

test("removing favorites keeps keyboard focus in the list and reuses rows", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const key = "dnd.collections.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.books.find((b: { id: string }) => b.id === "default").spellIds = [
      42, 43, 44,
    ];
    localStorage.setItem(key, JSON.stringify(data));
  });
  const batches: number[][] = [];
  await page.route("**/api/spells/batch?*", async (route) => {
    const { ids } = route.request().postDataJSON();
    batches.push(ids);
    await route.fulfill({
      json: {
        ids,
        items: ids.map((id: number) => ({
          ...spell,
          id,
          name: "Opal Ray " + id,
        })),
        missingIds: [],
      },
    });
  });
  await page.goto("/spellbooks/default");
  await page
    .getByRole("switch", { name: "Show more information" })
    .press("Space");
  const remove = page.getByRole("button", { name: "Remove from favorites" });
  await remove.nth(1).press("Enter");
  await expect(page.getByRole("link", { name: "Opal Ray 44" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(remove.last()).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByRole("link", { name: "Opal Ray 42" })).toBeFocused();
  await remove.press("Enter");
  await expect(
    page.getByRole("link", { name: "Back", exact: true }),
  ).toBeFocused();
  expect(batches).toEqual([[42, 43, 44]]);
});

test("Browse keeps component filters when switching languages", async ({ page }) => {
  await page.goto("/browse?classIds=7&level=all");
  const trigger = page.getByTestId("advanced-spell-filters-trigger");
  const summary = page.getByTestId("spell-filter-scope-summary");
  await trigger.click();
  await page.getByText("Component filters", { exact: true }).click();
  await page.getByRole("checkbox", { name: "V", exact: true }).check();
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/componentKeys=verbal/);
  await expect(trigger).toContainText("1 active");
  await expect(summary).toContainText("Components 1");

  await page.getByRole("radio", { name: "Chinese" }).click();
  await expect(summary).toContainText("成分 1");
  await expect(trigger).toContainText("已选1项");
  await trigger.click();
  await expect(page.getByRole("checkbox", { name: /言语/ })).toBeChecked();
  await page.keyboard.press("Escape");
  await page.getByRole("radio", { name: "英文" }).click();
  await expect(summary).toContainText("Components 1");
  await expect(page).toHaveURL(/componentKeys=verbal/);
});
