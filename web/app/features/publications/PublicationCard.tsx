import type { PublicationStats, Rulebook } from "@dnd/contracts";
import { ChevronDown, ExternalLink, ScrollText, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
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
  onCheckedChange,
}: {
  rulebook: Rulebook;
  displayName: string;
  lang: "en" | "zh";
  classNamesWithEnglish?: boolean;
  selected: boolean;
  stats?: PublicationStats;
  onCheckedChange: (id: number, checked: boolean) => void;
}) {
  const { t } = useTranslation("publications");
  const [failedCover, setFailedCover] = useState<string>();
  const checkboxId = `publication-rulebook-${rulebook.id}`;
  const date = rulebook.publicationDate ?? rulebook.publicationYear;
  const cover =
    rulebook.publicationReviewStatus === "accepted"
      ? rulebook.publicationImage
      : undefined;
  const abbr = getPublicationAbbr(rulebook);
  const classes =
    stats?.classSources?.coverage === "bounded-candidates"
      ? stats.classSources.supported
      : [];
  const displayClass = classNamesWithEnglish
    ? getDisplayNameWithEn
    : getDisplayName;
  const entries = t("card.site-entries", { count: stats?.siteSpellCount ?? 0 });

  return (
    <article
      className={cn(
        "app-publication-card @container relative flex h-[5.75rem] min-w-0 flex-col rounded-md border bg-card px-2 py-1 min-[360px]:max-[540px]:h-[6.5rem]",
        selected && "app-publication-card-selected",
      )}
    >
      <div className="flex h-[1.125rem] items-center gap-1 @min-[13rem]:gap-2">
        <span
          className="truncate font-mono text-xs font-semibold text-[var(--app-binding-strong)] @max-[13rem]:text-[0.6875rem]"
          title={abbr}
        >
          {abbr}
        </span>
        {date ? (
          <time
            className="shrink-0 text-xs tabular-nums text-muted-foreground"
            dateTime={date}
            title={date}
          >
            {date.slice(0, 4)}
            <span
              className={abbr.length > 6 ? "@max-[13rem]:sr-only" : undefined}
            >
              {date.slice(4)}
            </span>
          </time>
        ) : null}
        <Checkbox
          id={checkboxId}
          checked={selected}
          aria-label={t("card.select", { name: displayName })}
          onCheckedChange={(value) =>
            onCheckedChange(rulebook.id, value === true)
          }
          className="relative z-10 ml-auto shrink-0"
        />
      </div>
      <h3 className="mt-0.5 min-w-0 text-sm font-semibold leading-[1.125rem] min-[360px]:max-[540px]:leading-4">
        <label
          htmlFor={checkboxId}
          title={displayName}
          className="line-clamp-2 cursor-pointer break-words after:absolute after:inset-0 min-[360px]:max-[540px]:line-clamp-3"
        >
          {displayName}
        </label>
      </h3>
      <div className="mt-auto flex h-6 items-center gap-1 text-xs text-muted-foreground @min-[13rem]:gap-2">
        {cover && failedCover !== cover ? (
          <img
            src={cover}
            alt=""
            loading="lazy"
            className="app-publication-cover h-6 w-[1.125rem] shrink-0 rounded-xs border object-contain"
            onError={() => setFailedCover(cover)}
          />
        ) : null}
        <span
          className="inline-flex shrink-0 items-center gap-1 tabular-nums"
          title={entries}
        >
          <ScrollText className="size-3.5" aria-hidden="true" />
          <span>{stats ? stats.siteSpellCount.toLocaleString(lang) : "—"}</span>
          <span className="sr-only">{entries}</span>
        </span>
        {classes.length ? (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="relative min-w-0 shrink gap-0.5 text-[var(--app-binding-strong)] has-[>svg]:px-0.5"
                aria-label={t("card.expand-label", { name: displayName })}
              >
                <span className="inline-flex items-center gap-1 @min-[13rem]:hidden">
                  <Users className="size-3.5" aria-hidden="true" />
                  {classes.length}
                </span>
                <span className="hidden min-w-0 gap-1 @min-[13rem]:flex">
                  <span className="truncate">
                    {displayClass(classes[0], lang)}
                  </span>
                  {classes.length > 1 ? (
                    <span>+{classes.length - 1}</span>
                  ) : null}
                </span>
                <ChevronDown className="size-3.5" aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              collisionPadding={12}
              aria-label={t("card.classes", { name: displayName })}
              className="max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-1.5rem)] overflow-y-auto p-3"
            >
              <p className="text-sm font-semibold">{displayName}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("card.partial")}
              </p>
              <ul className="mt-2 flex flex-wrap gap-1">
                {classes.map((source) => (
                  <li
                    key={source.variantId}
                    className="max-w-full break-words rounded-sm bg-muted px-1.5 py-1 text-xs"
                  >
                    {displayClass(source, lang)}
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
              </ul>
            </PopoverContent>
          </Popover>
        ) : null}
        {rulebook.publicationUrl ? (
          <a
            href={rulebook.publicationUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={t("card.source", { name: displayName })}
            title={t("actions.source")}
            className="relative ml-auto inline-flex size-6 shrink-0 items-center justify-center rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        ) : null}
      </div>
    </article>
  );
}
