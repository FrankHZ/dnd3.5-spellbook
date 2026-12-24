import type { DomainView } from "@dnd/contracts";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getDomains } from "~/api/bootstrap";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";
import { useUserPrefs } from "~/state/user-prefs-state";
import { domainScope } from "./source-scope";
import type { useBootstrap } from "./useBootstrap";
import { usePublicationStats } from "./usePublicationStats";

export function useDomainScope(
  boot: ReturnType<typeof useBootstrap>,
  selected: number[],
) {
  const {
    state: { restrictDomainSources: restrict },
  } = useUserPrefs();
  const { queryKey, name } = useAppI18n();
  const { t } = useTranslation("spell-browse");
  const stats = usePublicationStats(restrict);
  // Never offer the previous language or book set during a scope change.
  const available = boot.domains.isPlaceholderData
    ? undefined
    : boot.domains.data;
  const waiting = restrict && stats.isPending;
  const { candidates, unknown } = domainScope(
    waiting ? undefined : available,
    restrict,
    stats.data?.items,
  );
  const books = boot.rulebooks.data?.items.map((book) => book.id) ?? [];
  const identities = useQuery({
    queryKey: ["bootstrap", "domain-identities", books, queryKey],
    queryFn: ({ signal }) => getDomains(books, signal),
    enabled:
      !!available &&
      books.length > 0 &&
      selected.some((id) => !boot.domainById.has(id)),
    staleTime: Infinity,
  });
  const byId = new Map(boot.domainById);
  for (const item of identities.data?.items ?? []) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  function label(id: number, format: (item: DomainView) => string = name) {
    const item = byId.get(id);
    const text = (item && format(item)) || "#" + id;
    if (available && !waiting && !candidates.has(id))
      return t("classes.outside", { name: text });
    return unknown.has(id) ? t("classes.unverified", { name: text }) : text;
  }
  return { candidates, label };
}
