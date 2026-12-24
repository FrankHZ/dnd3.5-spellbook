import type { SpellItemView } from "@dnd/contracts";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { isStandardPreparedLevel, type PreparedColumns } from "./prepared-derivation";
import { DEFAULT_PREPARED_ROW_MIN_HEIGHT } from "./prepared-layout";
import { PreparedTableCell, PreparedTableEmptyCell } from "./PreparedTableCell";

export type PreparedViewMode = "normal" | "edit";

export function PreparedTable({
  bookId,
  columns,
  byId,
  mode,
  showEmptyLevels = true,
  rowMinHeight = DEFAULT_PREPARED_ROW_MIN_HEIGHT,
}: {
  bookId: string;
  columns: PreparedColumns;
  byId: Map<number, SpellItemView>;
  mode: PreparedViewMode;
  showEmptyLevels?: boolean;
  rowMinHeight?: string;
}) {
  const { t } = useTranslation("collections");
  const levelGroups = Array.from(columns, ([level, entries]) => ({
    level,
    resolvedEntries: entries.flatMap((entry) => {
      const spell = byId.get(entry.spellId);
      return spell ? [{ entry, spell }] : [];
    }),
  }));
  const nonEmptyGroups = levelGroups.filter(
    (group) => group.resolvedEntries.length > 0,
  );
  const visibleGroups =
    !showEmptyLevels && nonEmptyGroups.length > 0
      ? nonEmptyGroups
      : levelGroups;

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {visibleGroups.map(({ level, resolvedEntries }) => {
        const outOfRange = !isStandardPreparedLevel(level);
        return (
          <Card key={level} className="app-work-section gap-0 overflow-hidden py-0">
            <CardHeader className="border-b px-4 py-3 [.border-b]:pb-2">
              <CardTitle className="flex items-center justify-between gap-3 text-sm font-semibold">
                {outOfRange ? (
                  <span className="text-amber-800 dark:text-amber-300">
                    {t("prepared.level.out-of-range", { level })}
                  </span>
                ) : (
                  t("prepared.level.title", { level })
                )}
                <span className="text-xs font-medium text-muted-foreground">
                  {t("prepared.table.slot-count", {
                    count: resolvedEntries.length,
                  })}
                </span>
              </CardTitle>
              {outOfRange && (
                <p className="text-xs text-muted-foreground">
                  {t("prepared.level.correction")}
                </p>
              )}
            </CardHeader>

            <CardContent className="px-0 py-0">
              {resolvedEntries.length === 0 ? (
                <PreparedTableEmptyCell
                  label={t("common.empty")}
                  rowMinHeight={rowMinHeight}
                />
              ) : (
                <div className="divide-y">
                  {resolvedEntries.map(({ entry, spell }) => (
                    <div key={entry.entryId} data-book-row>
                      <PreparedTableCell
                        bookId={bookId}
                        entry={entry}
                        spell={spell}
                        mode={mode}
                        rowMinHeight={rowMinHeight}
                      />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
