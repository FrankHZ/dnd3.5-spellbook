import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { getApiErrorDisplayMessage } from "~/api/http";
import { getSpellsByLevel } from "~/api/spells";
import { useBootstrap } from "~/bootstrap/useBootstrap";
import Pager from "~/components/Pager";
import { SpellCard } from "~/components/SpellCard";
import { StatusCard } from "~/components/StatusCard";
import { Card, CardContent } from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import { AdvancedSpellFiltersPanel } from "~/features/spells/AdvancedSpellFiltersPanel";
import { FilterSidebarCard } from "~/features/spells/FilterSidebarCard";
import { SpellFilterScopeSummary } from "~/features/spells/SpellFilterScopeSummary";
import { getCurrentQueryResult } from "~/features/spells/query-result-state";
import {
  countComponentFilters,
  countMechanicFilters,
  countTaxonomyFilters,
} from "~/features/spells/taxonomy-filter-state";
import { useDisplayPrefs } from "~/features/display/useDisplayPrefs";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";

import { PAGE_SIZE } from "../constants";
import { BrowseOptionsToggle } from "./BrowseOptionsToggle";
import { ClassAndDomainSelector } from "./ClassAndDomainSelector";
import { LevelSelector } from "./LevelSelector";
import { useBrowsePrefs } from "./useBrowsePref";
import { useBrowseQueryState } from "./useBrowseQueryState";

export default function BrowsePage() {
  const { queryKey, name } = useAppI18n();
  const boot = useBootstrap();
  const { t } = useTranslation("spell-browse");

  const {
    level,
    classIds,
    domainIds,
    filters,
    page,
    rulebookIds,
    setLevel,
    setClassIds,
    setDomainIds,
    setNormalizedFilters,
    setPage,
    getPageHref,
    hasValidSelection,
  } = useBrowseQueryState();

  const { spellCardDetails, setSpellCardDetails } = useDisplayPrefs();
  const { groupMode, setGroupMode } = useBrowsePrefs();
  const pageSize = PAGE_SIZE;

  const browseQuery = useQuery({
    queryKey: [
      "browse",
      {
        classIds,
        domainIds,
        filters,
        level,
        rulebookIds: rulebookIds.join(","),
        page,
        pageSize,
        ...queryKey,
      },
    ],
    enabled: hasValidSelection,
    queryFn: ({ signal }) =>
      getSpellsByLevel({
        classIds,
        domainIds,
        level: level!,
        rulebookIds: rulebookIds.length ? rulebookIds : undefined,
        filters,
        page,
        pageSize,
        signal,
      }),
    placeholderData: keepPreviousData,
  });

  const validationMessages: string[] = [];
  if (classIds.length === 0 && domainIds.length === 0) {
    validationMessages.push(t("validation.select-class-or-domain"));
  }
  if (level === null) {
    validationMessages.push(t("validation.select-level"));
  }

  const errorMessage = useMemo(() => {
    const err = browseQuery.error;
    if (!err) return null;
    return getApiErrorDisplayMessage(err, t("errors.request-failed"));
  }, [browseQuery.error, t]);

  const currentQuery = getCurrentQueryResult(browseQuery);
  const total = currentQuery.data?.total ?? 0;
  const groups = currentQuery.data?.groups;
  const spellCount =
    groups?.reduce((count, group) => count + group.items.length, 0) ?? 0;
  const hasSpellData = spellCount > 0;

  const classLabels = useMemo(() => {
    const classById = new Map(
      (boot.classes.data?.items ?? []).map((item) => [item.id, item]),
    );
    return classIds
      .map((id) => classById.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .map((item) => name(item));
  }, [boot.classes.data?.items, classIds, name]);

  const domainLabels = useMemo(() => {
    const domainById = new Map(
      (boot.domains.data?.items ?? []).map((item) => [item.id, item]),
    );
    return domainIds
      .map((id) => domainById.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .map((item) => name(item));
  }, [boot.domains.data?.items, domainIds, name]);

  return (
    <div className="page-side">
      <div className="app-filter-layout">
        <FilterSidebarCard>
          <BrowseOptionsToggle
            groupMode={groupMode}
            onGroupModeChange={setGroupMode}
            cardDetailMode={spellCardDetails}
            onCardDetailModeChange={setSpellCardDetails}
          />
          <Separator />
          <ClassAndDomainSelector
            classIds={classIds}
            domainIds={domainIds}
            onChangeClasses={setClassIds}
            onChangeDomains={setDomainIds}
          />
          <Separator />
          <LevelSelector value={level} onChange={setLevel} />
          <Separator />
          <AdvancedSpellFiltersPanel
            value={filters}
            onApply={setNormalizedFilters}
          />
        </FilterSidebarCard>

        <div className="space-y-3">
          <SpellFilterScopeSummary
            classCount={classIds.length}
            classLabels={classLabels}
            domainCount={domainIds.length}
            domainLabels={domainLabels}
            level={level}
            rulebookCount={rulebookIds.length}
            taxonomyFilterCount={countTaxonomyFilters(filters)}
            componentFilterCount={countComponentFilters(filters)}
            mechanicFilterCount={countMechanicFilters(filters)}
            nullLevelMode="required"
          />

          {!hasValidSelection && (
            <StatusCard description={t("validation.choose-scope-and-level")}>
                <ul className="list-disc pl-5 text-sm text-muted-foreground">
                  {validationMessages.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
            </StatusCard>
          )}

          {hasValidSelection && errorMessage && (
            <StatusCard description={errorMessage} />
          )}

          {hasValidSelection && !errorMessage && currentQuery.isPending && (
            <StatusCard description={t("results.loading")} />
          )}

          {hasValidSelection &&
            !errorMessage &&
            !currentQuery.isPending &&
            !hasSpellData && (
              <StatusCard
                description={t("results.empty-for-level", { level })}
              />
            )}

          {hasValidSelection && hasSpellData && (
            <Card className="app-index-surface gap-0 overflow-hidden py-0">
              <CardContent className="space-y-0 px-0 py-0">
                <div className="app-index-toolbar">
                  <Pager
                    page={page}
                    pageSize={pageSize}
                    total={total}
                    onPageChange={setPage}
                    getPageHref={getPageHref}
                  />
                </div>

                <Separator className="my-0" />

                <div className="divide-y">
                  {groupMode === "grouped"
                    ? groups?.map((group) => (
                        <div key={group.level} className="divide-y">
                          <div className="app-index-group-header px-4 py-2 text-sm font-semibold">
                            {t("level.value", {
                              ns: "spell-browse",
                              level: group.level,
                            })}
                          </div>

                          {group.items.map((spell) => (
                            <SpellCard
                              key={`${group.level}-${spell.id}`}
                              spell={spell}
                              showActions={spellCardDetails === "full"}
                            />
                          ))}
                        </div>
                      ))
                    : groups
                        ?.flatMap((group) => group.items)
                        .map((spell) => (
                          <SpellCard
                            key={spell.id}
                            spell={spell}
                            showActions={spellCardDetails === "full"}
                          />
                        ))}
                </div>

                <Separator className="my-0" />

                <div className="app-index-toolbar">
                  <Pager
                    page={page}
                    pageSize={pageSize}
                    total={total}
                    onPageChange={setPage}
                    getPageHref={getPageHref}
                    showRangeText={false}
                  />
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
