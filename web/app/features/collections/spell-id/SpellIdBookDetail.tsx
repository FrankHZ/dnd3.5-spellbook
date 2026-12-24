import { useTranslation } from "react-i18next";

import { SpellCard } from "~/components/SpellCard";
import { StatusCard } from "~/components/StatusCard";
import { Card, CardContent } from "~/components/ui/card";
import { useDisplayPrefs } from "~/features/display/useDisplayPrefs";
import { SpellCardDetailToggle } from "~/features/spells/SpellCardDetailToggle";
import type { SpellIdBook } from "~/storage/collections.type";
import { useSpellsBatch } from "../useSpellsBatch";

export function SpellIdBookDetail({ book }: { book: SpellIdBook }) {
  const { t } = useTranslation("collections");
  const { spellCardDetails, setSpellCardDetails } = useDisplayPrefs();
  const ids = book.spellIds;

  const batchQuery = useSpellsBatch(ids);

  const isLoading = batchQuery.isLoading;
  const hasError = batchQuery.isError;

  const spells = batchQuery.items;
  const missingIds = batchQuery.missingIds;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="text-sm text-muted-foreground">
          {t("spell-id.spell-count", { count: ids.length })}
        </div>
        {ids.length > 0 && (
          <SpellCardDetailToggle
            mode={spellCardDetails}
            onModeChange={setSpellCardDetails}
            label={t("spell-id.show-card-details")}
          />
        )}
      </div>

      {ids.length === 0 && (
        <StatusCard description={t("common.empty-sentence")} />
      )}

      {ids.length > 0 && (
        <>
          {isLoading && (
            <StatusCard description={t("spells.loading")} />
          )}

          {hasError && (
            <StatusCard
              title={t("spells.load-failed")}
              description={t("errors.try-again-later")}
            />
          )}

          {missingIds.length > 0 && (
            <StatusCard
              description={t("spells.missing-ids", {
                ids: missingIds.join(", "),
              })}
            />
          )}

          {spells.length > 0 && (
            <Card className="app-index-surface gap-0 overflow-hidden py-0">
              <CardContent className="divide-y px-0 py-0">
                {spells.map((sp) => (
                  <div key={sp.id} data-book-row>
                    <SpellCard
                      spell={sp}
                      showActions={spellCardDetails === "full"}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
