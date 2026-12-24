import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { keepPreviousData } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeRulebookScopeKey, useBootstrap } from "./useBootstrap";

const recordedOptions: Array<{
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
      recordedOptions.push(options);
      return {
        data: { items: [] },
        isPending: false,
        isFetching: false,
        error: null,
      };
    },
  };
});

vi.mock("~/state/user-prefs-state", () => ({
  useUserPrefs: () => ({
    state: {
      includePrestige: false,
      selectedRulebookIds: [9, 2, 9, 4],
    },
  }),
}));

vi.mock("~/i18n/hooks/useAppI18n", () => ({
  useAppI18n: () => ({
    lang: "zh",
    queryKey: { lang: "zh", variant: "hans" },
  }),
}));

describe("useBootstrap", () => {
  beforeEach(() => {
    recordedOptions.length = 0;
  });

  it("normalizes rulebook scope keys independently of selection order", () => {
    expect(normalizeRulebookScopeKey([9, 2, 9, 0, -1, 4])).toBe("2,4,9");
    expect(normalizeRulebookScopeKey([4, 9, 2])).toBe("2,4,9");
    expect(normalizeRulebookScopeKey([])).toBe("");
  });

  it("keeps previous data across all bootstrap queries and uses a sorted rulebook key", () => {
    function Probe() {
      useBootstrap();
      return null;
    }

    renderToStaticMarkup(createElement(Probe));

    expect(recordedOptions).toHaveLength(6);
    for (const option of recordedOptions) {
      expect(option.placeholderData).toBe(keepPreviousData);
    }

    const classesQuery = recordedOptions.find(
      (option) =>
        option.queryKey[0] === "bootstrap" && option.queryKey[1] === "classes",
    );
    const domainsQuery = recordedOptions.find(
      (option) =>
        option.queryKey[0] === "bootstrap" && option.queryKey[1] === "domains",
    );

    expect(classesQuery?.queryKey[2]).toMatchObject({
      includePrestige: false,
      rulebookKey: "2,4,9",
      lang: "zh",
      variant: "hans",
    });
    expect(domainsQuery?.queryKey[2]).toMatchObject({
      rulebookKey: "2,4,9",
      lang: "zh",
      variant: "hans",
    });
  });
});
