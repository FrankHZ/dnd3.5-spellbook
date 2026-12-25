import type { SpellCasting } from "@dnd/contracts";
import { useTranslation } from "react-i18next";

import {
  getSpellMechanicDisplayValue,
  type SpellMechanicField,
} from "~/i18n/display/spell-mechanics";
import { cn } from "~/lib/utils";

import {
  getMechanicDetailNotes,
  type MechanicDetailNoteKey,
} from "./mechanic-detail-notes";

function hasMechanicText(value?: string | null) {
  return Boolean(value && value.trim());
}

function Field({
  label,
  value,
  valueClassName,
  notes = [],
  noteLabel,
  translateNote,
  isChinese,
}: {
  label: string;
  value?: string | null;
  valueClassName?: string;
  notes?: MechanicDetailNoteKey[];
  noteLabel?: string;
  translateNote?: (key: MechanicDetailNoteKey) => string;
  isChinese: boolean;
}) {
  return (
    <div
      className={cn(
        "grid items-baseline py-1.5",
        isChinese
          ? "grid-cols-[4.5rem_minmax(0,1fr)] gap-3"
          : "grid-cols-[5.75rem_minmax(0,1fr)] gap-2.5",
      )}
    >
      <dt className="text-xs font-medium leading-5 text-muted-foreground">
        {label}
      </dt>
      <dd
        className={cn(
          "min-w-0 break-words text-sm leading-5 text-foreground/85",
          valueClassName,
        )}
      >
        <span>{hasMechanicText(value) ? value : "—"}</span>
        {notes.length > 0 && noteLabel && translateNote && (
          <span className="mt-1 block text-xs leading-5 text-muted-foreground">
            {noteLabel}: {notes.map(translateNote).join(", ")}
          </span>
        )}
      </dd>
    </div>
  );
}

export function MechanicsSection({ casting }: { casting: SpellCasting }) {
  const { t, i18n } = useTranslation([
    "spell-detail",
    "spell-mechanic-vocabulary",
  ]);
  const language = i18n.resolvedLanguage ?? i18n.language ?? "en";
  const isChinese = language.startsWith("zh");
  const notes = getMechanicDetailNotes(casting.mechanics);
  const noteLabel = t("mechanics.notes.label");
  const translateNote = (key: MechanicDetailNoteKey) =>
    t(`mechanics.notes.${key}`);
  const displayValue = (
    field: SpellMechanicField,
    raw: string | null | undefined,
  ) =>
    getSpellMechanicDisplayValue({
      field,
      raw,
      facet: casting.mechanics?.[field],
      language,
      t,
    });

  const targetValue = displayValue("target", casting.target);
  const effectValue = displayValue("effect", casting.effect);
  const areaValue = displayValue("area", casting.area);

  return (
    <section className="space-y-2">
      <div className="app-section-kicker">{t("sections.mechanics")}</div>
      <dl className="app-detail-list divide-y px-1">
        <Field
          label={t("mechanics.casting-time")}
          value={displayValue("castingTime", casting.castingTime)}
          isChinese={isChinese}
        />
        <Field
          label={t("mechanics.range")}
          value={displayValue("range", casting.range)}
          isChinese={isChinese}
        />

        {hasMechanicText(targetValue) && (
          <Field
            label={t("mechanics.target")}
            value={targetValue}
            isChinese={isChinese}
          />
        )}
        {hasMechanicText(effectValue) && (
          <Field
            label={t("mechanics.effect")}
            value={effectValue}
            isChinese={isChinese}
          />
        )}
        {hasMechanicText(areaValue) && (
          <Field
            label={t("mechanics.area")}
            value={areaValue}
            isChinese={isChinese}
          />
        )}

        <Field
          label={t("mechanics.duration")}
          value={displayValue("duration", casting.duration)}
          valueClassName={isChinese ? "text-balance" : ""}
          notes={notes.duration}
          noteLabel={noteLabel}
          translateNote={translateNote}
          isChinese={isChinese}
        />

        <Field
          label={t("mechanics.saving-throw")}
          value={displayValue("savingThrow", casting.savingThrow)}
          notes={notes.savingThrow}
          noteLabel={noteLabel}
          translateNote={translateNote}
          isChinese={isChinese}
        />
        <Field
          label={t("mechanics.spell-resistance")}
          value={displayValue("spellResistance", casting.spellResistance)}
          notes={notes.spellResistance}
          noteLabel={noteLabel}
          translateNote={translateNote}
          isChinese={isChinese}
        />
      </dl>
    </section>
  );
}
