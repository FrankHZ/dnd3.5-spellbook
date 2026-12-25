import type {
  PublicationCategory,
  PublicationStats,
  Rulebook,
} from "@dnd/contracts";
import {
  ArrowUpDown,
  Check,
  ScrollText,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useBootstrap } from "~/bootstrap/useBootstrap";
import { PageHeader } from "~/components/PageHeader";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Switch } from "~/components/ui/switch";
import { StatusCard } from "~/components/StatusCard";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { usePublicationStats } from "~/bootstrap/usePublicationStats";
import { PublicationCard } from "./PublicationCard";
import { useDisplayPrefs } from "~/features/display/useDisplayPrefs";
import { getRulebookDisplay } from "~/i18n/display/rulebook";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";
import { useMetaI18n } from "~/i18n/hooks/useMetaI18n";
import { cn } from "~/lib/utils";
import { DEFAULT_STATE } from "~/storage/userPrefs";
import { useUserPrefs } from "~/state/user-prefs-state";

import {
  groupRulebooksByPublication,
  type PublicationCategoryGroup,
  type PublicationSort,
} from "./publication-groups";
import { getPublicationQueryState } from "./publication-query-state";

function getCheckState(rulebooks: Rulebook[], selected: Set<number>) {
  const total = rulebooks.length;
  let count = 0;
  for (const rulebook of rulebooks) {
    if (selected.has(rulebook.id)) count++;
  }

  return {
    total,
    count,
    all: total > 0 && count === total,
    some: count > 0 && count < total,
  };
}

function matchesRulebookQuery(
  rulebook: Rulebook,
  displayName: string,
  query: string,
) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;

  return [
    rulebook.abbr,
    rulebook.displayAbbr,
    rulebook.name,
    rulebook.displayName,
    displayName,
    rulebook.publicationFamily,
    rulebook.publicationYear,
    rulebook.publicationDate,
  ]
    .filter((value): value is string => Boolean(value))
    .some((value) => value.toLowerCase().includes(needle));
}

function usePublicationRulebooks() {
  const { lang } = useAppI18n();
  const meta = useMetaI18n();
  const { state } = useUserPrefs();
  const boot = useBootstrap(state.includePrestige);
  const rulebooks = boot.rulebooks.data?.items ?? [];

  const displayRulebook = useMemo(
    () => (rulebook: Rulebook) => getRulebookDisplay(meta, rulebook, lang),
    [lang, meta],
  );

  return {
    boot,
    rulebooks,
    displayRulebook,
  };
}

function CategoryLabel({ category }: { category: PublicationCategory }) {
  const { t } = useTranslation("publications");
  switch (category) {
    case "core":
      return <>{t("categories.core")}</>;
    case "supplement":
      return <>{t("categories.supplement")}</>;
    case "setting":
      return <>{t("categories.setting")}</>;
    case "magazine":
      return <>{t("categories.magazine")}</>;
    case "other":
      return <>{t("categories.other")}</>;
  }
}

type PublicationCardStats = Map<number, PublicationStats>;

function PublicationGrid({
  rulebooks,
  selectedRulebookSet,
  onRulebookCheckedChange,
  stats,
}: {
  rulebooks: Rulebook[];
  selectedRulebookSet: Set<number>;
  onRulebookCheckedChange: (id: number, checked: boolean) => void;
  stats: PublicationCardStats;
}) {
  const { lang } = useAppI18n();
  const displayPrefs = useDisplayPrefs();
  const meta = useMetaI18n();
  return (
    <FieldGroup className="grid grid-cols-1 gap-2 p-2 min-[360px]:grid-cols-2 min-[540px]:grid-cols-[repeat(auto-fill,minmax(13.25rem,1fr))]">
      {rulebooks.map((rulebook) => (
        <PublicationCard
          key={rulebook.id}
          rulebook={rulebook}
          displayName={getRulebookDisplay(meta, rulebook, lang).name}
          lang={lang}
          meta={meta}
          sourceNamesWithEnglish={
            displayPrefs.zhDisplay.classDomainLabelsWithEnglish
          }
          selected={selectedRulebookSet.has(rulebook.id)}
          onCheckedChange={onRulebookCheckedChange}
          stats={stats.get(rulebook.id)}
        />
      ))}
    </FieldGroup>
  );
}

function PublicationFamilyCard({
  category,
  family,
  selectedRulebookSet,
  onGroupCheckedChange,
  onRulebookCheckedChange,
  stats,
}: {
  category: PublicationCategory;
  family: PublicationCategoryGroup["families"][number];
  selectedRulebookSet: Set<number>;
  onGroupCheckedChange: (rulebooks: Rulebook[], checked: boolean) => void;
  onRulebookCheckedChange: (id: number, checked: boolean) => void;
  stats: PublicationCardStats;
}) {
  const st = getCheckState(family.rulebooks, selectedRulebookSet);
  const checkboxId = `publication-family-${category}-${family.key}`;

  return (
    <section className="border-t first:border-t-0">
      <div className="app-publication-family-header flex items-center justify-between gap-4 px-3 py-1.5">
        <Field orientation="horizontal" className="min-w-0">
          <Checkbox
            id={checkboxId}
            checked={st.all ? true : st.some ? "indeterminate" : false}
            onCheckedChange={(value) =>
              onGroupCheckedChange(family.rulebooks, Boolean(value))
            }
          />
          <FieldLabel
            htmlFor={checkboxId}
            className="min-w-0 select-text text-sm font-medium text-foreground"
          >
            <span className="truncate">{family.label}</span>
          </FieldLabel>
        </Field>
        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
          {st.count}/{st.total}
        </span>
      </div>

      <PublicationGrid
        rulebooks={family.rulebooks}
        selectedRulebookSet={selectedRulebookSet}
        onRulebookCheckedChange={onRulebookCheckedChange}
        stats={stats}
      />
    </section>
  );
}

function PublicationCategorySection({
  group,
  selectedRulebookSet,
  onGroupCheckedChange,
  onRulebookCheckedChange,
  stats,
}: {
  group: PublicationCategoryGroup;
  selectedRulebookSet: Set<number>;
  onGroupCheckedChange: (rulebooks: Rulebook[], checked: boolean) => void;
  onRulebookCheckedChange: (id: number, checked: boolean) => void;
  stats: PublicationCardStats;
}) {
  const st = getCheckState(group.rulebooks, selectedRulebookSet);
  const checkboxId = `publication-category-${group.key}`;
  const hasMultipleFamilies = group.families.length > 1;

  return (
    <section className="app-publication-section overflow-hidden rounded-md border bg-card shadow-xs">
      <div className="app-publication-category-header flex items-center justify-between gap-4 px-3 py-1.5">
        <Field orientation="horizontal" className="min-w-0">
          <Checkbox
            id={checkboxId}
            checked={st.all ? true : st.some ? "indeterminate" : false}
            onCheckedChange={(value) =>
              onGroupCheckedChange(group.rulebooks, Boolean(value))
            }
          />
          <FieldLabel
            htmlFor={checkboxId}
            className="min-w-0 select-text text-base font-semibold text-foreground"
          >
            <CategoryLabel category={group.key} />
          </FieldLabel>
        </Field>
        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
          {st.count}/{st.total}
        </span>
      </div>

      {hasMultipleFamilies ? (
        <div>
          {group.families.map((family) => (
            <PublicationFamilyCard
              key={family.key}
              category={group.key}
              family={family}
              selectedRulebookSet={selectedRulebookSet}
              onGroupCheckedChange={onGroupCheckedChange}
              onRulebookCheckedChange={onRulebookCheckedChange}
              stats={stats}
            />
          ))}
        </div>
      ) : (
        <PublicationGrid
          rulebooks={group.rulebooks}
          selectedRulebookSet={selectedRulebookSet}
          onRulebookCheckedChange={onRulebookCheckedChange}
          stats={stats}
        />
      )}
    </section>
  );
}

export default function PublicationScopePage() {
  const { t } = useTranslation("publications");
  const { state, setState } = useUserPrefs();
  const { boot, rulebooks, displayRulebook } = usePublicationRulebooks();
  const statsQuery = usePublicationStats();
  const stats = useMemo<PublicationCardStats>(
    () =>
      new Map(
        (statsQuery.data?.items ?? []).map((row) => [row.rulebookId, row]),
      ),
    [statsQuery.data],
  );
  const [query, setQuery] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [sort, setSort] = useState<PublicationSort>("date");
  const selectedRulebookSet = useMemo(
    () => new Set(state.selectedRulebookIds),
    [state.selectedRulebookIds],
  );

  const visibleRulebooks = useMemo(
    () =>
      rulebooks.filter(
        (rulebook) =>
          (!selectedOnly || selectedRulebookSet.has(rulebook.id)) &&
          matchesRulebookQuery(rulebook, displayRulebook(rulebook).name, query),
      ),
    [displayRulebook, query, rulebooks, selectedOnly, selectedRulebookSet],
  );
  const groups = useMemo(
    () => groupRulebooksByPublication(visibleRulebooks, sort),
    [sort, visibleRulebooks],
  );
  const visibleState = getCheckState(visibleRulebooks, selectedRulebookSet);

  function setRulebookIds(ids: number[], checked: boolean) {
    setState((current) => {
      const next = new Set(current.selectedRulebookIds);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return {
        ...current,
        selectedRulebookIds: Array.from(next).sort((a, b) => a - b),
      };
    });
  }

  function setRulebookGroup(rulebooksToUpdate: Rulebook[], checked: boolean) {
    setRulebookIds(
      rulebooksToUpdate.map((rulebook) => rulebook.id),
      checked,
    );
  }

  function setOneRulebook(id: number, checked: boolean) {
    setRulebookIds([id], checked);
  }

  const activeFilters =
    Number(state.restrictClassSources) + Number(state.restrictDomainSources);

  function resetDefaults() {
    setState((current) => ({
      ...current,
      restrictClassSources: DEFAULT_STATE.restrictClassSources,
      restrictDomainSources: DEFAULT_STATE.restrictDomainSources,
      selectedRulebookIds: DEFAULT_STATE.selectedRulebookIds,
    }));
  }

  const { isLoading, isError } = getPublicationQueryState(boot);
  const statsNotice = statsQuery.isPending
    ? t("status.stats-loading")
    : statsQuery.isError && !statsQuery.data
      ? t("status.stats-unavailable")
      : null;

  return (
    <div className="page-wide space-y-3 px-2 sm:px-4">
      <PageHeader
        className="grid grid-cols-[1fr_auto] items-start gap-2"
        title={t("page.title")}
        description={
          <span className="max-sm:sr-only">{t("page.description")}</span>
        }
        actions={
          <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
            {t("summary.selected", {
              selected: state.selectedRulebookIds.length,
              total: rulebooks.length,
            })}
          </span>
        }
      />

      <div className="space-y-2">
        <section className="app-publication-controls flex flex-col gap-2 rounded-md border bg-card p-2 shadow-xs lg:flex-row lg:items-center">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative basis-full sm:min-w-40 sm:flex-1">
              <Input
                className={query ? "pr-8" : undefined}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("controls.search-placeholder")}
                aria-label={t("controls.search-label")}
              />
              {query ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("actions.clear-search")}
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </Button>
              ) : null}
            </div>
            <Select
              value={sort}
              onValueChange={(value) => setSort(value as PublicationSort)}
            >
              <SelectTrigger
                aria-label={t("controls.sort-label")}
                className="min-w-fit flex-auto sm:w-48 sm:flex-none"
              >
                <ArrowUpDown
                  className="hidden size-4 sm:block"
                  aria-hidden="true"
                />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="date">{t("sort.date")}</SelectItem>
                <SelectItem value="abbr">{t("sort.abbr")}</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant={selectedOnly ? "secondary" : "ghost"}
              aria-pressed={selectedOnly}
              data-active={selectedOnly}
              onClick={() => setSelectedOnly((current) => !current)}
              className="data-[active=true]:bg-accent data-[active=true]:text-accent-foreground"
            >
              <Check className="hidden min-[380px]:block" aria-hidden="true" />
              {t("controls.selected-only")}
            </Button>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  id="source-options"
                  aria-label={
                    activeFilters
                      ? t("controls.source-options-on", {
                          total: activeFilters,
                        })
                      : t("controls.source-options")
                  }
                  type="button"
                  variant={activeFilters ? "secondary" : "ghost"}
                  data-active={activeFilters > 0}
                  className="gap-1 px-2 data-[active=true]:text-primary"
                >
                  <SlidersHorizontal
                    className="hidden min-[380px]:block"
                    aria-hidden="true"
                  />
                  {t("controls.source-options")}
                  <span className="tabular-nums">{activeFilters}/2</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                collisionPadding={12}
                aria-label={t("controls.source-options")}
                className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-2.5rem)] overflow-y-auto"
              >
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="restrict-class-sources"
                    className="text-sm font-medium"
                  >
                    {t("controls.class-sources")}
                  </label>
                  <Switch
                    id="restrict-class-sources"
                    aria-describedby="class-sources-hint"
                    checked={state.restrictClassSources}
                    onCheckedChange={(checked) =>
                      setState((current) => ({
                        ...current,
                        restrictClassSources: checked,
                      }))
                    }
                  />
                </div>
                <p
                  id="class-sources-hint"
                  className="mt-2 text-sm text-muted-foreground"
                >
                  {t("controls.class-sources-hint")}
                </p>
                <div className="mt-3 border-t pt-3">
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="restrict-domain-sources"
                      className="text-sm font-medium"
                    >
                      {t("controls.domain-sources")}
                    </label>
                    <Switch
                      id="restrict-domain-sources"
                      aria-describedby="domain-sources-hint"
                      checked={state.restrictDomainSources}
                      onCheckedChange={(checked) =>
                        setState((current) => ({
                          ...current,
                          restrictDomainSources: checked,
                        }))
                      }
                    />
                  </div>
                  <p
                    id="domain-sources-hint"
                    className="mt-2 text-sm text-muted-foreground"
                  >
                    {t("controls.domain-sources-hint")}
                  </p>
                </div>
              </PopoverContent>
            </Popover>
          </div>
          <div className="flex flex-wrap items-center gap-1 max-sm:[&>button]:px-2 max-sm:[&>button]:text-xs">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={visibleRulebooks.length === 0}
              onClick={() => setRulebookGroup(visibleRulebooks, true)}
            >
              {t("actions.select-visible")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={visibleRulebooks.length === 0}
              onClick={() => setRulebookGroup(visibleRulebooks, false)}
            >
              {t("actions.clear-visible")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetDefaults}
            >
              {t("actions.reset-defaults")}
            </Button>
            {query ? (
              <div
                className={cn(
                  "ml-auto text-sm tabular-nums text-muted-foreground",
                  visibleRulebooks.length === 0 && "text-destructive",
                )}
              >
                {t("summary.visible", {
                  selected: visibleState.count,
                  total: visibleState.total,
                })}
              </div>
            ) : null}
          </div>
        </section>

        <p className="flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
          <ScrollText className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {/* Reserve the wrapped explanation's height while counts load. */}
          <span className="grid">
            <span className={cn("col-start-1 row-start-1", statsNotice && "invisible")}>
              {t("summary.entries-description")}
            </span>
            {statsNotice && <span className="col-start-1 row-start-1">{statsNotice}</span>}
          </span>
        </p>

        {isLoading ? (
          <StatusCard
            title={t("status.loading-title")}
            description={t("status.loading-description")}
          />
        ) : isError ? (
          <StatusCard
            title={t("status.error-title")}
            description={t("status.error-description")}
          />
        ) : groups.length === 0 ? (
          <StatusCard
            title={
              selectedOnly && !query
                ? t("status.empty-selected-title")
                : t("status.empty-title")
            }
            description={
              selectedOnly && !query
                ? t("status.empty-selected-description")
                : t("status.empty-description")
            }
            actions={
              query || selectedOnly ? (
                <div className="flex flex-wrap gap-2">
                  {query ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setQuery("")}
                    >
                      {t("actions.clear-search")}
                    </Button>
                  ) : null}
                  {selectedOnly ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedOnly(false)}
                    >
                      {t("actions.show-all")}
                    </Button>
                  ) : null}
                </div>
              ) : null
            }
          />
        ) : (
          <div className="space-y-3">
            {groups.map((group) => (
              <PublicationCategorySection
                key={group.key}
                group={group}
                selectedRulebookSet={selectedRulebookSet}
                onGroupCheckedChange={setRulebookGroup}
                onRulebookCheckedChange={setOneRulebook}
                stats={stats}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
