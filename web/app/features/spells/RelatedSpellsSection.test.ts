import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SpellDetailView } from "@dnd/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RelatedSpellsSection, {
  keepSameSpellRelatedPlaceholder,
} from "./RelatedSpellsSection";

const recordedQueryOptions: Array<{
  queryKey: readonly unknown[];
  placeholderData?: unknown;
}> = [];

vi.mock("@tanstack/react-query", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-query")>(
    "@tanstack/react-query",
  );
  return {
    ...actual,
    useQuery: (options: {
      queryKey: readonly unknown[];
      placeholderData?: unknown;
    }) => {
      recordedQueryOptions.push(options);
      return {
        data: { sameName: [], variants: [] },
        isLoading: false,
        isError: false,
      };
    },
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("~/i18n/hooks/useAppI18n", () => ({
  useAppI18n: () => ({
    lang: "zh",
    queryKey: { lang: "zh", variant: "hant" },
    name: (item: { name: string }) => item.name,
  }),
}));

vi.mock("~/state/user-prefs-state", () => ({
  useUserPrefs: () => ({
    state: {
      selectedRulebookIds: [1, 2],
    },
  }),
}));

describe("RelatedSpellsSection", () => {
  beforeEach(() => {
    recordedQueryOptions.length = 0;
  });

  it("keeps previous related data only when staying on the same spell", () => {
    const previous = { sameName: [], variants: [] };

    expect(
      keepSameSpellRelatedPlaceholder(42, previous, [
        "spell-related",
        { id: 42, lang: "zh", variant: "hans" },
      ]),
    ).toBe(previous);

    expect(
      keepSameSpellRelatedPlaceholder(99, previous, [
        "spell-related",
        { id: 42, lang: "zh", variant: "hans" },
      ]),
    ).toBeUndefined();

    expect(
      keepSameSpellRelatedPlaceholder(42, previous, undefined),
    ).toBeUndefined();
  });

  it("includes both lang and variant in the related spells query key", () => {
    const spell = {
      id: 42,
      name: "Fireball",
      i18n: { name: "火球術" },
    } as unknown as SpellDetailView;

    renderToStaticMarkup(createElement(RelatedSpellsSection, { spell }));

    expect(recordedQueryOptions).toHaveLength(1);
    expect(recordedQueryOptions[0]?.queryKey[1]).toMatchObject({
      id: 42,
      lang: "zh",
      variant: "hant",
      rulebookIds: [1, 2],
    });
  });
});
