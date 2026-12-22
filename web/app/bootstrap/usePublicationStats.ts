import { useQuery } from "@tanstack/react-query";
import { getPublicationStats } from "~/api/bootstrap";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";

export function usePublicationStats(enabled = true) {
  const { queryKey } = useAppI18n();
  return useQuery({
    queryKey: ["bootstrap", "publication-stats", queryKey],
    queryFn: ({ signal }) => getPublicationStats(signal),
    enabled,
    retry: false,
    staleTime: Infinity,
  });
}
