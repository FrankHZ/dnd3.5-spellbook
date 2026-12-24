import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useCollections } from "~/state/collections-state";
import type { PreparedBook } from "~/storage/collections.type";

import { useBookImport } from "../useBookImport";
import { downloadPreparedCollectionExport } from "./prepared-json-export";

export function PreparedBookJsonActions({ book }: { book: PreparedBook }) {
  const { t } = useTranslation("collections");
  const { preparedBook } = useCollections();

  const onExport = () => {
    downloadPreparedCollectionExport(book);
    toast.success(t("export.json"), {
      description: t("export.current-json-description"),
    });
  };

  const onClear = () => {
    preparedBook.clear(book.id);
    toast.success(t("actions.clear"), {
      description: t("collection.cleared"),
    });
  };

  const { importControls, isImporting, openImportPicker } =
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
            onClick={() => openImportPicker("replace")}
            disabled={isImporting}
          >
            {isImporting ? t("import.in-progress") : t("import.json")}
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
        disabled={isImporting || book.entries.length === 0}
      >
        {t("actions.clear")}
      </Button>
    </>
  );
}
