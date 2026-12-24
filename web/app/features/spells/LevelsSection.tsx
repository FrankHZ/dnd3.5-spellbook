import type { SpellDetailView } from "@dnd/contracts";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useBootstrap } from "~/bootstrap/useBootstrap";
import { usePublicationStats } from "~/bootstrap/usePublicationStats";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { getPublicationAbbr } from "~/features/publications/publication-groups";
import { useMetaNames } from "~/i18n/hooks/useMetaNames";
import { useRulebookDisplay } from "~/i18n/hooks/useRulebookDisplay";
import {
  buildLevelSourceIndex,
  type LevelPublicationSource,
} from "./level-sources";

function LevelSourceTrigger({
  name,
  sources,
}: {
  name: string;
  sources: readonly LevelPublicationSource[];
}) {
  const { t } = useTranslation("spell-detail");
  const { rulebookDisplay } = useRulebookDisplay();
  const [open, setOpen] = useState(false);
  const activated = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return (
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
          // Keep the popover open through the click that activates it on touch/mouse.
          if (open) event.preventDefault();
        }}
        onClick={(event) => {
          event.preventDefault();
          activated.current = !activated.current;
          setOpen(activated.current);
        }}
      >
        <button
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-label={t("levels.source-trigger-label", { name })}
          className="inline cursor-help rounded-xs p-0 text-left font-medium text-foreground underline decoration-dotted decoration-muted-foreground/60 underline-offset-4 transition-colors hover:text-[var(--app-binding-strong)] hover:decoration-[var(--app-binding-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
        >
          {name}
        </button>
      </TooltipTrigger>
      <TooltipContent
        align="start"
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
        className="w-64 max-h-[var(--radix-tooltip-content-available-height)] max-w-[calc(100vw-1.5rem)] overflow-y-auto border bg-popover p-2.5 text-popover-foreground shadow-md [&_svg]:hidden!"
      >
        <p className="text-xs font-semibold text-popover-foreground">{name}</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {t("levels.source-heading")}
        </p>
        <ul className="mt-1.5 space-y-1">
          {sources.map(({ rulebook, relation }) => {
            const abbr = getPublicationAbbr(rulebook);
            const display = rulebookDisplay(rulebook);
            const showFullName = display.name && display.name !== abbr;
            const relationLabel =
              relation === "reprint"
                ? t("levels.source-relation.reprint")
                : relation === "variant"
                  ? t("levels.source-relation.variant")
                  : null;
            return (
              <li
                key={rulebook.id}
                className="flex items-baseline gap-1.5 text-xs leading-4"
              >
                <span className="shrink-0 font-mono font-semibold text-[var(--app-binding-strong)]">
                  {abbr}
                </span>
                <span className="min-w-0 break-words text-popover-foreground">
                  {showFullName ? display.name : null}
                  {relationLabel ? (
                    <span
                      className={
                        showFullName
                          ? "ml-1 text-muted-foreground"
                          : "text-muted-foreground"
                      }
                    >
                      ({relationLabel})
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}

type LevelEntryItem = {
  key: string;
  name: string;
  level: number;
  suffix: string;
  sources: readonly LevelPublicationSource[];
};

function LevelEntryList({ entries }: { entries: readonly LevelEntryItem[] }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm leading-5">
      {entries.map((entry, index) => (
        <span
          key={entry.key}
          className="inline-flex max-w-full flex-wrap items-baseline gap-x-1"
        >
          {entry.sources.length > 0 ? (
            <LevelSourceTrigger name={entry.name} sources={entry.sources} />
          ) : (
            <span className="font-medium text-foreground">{entry.name}</span>
          )}
          <span className="whitespace-nowrap">
            <span className="font-medium tabular-nums text-muted-foreground">
              {entry.level}
            </span>
            {entry.suffix ? (
              <span className="ml-1 text-xs text-muted-foreground">
                {entry.suffix}
              </span>
            ) : null}
            {index < entries.length - 1 ? (
              <span
                aria-hidden="true"
                className="ml-2 select-none text-muted-foreground/45"
              >
                ·
              </span>
            ) : null}
          </span>
        </span>
      ))}
    </div>
  );
}

export default function LevelsSection({ spell }: { spell: SpellDetailView }) {
  const { metaName } = useMetaNames();
  const { t } = useTranslation("spell-detail");
  const boot = useBootstrap();
  const statsQuery = usePublicationStats();

  const sourceIndex = useMemo(
    () =>
      buildLevelSourceIndex(
        statsQuery.data?.items,
        boot.rulebooks.data?.items,
      ),
    [statsQuery.data?.items, boot.rulebooks.data?.items],
  );

  const classEntries: LevelEntryItem[] = (spell.classLevels ?? []).map(
    (mcl, index) => {
      const suffixParts: string[] = [];
      if (mcl.extra) suffixParts.push(`(${mcl.extra})`);
      if (mcl.prestige) suffixParts.push("(P)");
      return {
        key: `${mcl.id}-${mcl.level}-${mcl.extra ?? ""}-${index}`,
        name: metaName("classes", mcl),
        level: mcl.level,
        suffix: suffixParts.join(" "),
        sources: sourceIndex.classes.get(mcl.id) ?? [],
      };
    },
  );

  const domainEntries: LevelEntryItem[] = (spell.domainLevels ?? []).map(
    (dl, index) => ({
      key: `${dl.id}-${dl.level}-${dl.extra ?? ""}-${index}`,
      name: metaName("domains", dl),
      level: dl.level,
      suffix: dl.extra ? `(${dl.extra})` : "",
      sources: sourceIndex.domains.get(dl.id) ?? [],
    }),
  );

  return (
    <section className="space-y-2.5">
      {classEntries.length > 0 ? (
        <div className="space-y-1">
          <div className="app-section-kicker">{t("levels.classes")}</div>
          <LevelEntryList entries={classEntries} />
        </div>
      ) : (
        <div className="text-sm leading-5 text-muted-foreground">
          {t("levels.no-classes")}
        </div>
      )}

      {domainEntries.length > 0 && (
        <div className="space-y-1">
          <div className="app-section-kicker">{t("levels.domains")}</div>
          <LevelEntryList entries={domainEntries} />
        </div>
      )}
    </section>
  );
}
