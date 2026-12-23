import { Link, useParams } from "react-router";

import { ApiError, getApiErrorDisplayMessage } from "~/api/http";
import { SpellActionButtons } from "~/components/SpellActionButtons";
import { StatusCard } from "~/components/StatusCard";
import { useSpellDetail } from "./useSpellDetail";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { Separator } from "~/components/ui/separator";

import ComponentsSection from "./ComponentsSection";
import { MechanicsSection } from "./MechanicSection";
import LevelsSection from "./LevelsSection";
import SpellReportDialog from "./SpellReportDialog";
import DescriptionSection from "./DescriptionSection";
import RelatedSpellsSection from "./RelatedSpellsSection";
import { useDisplayPrefs } from "~/features/display/useDisplayPrefs";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";
import { getSpellDescription } from "~/i18n/display/spell-description";
import { getSpellShortDescription } from "~/i18n/display/spell-short-description";
import { useMetaNames } from "~/i18n/hooks/useMetaNames";
import { useRulebookDisplay } from "~/i18n/hooks/useRulebookDisplay";
import { useTranslation } from "react-i18next";
import { SpellMetaBadge } from "./SpellMetaBadge";

function SpellDetailSkeleton() {
  return (
    <div className="page-side">
      <div className="app-spell-detail-layout">
        <div className="app-spell-detail-header space-y-2">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>

        <div className="app-spell-detail-sidebar">
          <Card className="app-side-card">
            <CardContent className="app-side-card-content space-y-3">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
        </div>

        <div className="app-spell-detail-reading space-y-4">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      </div>
    </div>
  );
}

function SpellHeader({
  title,
  secondaryTitle,
  shortDescription,
  spellId,
}: {
  title: string;
  secondaryTitle?: string;
  shortDescription?: string;
  spellId: number;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="app-spell-title flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-2xl font-semibold leading-tight tracking-tight">
            <span>{title}</span>
            {secondaryTitle ? (
              <span className="text-base font-normal text-muted-foreground sm:text-lg">
                {secondaryTitle}
              </span>
            ) : null}
          </h1>
          {shortDescription ? (
            <p className="app-spell-deck mt-2.5 max-w-3xl border-l-2 pl-3 text-sm leading-6 text-foreground/75">
              {shortDescription}
            </p>
          ) : null}
        </div>
        <SpellActionButtons
          spellId={spellId}
          className="app-action-rail self-start sm:justify-end"
        />
      </div>
    </div>
  );
}

function SpellOverviewSection({
  report,
  sourceText,
  schoolText,
  descriptors,
}: {
  report: React.ReactNode;
  sourceText: string;
  schoolText: string;
  descriptors: Array<{ key: string; label: string }>;
}) {
  const { t } = useTranslation("spell-detail");

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="app-section-kicker">{t("sections.overview")}</div>
        {report}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <SpellMetaBadge kind="source" size="regular">
          {sourceText}
        </SpellMetaBadge>
        <SpellMetaBadge kind="taxonomy" size="regular">
          {schoolText}
        </SpellMetaBadge>
        {descriptors.map((descriptor) => (
          <SpellMetaBadge key={descriptor.key} kind="descriptor" size="regular">
            {descriptor.label}
          </SpellMetaBadge>
        ))}
      </div>
    </section>
  );
}

export default function SpellDetailPage() {
  const { id } = useParams();
  const { lang, spellName } = useAppI18n();
  const displayPrefs = useDisplayPrefs();
  const { t } = useTranslation(["spell-detail", "collections"]);
  const { metaName } = useMetaNames();
  const { rulebookDisplay } = useRulebookDisplay();
  const { idNum, isValidId, query } = useSpellDetail(id);

  // 400/404 handling
  const status = query.error instanceof ApiError ? query.error.status : null;

  if (!isValidId) {
    return (
      <div className="page-side">
        <StatusCard
          title={t("errors.invalid-id-title")}
          description={t("errors.invalid-url-description")}
        />
      </div>
    );
  }

  if (query.isLoading) return <SpellDetailSkeleton />;

  if (status === 404) {
    return (
      <div className="page-side">
        <StatusCard
          title={t("errors.not-found-title")}
          description={t("errors.not-found-description", { id: idNum })}
          actions={
            <Button asChild variant="outline" size="sm">
              <Link to="/browse">{t("actions.back-to-browse")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (status === 400) {
    return (
      <div className="page-side">
        <StatusCard
          title={t("errors.invalid-id-title")}
          description={t("errors.invalid-request-description")}
        />
      </div>
    );
  }

  if (query.error) {
    const msg = getApiErrorDisplayMessage(
      query.error,
      t("errors.request-failed"),
    );
    return (
      <div className="page-side">
        <StatusCard title={t("errors.load-title")} description={msg} />
      </div>
    );
  }

  const spell = query.data!;
  const schoolText =
    (metaName("schools", spell.school) ?? "—") +
    (spell.subSchool ? ` (${metaName("subschools", spell.subSchool)})` : "");
  const descriptorItems = (spell.descriptors ?? []).map((d) => ({
    key: String(d.id ?? d.slug ?? d.name),
    label: metaName("descriptors", d),
  }));
  const shortDescription = getSpellShortDescription(spell, lang);
  const source = rulebookDisplay(spell.rulebook);
  const sourceText = spell.page
    ? `${source.abbr} · p. ${spell.page}`
    : source.abbr;
  const showSplitBilingualTitle =
    lang === "zh" &&
    Boolean(displayPrefs.zhDisplay?.spellNamesWithEnglish) &&
    Boolean(spell.i18n?.name) &&
    spell.i18n?.name !== spell.name;

  return (
    <div className="page-side">
      <div className="app-spell-detail-layout">
        <div className="app-spell-detail-header">
          <SpellHeader
            title={
              showSplitBilingualTitle
                ? (spell.i18n?.name ?? spell.name)
                : spellName(spell)
            }
            secondaryTitle={showSplitBilingualTitle ? spell.name : undefined}
            shortDescription={shortDescription}
            spellId={spell.id}
          />
        </div>

        <div className="app-spell-detail-sidebar space-y-4">
          <Card className="app-side-card app-side-card-framed">
            <CardContent className="app-side-card-content space-y-3.5">
              <SpellOverviewSection
                report={
                  <SpellReportDialog
                    key={spell.id}
                    spell={spell}
                    source={sourceText}
                  />
                }
                sourceText={sourceText}
                schoolText={schoolText}
                descriptors={descriptorItems}
              />
              <Separator />
              <LevelsSection spell={spell} />
              <Separator />
              <ComponentsSection components={spell.components} />
              <Separator />
              <MechanicsSection casting={spell.casting} />
            </CardContent>
          </Card>
        </div>

        <div className="app-spell-detail-reading space-y-4">
          <DescriptionSection description={getSpellDescription(spell, lang)} />
          <RelatedSpellsSection spell={spell} />
        </div>
      </div>
    </div>
  );
}
