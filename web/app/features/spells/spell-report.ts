import type {
  SpellReportRequest,
  Lang,
  SpellDetailView,
  SpellFieldProvenance,
} from "@dnd/contracts";
import { getFrontendVersionMetadata } from "~/features/about/build-metadata";
import { getSpellShortDescription } from "~/i18n/display/spell-short-description";

export type ReportableSpell = Pick<SpellDetailView, "id" | "i18n">;

function fieldSource(
  variant: string | undefined,
  provenance?: SpellFieldProvenance,
) {
  const selected = variant || "unknown";
  return provenance
    ? `${selected}; language=${provenance.language}; origin=${provenance.origin.kind}`
    : selected;
}

// Describe displayed fields, never the requested effective selection policy.
export function getSpellReportSources(spell: ReportableSpell, lang: Lang) {
  const overlay = spell.i18n;
  const localizedBody =
    overlay?.description?.html || overlay?.description?.text;
  return {
    name:
      lang === "zh" && overlay?.name != null
        ? fieldSource(overlay.variant, overlay.nameProvenance)
        : "en (canonical)",
    summary: getSpellShortDescription(spell, lang)
      ? `${overlay!.summary!.lang}/${overlay!.summary!.variant || "unknown"}`
      : "not displayed",
    body:
      lang === "zh" && localizedBody
        ? fieldSource(overlay?.variant, overlay?.bodyProvenance)
        : "en (canonical)",
  };
}

export function reportContext(spell: ReportableSpell, lang: Lang) {
  const { versionLabel, shortSha } = getFrontendVersionMetadata();
  return {
    spellId: spell.id,
    lang,
    sources: getSpellReportSources(spell, lang),
    frontend: [versionLabel, shortSha].filter(Boolean).join(" "),
  } satisfies Omit<SpellReportRequest, "note" | "token">;
}
