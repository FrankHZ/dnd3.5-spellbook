import { Fragment } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";

type SpellFilterScopeSummaryTranslate = (
  key: string,
  options?: { count?: number; ns: "spell-scope" },
) => string;

type SpellFilterScopeSummaryProps = {
  classCount: number;
  classLabels?: string[];
  domainCount: number;
  domainLabels?: string[];
  level: number | "all" | null;
  rulebookCount: number;
  taxonomyFilterCount?: number;
  componentFilterCount?: number;
  mechanicFilterCount?: number;
  nullLevelMode: "any" | "required";
};

function formatNamedScopeValue(count: number, labels?: string[]) {
  const clean = (labels ?? []).map((item) => item.trim()).filter(Boolean);
  if (clean.length === 0) return String(count);
  if (clean.length <= 2 && clean.length === count) {
    return clean.join(", ");
  }
  const shown = clean.slice(0, 2);
  const remaining = count - shown.length;
  return remaining > 0 ? `${shown.join(", ")} +${remaining}` : shown.join(", ");
}

type SpellFilterScopeSummaryItem = {
  key:
    | "classes"
    | "domains"
    | "level"
    | "taxonomy"
    | "components"
    | "mechanics"
    | "rulebooks";
  label: string;
  value: string;
  isActive: boolean;
};

export function buildSpellFilterScopeSummaryItems({
  classCount,
  classLabels,
  domainCount,
  domainLabels,
  level,
  rulebookCount,
  taxonomyFilterCount = 0,
  componentFilterCount = 0,
  mechanicFilterCount = 0,
  t,
}: SpellFilterScopeSummaryProps & {
  t: SpellFilterScopeSummaryTranslate;
}): SpellFilterScopeSummaryItem[] {
  const items: SpellFilterScopeSummaryItem[] = [];

  if (classCount > 0) {
    items.push({
      key: "classes",
      label: t("labels.classes", { ns: "spell-scope" }),
      value: formatNamedScopeValue(classCount, classLabels),
      isActive: true,
    });
  }

  if (domainCount > 0) {
    items.push({
      key: "domains",
      label: t("labels.domains", { ns: "spell-scope" }),
      value: formatNamedScopeValue(domainCount, domainLabels),
      isActive: true,
    });
  }

  if (typeof level === "number") {
    items.push({
      key: "level",
      label: t("labels.level", { ns: "spell-scope" }),
      value: String(level),
      isActive: true,
    });
  }

  if (taxonomyFilterCount > 0) {
    items.push({
      key: "taxonomy",
      label: t("labels.taxonomy", { ns: "spell-scope" }),
      value: String(taxonomyFilterCount),
      isActive: true,
    });
  }

  if (componentFilterCount > 0) {
    items.push({
      key: "components",
      label: t("labels.components", { ns: "spell-scope" }),
      value: String(componentFilterCount),
      isActive: true,
    });
  }

  if (mechanicFilterCount > 0) {
    items.push({
      key: "mechanics",
      label: t("labels.mechanics", { ns: "spell-scope" }),
      value: String(mechanicFilterCount),
      isActive: true,
    });
  }

  if (rulebookCount > 0) {
    items.push({
      key: "rulebooks",
      label: t("labels.rulebooks", { ns: "spell-scope" }),
      value: String(rulebookCount),
      isActive: true,
    });
  }

  return items;
}

export function SpellFilterScopeSummary({
  classCount,
  classLabels,
  domainCount,
  domainLabels,
  level,
  rulebookCount,
  taxonomyFilterCount = 0,
  componentFilterCount = 0,
  mechanicFilterCount = 0,
  nullLevelMode,
}: SpellFilterScopeSummaryProps) {
  const { t } = useTranslation("spell-scope");
  const summaryItems = buildSpellFilterScopeSummaryItems({
    classCount,
    classLabels,
    domainCount,
    domainLabels,
    level,
    rulebookCount,
    taxonomyFilterCount,
    componentFilterCount,
    mechanicFilterCount,
    nullLevelMode,
    t,
  });

  return (
    <div
      data-testid="spell-filter-scope-summary"
      className="app-scope-surface rounded-md border px-3 py-2 text-xs leading-5 text-muted-foreground"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-semibold text-foreground/80">
          {t("labels.filters")}
        </span>
        {summaryItems.map((item, index) => (
          <Fragment key={item.key}>
            {index > 0 ? (
              <span aria-hidden="true" className="text-muted-foreground/45">
                ·
              </span>
            ) : null}
            <span
              aria-label={`${item.label}: ${item.value}`}
              className="inline-flex min-w-0 max-w-full items-baseline gap-1"
            >
              <span className="shrink-0 text-muted-foreground">
                {item.label}
              </span>
              <span className="min-w-0 truncate">
                <span
                  className={
                    item.isActive
                      ? "font-medium text-foreground/90"
                      : "text-muted-foreground"
                  }
                >
                  {item.value}
                </span>
                {item.key === "rulebooks" ? (
                  <span className="text-muted-foreground">
                    {t("rulebooks.settings-prefix")}
                    <Link
                      to="/publications"
                      className="underline decoration-border underline-offset-2 hover:text-foreground hover:decoration-foreground/60"
                    >
                      {t("rulebooks.publications-link")}
                    </Link>
                    {t("rulebooks.settings-suffix")}
                  </span>
                ) : null}
              </span>
            </span>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
