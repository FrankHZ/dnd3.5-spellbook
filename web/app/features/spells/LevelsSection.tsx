import type { SpellDetailView } from "@dnd/contracts";
import { useTranslation } from "react-i18next";
import { useMetaNames } from "~/i18n/hooks/useMetaNames";

export default function LevelsSection({ spell }: { spell: SpellDetailView }) {
  const { metaName } = useMetaNames();
  const { t } = useTranslation("spell-detail");

  const classEntries = (spell.classLevels ?? []).map(
    (mcl) =>
      `${metaName("classes", mcl)} ${mcl.level}` +
      (mcl.extra ? ` (${mcl.extra})` : "") +
      (mcl.prestige ? ` (P)` : ""),
  );

  const domainEntries = (spell.domainLevels ?? []).map(
    (dl) => `${metaName("domains", dl)} ${dl.level}`,
  );

  return (
    <section className="space-y-2.5">
      {classEntries.length > 0 ? (
        <div className="space-y-1">
          <div className="app-section-kicker">{t("levels.classes")}</div>
          <div className="flex flex-wrap gap-x-1.5 gap-y-0.5 text-sm leading-5">
            {classEntries.map((entry, index) => (
              <span key={`${entry}-${index}`} className="whitespace-nowrap">
                {entry}
                {index < classEntries.length - 1 ? "," : ""}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="text-sm leading-5 text-muted-foreground">
          {t("levels.no-classes")}
        </div>
      )}

      {domainEntries.length > 0 && (
        <div className="space-y-1">
          <div className="app-section-kicker">{t("levels.domains")}</div>
          <div className="flex flex-wrap gap-x-1.5 gap-y-0.5 text-sm leading-5">
            {domainEntries.map((entry, index) => (
              <span key={`${entry}-${index}`} className="whitespace-nowrap">
                {entry}
                {index < domainEntries.length - 1 ? "," : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
