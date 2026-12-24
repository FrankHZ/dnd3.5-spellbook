import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SpellItemView } from "@dnd/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deriveSpellsBatchQueryState,
  getSpellsBatchScopeKey,
  normalizeBatchSpellIds,
  readSpellBatchEntry,
  resolveCachedSpellsBatch,
  retainResolvedSpellsBatch,
  serializeSortedBatchIds,
  writeSpellsBatchToCache,
  type RetainedSpellsBatch,
  type SpellsBatchI18nKey,
} from "./spells-batch-cache";
import { useSpellsBatch } from "./useSpellsBatch";

const getSpellsBatchMock = vi.fn();
let mockI18nQueryKey: SpellsBatchI18nKey = { lang: "en", variant: "" };

vi.mock("~/api/spells", () => ({
  getSpellsBatch: (...args: unknown[]) => getSpellsBatchMock(...args),
}));

vi.mock("~/i18n/hooks/useAppI18n", () => ({
  useAppI18n: () => ({
    queryKey: mockI18nQueryKey,
  }),
}));

function spell(id: number, name: string): SpellItemView {
  return { id, name } as unknown as SpellItemView;
}

const enKey: SpellsBatchI18nKey = { lang: "en", variant: "" };
const zhKey: SpellsBatchI18nKey = { lang: "zh", variant: "hans" };

describe("spells-batch-cache", () => {
  beforeEach(() => {
    getSpellsBatchMock.mockReset();
    mockI18nQueryKey = enKey;
  });

  it("normalizes unique positive integer IDs in order and serializes sorted fetch keys", () => {
    expect(normalizeBatchSpellIds([5, 0, -2, 3, 5, 1.5, 9])).toEqual([5, 3, 9]);
    expect(serializeSortedBatchIds([5, 3, 9])).toBe("3,5,9");
    expect(serializeSortedBatchIds([])).toBe("");
  });

  it("resolves deletions from cache with zero uncached IDs and no loading state", () => {
    const queryClient = new QueryClient();
    const s1 = spell(1, "Magic Missile");
    const s2 = spell(2, "Fireball");
    const s3 = spell(3, "Haste");
    const emptyRetained: RetainedSpellsBatch = {
      scopeKey: getSpellsBatchScopeKey(enKey),
      entries: new Map(),
    };

    writeSpellsBatchToCache(queryClient, enKey, {
      items: [s1, s2, s3],
      missingIds: [],
    });

    const afterDelete = resolveCachedSpellsBatch({
      ids: [3, 1],
      getCached: (id) =>
        readSpellBatchEntry(queryClient, enKey, emptyRetained, id),
    });

    expect(afterDelete.uncachedIds).toEqual([]);
    expect(afterDelete.items.map((item) => item.id)).toEqual([3, 1]);
    expect(afterDelete.byId.get(1)).toBe(s1);
    expect(afterDelete.byId.get(2)).toBeUndefined();
    expect(afterDelete.byId.get(3)).toBe(s3);
    expect(
      deriveSpellsBatchQueryState({
        normalizedCount: afterDelete.normalizedIds.length,
        resolvedCount: afterDelete.items.length + afterDelete.missingIds.length,
        uncachedCount: afterDelete.uncachedIds.length,
        query: {
          isPending: true,
          isFetching: false,
          isError: false,
          isSuccess: false,
        },
      }),
    ).toEqual({
      isLoading: false,
      isFetching: false,
      isError: false,
      isSuccess: true,
    });
  });

  it("requests only newly added IDs while keeping already-loaded spells visible", () => {
    const queryClient = new QueryClient();
    const s1 = spell(1, "Magic Missile");
    const s2 = spell(2, "Fireball");
    const emptyRetained: RetainedSpellsBatch = {
      scopeKey: getSpellsBatchScopeKey(enKey),
      entries: new Map(),
    };

    writeSpellsBatchToCache(queryClient, enKey, {
      items: [s1, s2],
      missingIds: [999],
    });

    const withAddition = resolveCachedSpellsBatch({
      ids: [1, 2, 4, 999],
      getCached: (id) =>
        readSpellBatchEntry(queryClient, enKey, emptyRetained, id),
    });

    expect(withAddition.items.map((item) => item.id)).toEqual([1, 2]);
    expect(withAddition.missingIds).toEqual([999]);
    expect(withAddition.uncachedIds).toEqual([4]);

    expect(
      deriveSpellsBatchQueryState({
        normalizedCount: withAddition.normalizedIds.length,
        resolvedCount:
          withAddition.items.length + withAddition.missingIds.length,
        uncachedCount: withAddition.uncachedIds.length,
        query: {
          isPending: true,
          isFetching: true,
          isError: false,
          isSuccess: false,
        },
      }),
    ).toEqual({
      isLoading: false,
      isFetching: true,
      isError: false,
      isSuccess: false,
    });
  });

  it("retains mounted entries across queryClient GC eviction and resets on locale change", () => {
    const queryClient = new QueryClient();
    const s1 = spell(1, "Magic Missile");
    const s2 = spell(2, "Fireball");
    const enScope = getSpellsBatchScopeKey(enKey);
    const zhScope = getSpellsBatchScopeKey(zhKey);

    writeSpellsBatchToCache(queryClient, enKey, {
      items: [s1, s2],
      missingIds: [77],
    });

    const initialRetained: RetainedSpellsBatch = {
      scopeKey: enScope,
      entries: new Map(),
    };
    const initialResolved = resolveCachedSpellsBatch({
      ids: [1, 2, 77],
      getCached: (id) =>
        readSpellBatchEntry(queryClient, enKey, initialRetained, id),
    });

    const retained = retainResolvedSpellsBatch(
      initialRetained,
      enScope,
      initialResolved,
    );
    expect(
      retainResolvedSpellsBatch(retained, enScope, {
        items: [s1],
        missingIds: [],
      }),
    ).toBe(retained);

    // Simulate TanStack Query gcTime eviction while the detail page remains open.
    queryClient.clear();

    const afterEvictionAndDelete = resolveCachedSpellsBatch({
      ids: [1, 77],
      getCached: (id) =>
        readSpellBatchEntry(queryClient, enKey, retained, id),
    });
    expect(afterEvictionAndDelete.uncachedIds).toEqual([]);
    expect(afterEvictionAndDelete.items).toEqual([s1]);
    expect(afterEvictionAndDelete.missingIds).toEqual([77]);

    // Switching language ignores English retained entries and triggers a cold load.
    const afterLocaleSwitch = resolveCachedSpellsBatch({
      ids: [1, 77],
      getCached: (id) =>
        readSpellBatchEntry(queryClient, zhKey, retained, id),
    });
    expect(afterLocaleSwitch.items).toEqual([]);
    expect(afterLocaleSwitch.missingIds).toEqual([]);
    expect(afterLocaleSwitch.uncachedIds).toEqual([1, 77]);
    expect(
      deriveSpellsBatchQueryState({
        normalizedCount: afterLocaleSwitch.normalizedIds.length,
        resolvedCount: 0,
        uncachedCount: afterLocaleSwitch.uncachedIds.length,
        query: {
          isPending: true,
          isFetching: true,
          isError: false,
          isSuccess: false,
        },
      }),
    ).toEqual({
      isLoading: true,
      isFetching: true,
      isError: false,
      isSuccess: false,
    });

    const resetRetained = retainResolvedSpellsBatch(retained, zhScope, {
      items: [],
      missingIds: [],
    });
    expect(resetRetained.scopeKey).toBe(zhScope);
    expect(resetRetained.entries.size).toBe(0);
  });

  it("useSpellsBatch serves cached subsets without loading or fetching", () => {
    const queryClient = new QueryClient();
    const s1 = spell(1, "Magic Missile");
    const s2 = spell(2, "Fireball");
    const s3 = spell(3, "Haste");
    writeSpellsBatchToCache(queryClient, enKey, {
      items: [s1, s2, s3],
      missingIds: [],
    });

    let snapshot!: ReturnType<typeof useSpellsBatch>;
    function Probe({ ids }: { ids: number[] }) {
      snapshot = useSpellsBatch(ids);
      return null;
    }

    renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(Probe, { ids: [1, 3] }),
      ),
    );

    expect(getSpellsBatchMock).not.toHaveBeenCalled();
    expect(snapshot.items.map((item) => item.id)).toEqual([1, 3]);
    expect(snapshot.byId.get(1)).toBe(s1);
    expect(snapshot.byId.get(2)).toBeUndefined();
    expect(snapshot.byId.get(3)).toBe(s3);
    expect(snapshot.missingIds).toEqual([]);
    expect(snapshot.isLoading).toBe(false);
    expect(snapshot.isFetching).toBe(false);
    expect(snapshot.isError).toBe(false);
    expect(snapshot.isSuccess).toBe(true);
  });
});
