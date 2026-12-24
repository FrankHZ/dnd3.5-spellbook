import type { SpellBatchResponse, SpellItemView } from "@dnd/contracts";
import type { QueryClient } from "@tanstack/react-query";

export type SpellsBatchI18nKey = {
  lang: string;
  variant: string;
};

export type SpellBatchCacheEntry =
  | { status: "found"; item: SpellItemView }
  | { status: "missing" };

export type RetainedSpellsBatch = {
  scopeKey: string;
  entries: Map<number, SpellBatchCacheEntry>;
};

export type ResolvedSpellsBatch = {
  normalizedIds: number[];
  items: SpellItemView[];
  byId: Map<number, SpellItemView>;
  missingIds: number[];
  uncachedIds: number[];
};

export type SpellsBatchQueryState = {
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  isSuccess: boolean;
};

export function getSpellsBatchScopeKey(queryKey: SpellsBatchI18nKey): string {
  return `${queryKey.lang}\0${queryKey.variant}`;
}

export function spellBatchItemQueryKey(
  queryKey: SpellsBatchI18nKey,
  id: number,
) {
  return ["spell-batch-item", queryKey.lang, queryKey.variant, id] as const;
}

export function normalizeBatchSpellIds(ids: readonly number[]): number[] {
  const seen = new Set<number>();
  const normalized: number[] = [];
  for (const id of ids) {
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    normalized.push(id);
  }
  return normalized;
}

export function serializeSortedBatchIds(ids: readonly number[]): string {
  if (ids.length === 0) return "";
  return [...ids].sort((a, b) => a - b).join(",");
}

export function writeSpellsBatchToCache(
  queryClient: QueryClient,
  queryKey: SpellsBatchI18nKey,
  response: Pick<SpellBatchResponse, "items" | "missingIds">,
): void {
  for (const item of response.items) {
    const entry: SpellBatchCacheEntry = { status: "found", item };
    queryClient.setQueryData<SpellBatchCacheEntry>(
      spellBatchItemQueryKey(queryKey, item.id),
      entry,
    );
  }
  const missingEntry: SpellBatchCacheEntry = { status: "missing" };
  for (const id of response.missingIds) {
    queryClient.setQueryData<SpellBatchCacheEntry>(
      spellBatchItemQueryKey(queryKey, id),
      missingEntry,
    );
  }
}

export function readSpellBatchEntry(
  queryClient: QueryClient,
  queryKey: SpellsBatchI18nKey,
  retained: RetainedSpellsBatch,
  id: number,
): SpellBatchCacheEntry | undefined {
  const cached = queryClient.getQueryData<SpellBatchCacheEntry>(
    spellBatchItemQueryKey(queryKey, id),
  );
  if (cached) return cached;
  if (retained.scopeKey === getSpellsBatchScopeKey(queryKey)) {
    return retained.entries.get(id);
  }
  return undefined;
}

export function resolveCachedSpellsBatch({
  ids,
  getCached,
}: {
  ids: readonly number[];
  getCached: (id: number) => SpellBatchCacheEntry | undefined;
}): ResolvedSpellsBatch {
  const normalizedIds = normalizeBatchSpellIds(ids);
  const items: SpellItemView[] = [];
  const byId = new Map<number, SpellItemView>();
  const missingIds: number[] = [];
  const uncachedIds: number[] = [];

  for (const id of normalizedIds) {
    const entry = getCached(id);
    if (!entry) {
      uncachedIds.push(id);
      continue;
    }
    if (entry.status === "found") {
      items.push(entry.item);
      byId.set(id, entry.item);
    } else {
      missingIds.push(id);
    }
  }

  return {
    normalizedIds,
    items,
    byId,
    missingIds,
    uncachedIds,
  };
}

export function retainResolvedSpellsBatch(
  prev: RetainedSpellsBatch,
  scopeKey: string,
  resolved: Pick<ResolvedSpellsBatch, "items" | "missingIds">,
): RetainedSpellsBatch {
  const scopeChanged = prev.scopeKey !== scopeKey;
  let nextEntries = scopeChanged
    ? new Map<number, SpellBatchCacheEntry>()
    : prev.entries;
  let changed = scopeChanged;

  const ensureMutable = () => {
    if (nextEntries === prev.entries) {
      nextEntries = new Map(prev.entries);
    }
  };

  for (const item of resolved.items) {
    const existing = nextEntries.get(item.id);
    if (existing?.status === "found" && existing.item === item) continue;
    ensureMutable();
    nextEntries.set(item.id, { status: "found", item });
    changed = true;
  }

  for (const id of resolved.missingIds) {
    const existing = nextEntries.get(id);
    if (existing?.status === "missing") continue;
    ensureMutable();
    nextEntries.set(id, { status: "missing" });
    changed = true;
  }

  if (!changed) return prev;
  return { scopeKey, entries: nextEntries };
}

export function deriveSpellsBatchQueryState({
  normalizedCount,
  resolvedCount,
  uncachedCount,
  query,
}: {
  normalizedCount: number;
  resolvedCount: number;
  uncachedCount: number;
  query: {
    isPending: boolean;
    isFetching: boolean;
    isError: boolean;
    isSuccess: boolean;
  };
}): SpellsBatchQueryState {
  if (normalizedCount === 0) {
    return {
      isLoading: false,
      isFetching: false,
      isError: false,
      isSuccess: false,
    };
  }

  if (uncachedCount === 0) {
    return {
      isLoading: false,
      isFetching: false,
      isError: false,
      isSuccess: true,
    };
  }

  return {
    isLoading: query.isPending && resolvedCount === 0,
    isFetching: query.isFetching,
    isError: query.isError,
    isSuccess: query.isSuccess && !query.isFetching && !query.isError,
  };
}
