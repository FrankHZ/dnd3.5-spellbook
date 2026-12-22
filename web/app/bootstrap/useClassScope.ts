import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getClasses, getPublicationStats } from "~/api/bootstrap";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";
import { useUserPrefs } from "~/state/user-prefs-state";
import { classScope } from "./class-scope";
import type { useBootstrap } from "./useBootstrap";

export function useClassScope(
  boot: ReturnType<typeof useBootstrap>,
  selected: number[],
) {
  const { state } = useUserPrefs();
  const { queryKey } = useAppI18n();
  const { t } = useTranslation("spell-browse");
  const stats = useQuery({
    queryKey: ["bootstrap", "publication-stats", queryKey],
    queryFn: ({ signal }) => getPublicationStats(signal),
    enabled: state.restrictClassSources,
    retry: false,
    staleTime: Infinity,
  });
  // Only raw API responses are cached. Recompute eligibility on every scope change.
  const waiting = state.restrictClassSources && stats.isPending;
  const { candidates, unknown } = classScope(
    waiting ? undefined : boot.classes.data,
    state.restrictClassSources,
    stats.data?.items,
  );
  const books = boot.rulebooks.data?.items.map((book) => book.id) ?? [];
  const identities = useQuery({
    queryKey: ["bootstrap", "class-identities", books, queryKey],
    queryFn: ({ signal }) => getClasses(true, books, signal),
    enabled:
      books.length > 0 &&
      !!boot.classes.data &&
      selected.some((id) => !boot.classById.has(id)),
    staleTime: Infinity,
  });

  function label(id: number, name: string) {
    const text = name || "#" + id;
    if (!waiting && boot.classes.data && !candidates.has(id)) {
      return t("classes.outside", { name: text });
    }
    return unknown.has(id) ? t("classes.unverified", { name: text }) : text;
  }

  const classById = new Map(boot.classById);
  for (const item of identities.data?.items ?? []) classById.set(item.id, item);
  return { candidates, classById, label };
}
