import type { PublicationStats, Rulebook } from "@dnd/contracts";
import { BookOpen, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { getDisplayName, getDisplayNameWithEn } from "~/i18n/display/name";
import { cn } from "~/lib/utils";
import { getPublicationAbbr } from "./publication-groups";

export function PublicationCard({
  rulebook,
  displayName,
  lang,
  classNamesWithEnglish = false,
  selected,
  stats,
  statsPending,
  statsError,
  onCheckedChange,
}: {
  rulebook: Rulebook;
  displayName: string;
  lang: "en" | "zh";
  classNamesWithEnglish?: boolean;
  selected: boolean;
  stats?: PublicationStats;
  statsPending: boolean;
  statsError: boolean;
  onCheckedChange: (id: number, checked: boolean) => void;
}) {
  const { t } = useTranslation("publications");
  const [expanded, setExpanded] = useState(false);
  const [failedCover, setFailedCover] = useState<string>();
  const checkboxId = `publication-rulebook-${rulebook.id}`;
  const listId = `publication-classes-${rulebook.id}`;
  const year = rulebook.publicationDate ?? rulebook.publicationYear;
  const cover =
    rulebook.publicationReviewStatus === "accepted"
      ? rulebook.publicationImage
      : undefined;
  const showCover = cover && failedCover !== cover;
  const abbr = getPublicationAbbr(rulebook);
  const compactAbbr = abbr.length <= 6;
  const classes =
    stats?.classSources?.coverage === "bounded-candidates"
      ? stats.classSources.supported
      : [];
  const preview = expanded ? classes : classes.slice(0, 3);

  return (
    <article
      className={cn(
        "app-publication-card min-w-0 rounded-md border bg-card p-3",
        selected && "app-publication-card-selected",
      )}
    >
      <div className="relative flex items-center gap-3">
        <div className="app-publication-cover flex min-h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-sm border text-muted-foreground">
          {showCover ? (
            <img
              src={cover}
              alt=""
              loading="lazy"
              className="h-14 w-full object-contain"
              onError={() => setFailedCover(cover)}
            />
          ) : compactAbbr ? (
            <span className="px-1 text-center font-mono text-xs font-semibold text-[var(--app-binding-strong)] [overflow-wrap:anywhere]">
              {abbr}
            </span>
          ) : (
            <BookOpen className="size-5" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold leading-5">
            <label
              htmlFor={checkboxId}
              className="cursor-pointer break-words after:absolute after:inset-0"
            >
              {displayName}
            </label>
          </h3>
          <div className="mt-1 flex flex-wrap empty:hidden items-center gap-x-2 text-xs text-muted-foreground">
            {(showCover || !compactAbbr) &&
            abbr.toLowerCase() !== displayName.toLowerCase() ? (
              <span className="break-words font-mono text-sm font-semibold text-[var(--app-binding-strong)]">
                {abbr}
              </span>
            ) : null}
            {year ? <time dateTime={year}>{year}</time> : null}
          </div>
        </div>
        <Checkbox
          id={checkboxId}
          checked={selected}
          aria-label={t("card.select", { name: displayName })}
          onCheckedChange={(value) =>
            onCheckedChange(rulebook.id, value === true)
          }
          className="relative shrink-0"
        />
      </div>

      <div className="mt-2 border-t pt-1.5">
        <div className="flex min-h-6 flex-wrap items-center gap-x-2 text-sm">
          <span className="font-semibold tabular-nums">
            {stats
              ? stats.siteSpellCount.toLocaleString(
                  lang === "zh" ? "zh-CN" : "en-US",
                )
              : "—"}
          </span>
          <span className="text-muted-foreground">
            {t("card.site-entries", { count: stats?.siteSpellCount ?? 0 })}
          </span>
          {rulebook.publicationUrl ? (
            <a
              href={rulebook.publicationUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={t("card.source", { name: displayName })}
              className="ml-auto inline-flex min-h-6 text-xs text-muted-foreground items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ExternalLink className="size-3" aria-hidden="true" />
              {t("actions.source")}
            </a>
          ) : null}
        </div>
        {statsPending && !stats ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {t("card.loading")}
          </p>
        ) : statsError && !stats ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {t("card.unavailable")}
          </p>
        ) : classes.length ? (
          <div className="mt-1.5">
            <p className="text-xs text-muted-foreground">
              {t("card.confirmed-partial")}
            </p>
            <ul id={listId} className="mt-1 flex flex-wrap items-center gap-1">
              {preview.map((source) => (
                <li
                  key={source.variantId}
                  className="max-w-full rounded-sm bg-muted px-1.5 py-1 text-xs leading-4"
                >
                  <span className="break-words">
                    {classNamesWithEnglish
                      ? getDisplayNameWithEn(source, lang)
                      : getDisplayName(source, lang)}
                  </span>
                  {source.prestige ? (
                    <span className="ml-1 text-muted-foreground">
                      {t("card.prestige")}
                    </span>
                  ) : null}
                  {source.listKind === "maneuvers" ? (
                    <span className="ml-1 text-muted-foreground">
                      {t("card.maneuvers")}
                    </span>
                  ) : source.listKind === "infusions" ? (
                    <span className="ml-1 text-muted-foreground">
                      {t("card.infusions")}
                    </span>
                  ) : null}
                </li>
              ))}
              {classes.length > 3 ? (
                <li>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-1 text-xs text-[var(--app-binding-strong)]"
                    aria-expanded={expanded}
                    aria-controls={listId}
                    aria-label={t(
                      expanded ? "card.collapse-label" : "card.expand-label",
                      { name: displayName },
                    )}
                    onClick={() => setExpanded((value) => !value)}
                  >
                    {expanded ? (
                      <ChevronUp className="size-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="size-3.5" aria-hidden="true" />
                    )}
                    {expanded
                      ? t("card.collapse")
                      : t("card.more", { count: classes.length - 3 })}
                  </Button>
                </li>
              ) : null}
            </ul>
          </div>
        ) : (
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t("card.unknown-classes")}
          </p>
        )}
      </div>
    </article>
  );
}
