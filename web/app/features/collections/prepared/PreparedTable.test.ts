import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { SpellItemView } from "@dnd/contracts";
import { describe, expect, it, vi } from "vitest";
import type { PreparedEntry } from "~/storage/collections.type";
import { PreparedTable } from "./PreparedTable";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { level?: number; count?: number }) => {
      if (key === "prepared.level.title") return `Level ${options?.level}`;
      if (key === "prepared.table.slot-count") return `${options?.count} slots`;
      return key;
    },
  }),
}));

vi.mock("~/state/collections-state", () => ({
  useCollections: () => ({
    preparedBook: {
      setEntry: vi.fn(),
      removeEntry: vi.fn(),
    },
  }),
}));

vi.mock("~/i18n/hooks/useAppI18n", () => ({
  useAppI18n: () => ({
    name: (spell: SpellItemView) => spell.name,
  }),
}));

const fireball = {
  id: 1,
  name: "Fireball",
} as unknown as SpellItemView;

const haste = {
  id: 2,
  name: "Haste",
} as unknown as SpellItemView;

const columns = new Map<number, PreparedEntry[]>(
  Array.from({ length: 10 }, (_, level) => [level, []]),
);
columns.set(1, [
  { entryId: "e1", spellId: 2, state: "used" },
]);
columns.set(3, [
  { entryId: "e2", spellId: 1, state: "ok" },
  { entryId: "e3", spellId: 1, state: "reserved" },
]);

const byId = new Map<number, SpellItemView>([
  [1, fireball],
  [2, haste],
]);

describe("PreparedTable", () => {
  it("hides empty levels by default when showEmptyLevels is false and applies semantic slot classes", () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        {},
        createElement(PreparedTable, {
          bookId: "prepared",
          columns,
          byId,
          mode: "normal",
          showEmptyLevels: false,
        }),
      ),
    );

    expect(html).toContain("Level 1");
    expect(html).toContain("Level 3");
    expect(html).not.toContain("Level 0");
    expect(html).not.toContain("Level 2");
    expect(html).toContain("app-slot-ready");
    expect(html).toContain("app-slot-used");
    expect(html).toContain("app-slot-reserved");
    expect(html).toContain("line-through");
  });

  it("shows an editable exception even when all standard levels are empty", () => {
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, {}, createElement(PreparedTable, {
        bookId: "prepared",
        columns: new Map<number, PreparedEntry[]>([
          [0, []],
          [11, [{ entryId: "high", spellId: 1, state: "used" }]],
        ]),
        byId,
        mode: "edit",
        showEmptyLevels: false,
      })),
    );
    expect(html).not.toContain("Level 0");
    expect(html).toContain("prepared.level.out-of-range");
    expect(html).toContain("prepared.level.correction");
    expect(html).toContain("prepared.entry.edit-title");
    expect(html).toContain("app-slot-used");
  });

  it("renders all ten levels when showEmptyLevels is true", () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        {},
        createElement(PreparedTable, {
          bookId: "prepared",
          columns,
          byId,
          mode: "normal",
          showEmptyLevels: true,
        }),
      ),
    );

    expect(html).toContain("Level 0");
    expect(html).toContain("Level 1");
    expect(html).toContain("Level 3");
    expect(html).toContain("Level 9");
  });

  it("uses pointer-aware visibility for trailing actions in both normal and edit modes", () => {
    const normalHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        {},
        createElement(PreparedTable, {
          bookId: "prepared",
          columns,
          byId,
          mode: "normal",
          showEmptyLevels: false,
        }),
      ),
    );
    const editHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        {},
        createElement(PreparedTable, {
          bookId: "prepared",
          columns,
          byId,
          mode: "edit",
          showEmptyLevels: false,
        }),
      ),
    );

    expect(normalHtml).toContain("app-row-trailing-action");
    expect(normalHtml).not.toContain("sm:opacity-0");
    expect(editHtml).toContain("app-row-trailing-action");
    expect(editHtml).not.toContain("opacity-0");
  });
});
