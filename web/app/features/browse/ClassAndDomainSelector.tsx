import { useTranslation } from "react-i18next";
import { useClassScope } from "~/bootstrap/useClassScope";
import type { useDomainScope } from "~/bootstrap/useDomainScope";
import { useBootstrap } from "~/bootstrap/useBootstrap";
import {
  MultiSelectPicker,
  type PickerItem,
} from "~/components/MultiSelectPicker";
import { useDisplayPrefs } from "~/features/display/useDisplayPrefs";
import { useAppI18n } from "~/i18n/hooks/useAppI18n";

export function ClassAndDomainSelector({
  classIds,
  domains,
  domainIds,
  onChangeClasses,
  onChangeDomains,
}: {
  classIds: number[];
  domains: ReturnType<typeof useDomainScope>;
  domainIds: number[];
  onChangeClasses: (next: number[]) => void;
  onChangeDomains: (next: number[]) => void;
}) {
  const boot = useBootstrap();
  const { lang, name, nameWithEn } = useAppI18n();
  const displayPrefs = useDisplayPrefs();
  const displayName =
    lang === "zh" && displayPrefs.zhDisplay.classDomainLabelsWithEnglish
      ? nameWithEn
      : name;
  const { t } = useTranslation("spell-browse");

  const { candidates, classById, label } = useClassScope(boot, classIds);

  const classItems: PickerItem[] = [
    ...new Set([...candidates, ...classIds]),
  ].map((id) => {
    const c = classById.get(id);
    return {
      id,
      name: label(id, c ? displayName(c) : ""),
      group: c?.prestige ? t("classes.prestige") : t("classes.base"),
    };
  });

  const domainItems: PickerItem[] = [
    ...new Set([...domains.candidates, ...domainIds]),
  ].map((id) => ({ id, name: domains.label(id, displayName) }));

  return (
    <div className="space-y-3">
      <MultiSelectPicker
        title={t("filters.classes")}
        placeholder={t("filters.classes-placeholder")}
        items={classItems}
        selectedIds={classIds}
        onChange={onChangeClasses}
      />

      <MultiSelectPicker
        title={t("filters.domains")}
        placeholder={t("filters.domains-placeholder")}
        items={domainItems}
        selectedIds={domainIds}
        onChange={onChangeDomains}
      />
    </div>
  );
}
