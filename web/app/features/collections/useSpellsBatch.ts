import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getSpellsBatch } from "~/api/spells";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";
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
} from "./spells-batch-cache";

export function useSpellsBatch(ids: readonly number[]) {
  const { queryKey } = useAppI18n();
  const queryClient = useQueryClient();
  const scopeKey = getSpellsBatchScopeKey(queryKey);

  const [retained, setRetained] = useState<RetainedSpellsBatch>(() => ({
    scopeKey,
    entries: new Map(),
  }));

  const idsKey = normalizeBatchSpellIds(ids).join(",");
  const normalizedIds = useMemo(
    () => (idsKey ? idsKey.split(",").map(Number) : []),
    [idsKey],
  );

  const retainedCoversAll =
    retained.scopeKey === scopeKey &&
    normalizedIds.every((id) => retained.entries.has(id));

  const retainedResolved = useMemo(() => {
    if (!retainedCoversAll) return null;
    return resolveCachedSpellsBatch({
      ids: normalizedIds,
      getCached: (id) => retained.entries.get(id),
    });
  }, [normalizedIds, retained, retainedCoversAll]);

  const resolved =
    retainedResolved ??
    resolveCachedSpellsBatch({
      ids: normalizedIds,
      getCached: (id) => readSpellBatchEntry(queryClient, queryKey, retained, id),
    });

  const uncachedIds = resolved.uncachedIds;
  const uncachedKey = serializeSortedBatchIds(uncachedIds);

  const fetchQuery = useQuery({
    queryKey: [
      "spells-batch-fetch",
      { lang: queryKey.lang, variant: queryKey.variant, ids: uncachedKey },
    ],
    queryFn: async ({ signal }) => {
      const response = await getSpellsBatch(uncachedIds, signal);
      writeSpellsBatchToCache(queryClient, queryKey, response);
      return response;
    },
    enabled: uncachedIds.length > 0,
    staleTime: 0,
    gcTime: 0,
  });

  useEffect(() => {
    setRetained((prev) => retainResolvedSpellsBatch(prev, scopeKey, resolved));
  }, [scopeKey, resolved.items, resolved.missingIds]);

  const state = deriveSpellsBatchQueryState({
    normalizedCount: resolved.normalizedIds.length,
    resolvedCount: resolved.items.length + resolved.missingIds.length,
    uncachedCount: uncachedIds.length,
    query: fetchQuery,
  });

  return {
    items: resolved.items,
    byId: resolved.byId,
    missingIds: resolved.missingIds,
    ...state,
  };
}
