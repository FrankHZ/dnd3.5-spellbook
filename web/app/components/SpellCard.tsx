import { Fragment } from "react";
import type { SpellItemView } from "@dnd/contracts";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { SpellActionButtons } from "~/components/SpellActionButtons";
import { useDisplayPrefs } from "~/features/display/useDisplayPrefs";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";
import { useMetaNames } from "~/i18n/hooks/useMetaNames";
import { useRulebookDisplay } from "~/i18n/hooks/useRulebookDisplay";
import { getSpellShortDescription } from "~/i18n/display/spell-short-description";
import { cn } from "~/lib/utils";
import { getSpecialComponentMarkers } from "~/features/spells/spell-component-markers";
import { SpellComponentBadge } from "~/features/spells/SpellComponentBadge";
import { SpellMetaBadge } from "~/features/spells/SpellMetaBadge";
import { SpellTaxonomyLine } from "~/features/spells/SpellTaxonomyLine";
import type {
  SpellCardDetailMode,
  SpellListDensity,
} from "~/storage/userPrefs.type";

export function SpellCard({
  spell,
  showActions = false,
  showDetails,
  detailMode,
  density,
}: {
  spell: SpellItemView;
  showDetails?: boolean;
  showActions?: boolean;
  detailMode?: SpellCardDetailMode;
  density?: SpellListDensity;
}) {
  const { t: tScope } = useTranslation("spell-scope");
  const { lang, spellName } = useAppI18n();
  const { metaName, metaNameWithEn } = useMetaNames();
  const { rulebookDisplay } = useRulebookDisplay();
  const displayPrefs = useDisplayPrefs();
  const source = rulebookDisplay(spell.rulebook);
  const shortDescription = getSpellShortDescription(spell, lang);
  const displayName = spellName(spell);
  const showSplitBilingualName =
    lang === "zh" &&
    Boolean(displayPrefs.zhDisplay?.spellNamesWithEnglish) &&
    Boolean(spell.i18n?.name) &&
    spell.i18n?.name !== spell.name;
  const classDomainName =
    lang === "zh" && displayPrefs.zhDisplay?.classDomainLabelsWithEnglish
      ? metaNameWithEn
      : metaName;
  const facetName =
    lang === "zh" && displayPrefs.zhDisplay?.filterFacetLabelsWithEnglish
      ? metaNameWithEn
      : metaName;
  const schoolText =
    (facetName("schools", spell.school) || "—") +
    (spell.subSchool ? ` (${facetName("subschools", spell.subSchool)})` : "");
  const descriptorLabels = (spell.descriptors ?? []).map((d) =>
    facetName("descriptors", d),
  );
  const classLevelEntries = spell.classLevels.map((mcl, index) => {
    const suffixParts: string[] = [];
    if (mcl.extra) suffixParts.push(`(${mcl.extra})`);
    if (mcl.prestige) suffixParts.push("(P)");
    return {
      key: `${mcl.id}-${mcl.level}-${mcl.extra ?? ""}-${index}`,
      name: classDomainName("classes", mcl),
      level: mcl.level,
      suffix: suffixParts.join(" "),
    };
  });
  const domainLevelEntries = spell.domainLevels.map((mdl, index) => ({
    key: `${mdl.id}-${mdl.level}-${mdl.extra ?? ""}-${index}`,
    name: classDomainName("domains", mdl),
    level: mdl.level,
    suffix: mdl.extra ? `(${mdl.extra})` : "",
  }));
  const componentMarkers = getSpecialComponentMarkers(spell.components);
  const resolvedDetailMode =
    detailMode ??
    (showDetails === undefined
      ? displayPrefs.spellCardDetails
      : showDetails
        ? "full"
        : "summary");
  const resolvedDensity = density ?? displayPrefs.spellListDensity;
  const showFullDetails = resolvedDetailMode === "full";
  const primaryContent = (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <Link
          to={`/spells/${spell.id}`}
          className={cn(
            "min-w-0 font-semibold leading-5 text-foreground underline-offset-3 hover:text-[var(--app-binding-strong)] hover:underline",
            showSplitBilingualName &&
              "inline-flex flex-wrap items-baseline gap-x-1.5",
          )}
        >
          {showSplitBilingualName ? (
            <>
              <span>{spell.i18n?.name}</span>
              <span className="text-[0.875em] font-normal text-muted-foreground">
                {spell.name}
              </span>
            </>
          ) : (
            displayName
          )}
        </Link>
        {componentMarkers.length > 0 && (
          <span className="inline-flex shrink-0 flex-wrap items-center gap-1 self-center">
            {componentMarkers.map((marker) => (
              <SpellComponentBadge key={marker}>{marker}</SpellComponentBadge>
            ))}
          </span>
        )}
        {shortDescription && (
          <span className="basis-full text-sm leading-5 text-muted-foreground sm:basis-auto sm:min-w-[14rem] sm:flex-1">
            {shortDescription}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        "app-index-row group/spell-card transition-colors hover:bg-muted/35 focus-within:bg-muted/35",
        resolvedDensity === "compact" ? "px-3 py-2.5 sm:px-4" : "p-4",
      )}
    >
      {showFullDetails ? (
        <>
          {primaryContent}

          <div className="app-spell-card-details mt-2.5 grid gap-3 border-l pl-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <div className="min-w-0 space-y-1 text-xs leading-5 text-muted-foreground">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <SpellMetaBadge kind="source">{source.abbr}</SpellMetaBadge>
                <SpellTaxonomyLine
                  schoolText={schoolText}
                  descriptors={descriptorLabels}
                  lang={lang}
                />
              </div>

              {classLevelEntries.length > 0 && (
                <div className="line-clamp-2 break-keep wrap-anywhere">
                  <span className="mr-1.5 text-muted-foreground/75">
                    {tScope("labels.classes")}
                  </span>
                  {classLevelEntries.map((entry, index) => (
                    <Fragment key={entry.key}>
                      <span className="font-medium text-foreground/85">
                        {entry.name}
                      </span>{"\u00a0"}
                      <span className="tabular-nums text-muted-foreground">
                        {entry.level}
                        {entry.suffix ? ` ${entry.suffix}` : ""}
                      </span>
                      {index < classLevelEntries.length - 1 ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="px-1.5 text-muted-foreground/45"
                          >
                            {"\u2060"}·
                          </span>{" "}
                        </>
                      ) : null}
                    </Fragment>
                  ))}
                </div>
              )}

              {domainLevelEntries.length > 0 && (
                <div className="line-clamp-2 break-keep wrap-anywhere">
                  <span className="mr-1.5 text-muted-foreground/75">
                    {tScope("labels.domains")}
                  </span>
                  {domainLevelEntries.map((entry, index) => (
                    <Fragment key={entry.key}>
                      <span className="font-medium text-foreground/85">
                        {entry.name}
                      </span>{"\u00a0"}
                      <span className="tabular-nums text-muted-foreground">
                        {entry.level}
                        {entry.suffix ? ` ${entry.suffix}` : ""}
                      </span>
                      {index < domainLevelEntries.length - 1 ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="px-1.5 text-muted-foreground/45"
                          >
                            {"\u2060"}·
                          </span>{" "}
                        </>
                      ) : null}
                    </Fragment>
                  ))}
                </div>
              )}
            </div>

            {showActions && (
              <SpellActionButtons
                spellId={spell.id}
                orientation="horizontal"
                className="sm:justify-end"
              />
            )}
          </div>
        </>
      ) : (
        <div className="flex items-start gap-2.5 sm:gap-3">
          <div className="flex h-5 shrink-0 items-center">
            <SpellMetaBadge
              kind="source"
              className="min-w-[2.5rem] justify-center"
            >
              {source.abbr}
            </SpellMetaBadge>
          </div>
          {primaryContent}
        </div>
      )}
    </div>
  );
}
