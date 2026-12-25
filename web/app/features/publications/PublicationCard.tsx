import type {
  MetaI18nResponse,
  PublicationStats,
  Rulebook,
} from "@dnd/contracts";
import {
  ExternalLink,
  ScrollText,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { getDisplayName, getDisplayNameWithEn } from "~/i18n/display/name";
import {
  getMetaDisplayName,
  getMetaDisplayNameWithEn,
} from "~/i18n/display/meta";
import { cn } from "~/lib/utils";
import { getPublicationAbbr } from "./publication-groups";

export function PublicationCard({
  rulebook,
  displayName,
  lang,
  meta,
  sourceNamesWithEnglish = false,
  selected,
  stats,
  onCheckedChange,
}: {
  rulebook: Rulebook;
  displayName: string;
  lang: "en" | "zh";
  meta?: MetaI18nResponse | undefined;
  sourceNamesWithEnglish?: boolean;
  selected: boolean;
  stats?: PublicationStats;
  onCheckedChange: (id: number, checked: boolean) => void;
}) {
  const { t } = useTranslation("publications");
  const checkboxId = `publication-rulebook-${rulebook.id}`;
  const date = rulebook.publicationDate ?? rulebook.publicationYear;
  const abbr = getPublicationAbbr(rulebook);
  const classes =
    stats?.classSources?.coverage === "bounded-candidates"
      ? stats.classSources.supported
      : [];
  const domains =
    stats?.domainSources?.coverage === "bounded-candidates"
      ? new Map(stats.domainSources.supported.map((d) => [d.domainId, d.name]))
      : new Map<number, string>();
  const displayDomain = sourceNamesWithEnglish
    ? getMetaDisplayNameWithEn
    : getMetaDisplayName;
  const displayClass = sourceNamesWithEnglish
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
      <div className="mt-auto flex h-6 items-center gap-1 @max-[10rem]:gap-0.5 text-xs text-muted-foreground @min-[13rem]:gap-2">
        <span
          className="inline-flex shrink-0 items-center gap-1 tabular-nums @max-[10rem]:gap-0.5"
          title={entries}
        >
          <ScrollText className="size-3.5" aria-hidden="true" />
          <span>{stats ? stats.siteSpellCount.toLocaleString(lang) : "—"}</span>
          <span className="sr-only">{entries}</span>
        </span>
        {classes.length ? (
          <SourceCount
            icon={Users}
            name={displayName}
            heading={t("card.partial")}
            label={t("card.expand-label", {
              name: displayName,
              count: classes.length,
            })}
            count={classes.length}
          >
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
          </SourceCount>
        ) : null}
        {domains.size ? (
          <SourceCount
            icon={Sun}
            name={displayName}
            heading={t("card.domains-partial")}
            label={t("card.expand-domains", {
              name: displayName,
              count: domains.size,
            })}
            count={domains.size}
          >
            {Array.from(domains, ([id, name]) => (
              <li
                key={id}
                className="max-w-full break-words rounded-sm bg-muted px-1.5 py-1 text-xs"
              >
                {displayDomain(meta, "domains", { id, name }, lang)}
              </li>
            ))}
          </SourceCount>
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

function SourceCount({
  label,
  icon: Icon,
  name,
  heading,
  count,
  children,
}: {
  label: string;
  icon: LucideIcon;
  name: string;
  heading: string;
  count: number;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const activated = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    // Isolate Radix's pointer transit area so moving toward one panel
    // cannot suppress the adjacent count. Panels remain hoverable.
    <TooltipProvider>
      <Tooltip
        open={open}
        delayDuration={150}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) activated.current = false;
        }}
      >
        <TooltipTrigger
          asChild
          onPointerDown={(event) => {
            // Keep the preview open through the click that activates it.
            if (open) event.preventDefault();
          }}
          onClick={(event) => {
            event.preventDefault();
            activated.current = !activated.current;
            setOpen(activated.current);
          }}
        >
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="relative gap-1 tabular-nums text-[var(--app-binding-strong)] has-[>svg]:px-1 @max-[10rem]:has-[>svg]:px-0.5 @max-[10rem]:gap-0.5"
            aria-label={label}
            onKeyDown={(event) => {
              // Keep focus on the trigger so Tab and Escape still dismiss the tooltip.
              const list = panel.current;
              if (!open || !list || list.scrollHeight <= list.clientHeight)
                return;
              switch (event.key) {
                case "Home":
                  list.scrollTop = 0;
                  break;
                case "End":
                  list.scrollTop = list.scrollHeight;
                  break;
                case "PageDown":
                  list.scrollTop += list.clientHeight;
                  break;
                case "PageUp":
                  list.scrollTop -= list.clientHeight;
                  break;
                case "ArrowDown":
                  list.scrollTop += 32;
                  break;
                case "ArrowUp":
                  list.scrollTop -= 32;
                  break;
                default:
                  return;
              }
              event.preventDefault();
            }}
            ref={trigger}
            aria-expanded={open}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span>{count}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent
          ref={panel}
          tabIndex={-1}
          collisionPadding={12}
          side="bottom"
          sideOffset={4}
          onPointerDownOutside={(event) => {
            if (
              event.target instanceof Node &&
              trigger.current?.contains(event.target)
            ) {
              event.preventDefault();
            }
          }}
          className="w-72 max-h-[var(--radix-tooltip-content-available-height)] max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain break-words border bg-popover text-popover-foreground p-3 shadow-md [&_svg]:hidden!"
        >
          <p className="text-sm font-semibold">{name}</p>
          <p className="mt-1 text-xs text-muted-foreground">{heading}</p>
          <ul className="mt-2 flex flex-wrap gap-1">{children}</ul>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
