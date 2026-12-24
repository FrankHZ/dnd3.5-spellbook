import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useCollections } from "~/state/collections-state";
import type { SpellIdBook } from "~/storage/collections.type";

import { useBookImport } from "../useBookImport";
import { downloadSpellIdBookExport } from "./spell-id-json";

export function SpellIdBookJsonActions({ book }: { book: SpellIdBook }) {
  const { t } = useTranslation("collections");
  const { spellIdBook } = useCollections();

  const onExport = () => {
    downloadSpellIdBookExport(book);
    toast.success(t("export.json"), {
      description: t("export.current-json-description"),
    });
  };

  const onClear = () => {
    spellIdBook.setSpellIds(book.id, []);
    toast.success(t("actions.clear"), {
      description: t("collection.cleared"),
    });
  };

  const { importControls, isImporting, openImportPicker, importMode } =
    useBookImport(book, onExport);

  return (
    <>
      {importControls}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            onClick={onExport}
            disabled={isImporting}
          >
            {t("export.json")}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {t("export.current-json-description")}
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            onClick={() => openImportPicker("merge")}
            disabled={isImporting}
          >
            {isImporting && importMode === "merge"
              ? t("import.in-progress")
              : t("import.merge")}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {t("import.merge-description")}
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            className="app-destructive-outline"
            onClick={() => openImportPicker("replace")}
            disabled={isImporting}
          >
            {isImporting && importMode === "replace"
              ? t("import.in-progress")
              : t("import.replace")}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {t("import.replace-description")}
        </TooltipContent>
      </Tooltip>
      <Button
        size="sm"
        variant="outline"
        className="app-destructive-outline"
        onClick={onClear}
        disabled={isImporting || book.spellIds.length === 0}
      >
        {t("actions.clear")}
      </Button>
    </>
  );
}
