import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { getSpellsBatch } from "~/api/spells";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { useCollections } from "~/state/collections-state";
import { getBook, loadCollections } from "~/storage/collections";
import type { SpellBook } from "~/storage/collections.type";

import { importIds, sameImportTarget, verifiedImport } from "./book-import";
import { getCollectionImportErrorMessage } from "./collection-import";
import { parsePreparedCollectionImport } from "./prepared/prepared-json-export";
import { parseSpellIdBookImport } from "./spell-id/spell-id-json";

type Mode = "merge" | "replace";
type Preview = ReturnType<typeof verifiedImport> & { original: SpellBook };

export function useBookImport(book: SpellBook, onExport: () => void) {
  const { t } = useTranslation("collections");
  const { spellIdBook, preparedBook } = useCollections();
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const latest = useRef<SpellBook | null>(book);
  const [isImporting, setIsImporting] = useState(false);
  const [importMode, setImportMode] = useState<Mode>("replace");
  const [preview, setPreview] = useState<Preview | null>(null);

  useLayoutEffect(() => {
    latest.current = book;
    return () => {
      latest.current = null;
    };
  }, [book]);

  function openImportPicker(mode: Mode) {
    if (isImporting) return;
    trigger.current = document.activeElement as HTMLElement;
    setImportMode(mode);
    input.current?.click();
  }

  function fail(description: string) {
    toast.error(t("import.failed-title"), { description });
  }

  function stillCurrent(original: SpellBook) {
    // Another tab may have saved before its storage event reaches this page.
    if (
      sameImportTarget(original, latest.current) &&
      sameImportTarget(original, getBook(loadCollections(), original.id))
    )
      return true;
    fail(t("import.changed"));
    return false;
  }

  async function readFile(file: File) {
    setIsImporting(true);
    try {
      const text = await file.text();
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return fail(t("import.invalid-json"));
      }
      const parsed =
        book.kind === "prepared"
          ? parsePreparedCollectionImport(raw, book.id)
          : parseSpellIdBookImport(raw);
      if (!parsed.ok)
        return fail(getCollectionImportErrorMessage(parsed.error, t));

      const ids = importIds(parsed.value);
      if (!ids.length) return fail(t("import.empty"));
      const result = verifiedImport(parsed.value, await getSpellsBatch(ids));
      if (!latest.current) return;
      if (!result.count) return fail(t("import.none-found"));
      if (!stillCurrent(book)) return;
      if (
        importMode === "merge" &&
        book.kind !== "prepared" &&
        "spellIds" in result.value
      ) {
        const existing = new Set(book.spellIds);
        const added = result.value.spellIds.filter((id) => !existing.has(id));
        if (added.length)
          spellIdBook.setSpellIds(book.id, [...book.spellIds, ...added]);
        toast.success(t("import.complete-title"), {
          description: [
            `${t("import.added-spell-ids")} ${added.length}`,
            `${t("import.already-existed")} ${result.count - added.length}`,
            `${t("import.invalid-entries-skipped")} ${parsed.value.invalidEntriesCount}`,
            `${t("import.missing-spell-ids")} ${result.missingIds.join(", ") || t("common.none")}`,
          ].join(" | "),
        });
        return;
      }
      setPreview({ ...result, original: book });
    } catch {
      fail(t("import.failed-description"));
    } finally {
      setIsImporting(false);
    }
  }

  function confirm() {
    if (!preview) return;
    setPreview(null);
    try {
      if (!stillCurrent(preview.original)) return;
      const { value, count } = preview;
      if ("entries" in value) preparedBook.replace(book.id, value);
      else spellIdBook.setSpellIds(book.id, value.spellIds);
      toast.success(t("import.complete-title"), {
        description: `${"entries" in value ? t("import.imported-entries") : t("import.imported-spell-ids")} ${count}`,
      });
    } catch {
      fail(t("import.failed-description"));
    }
  }

  const importControls = (
    <>
      <Input
        ref={input}
        className="hidden"
        type="file"
        accept=".json,application/json"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void readFile(file);
        }}
      />
      {preview && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
        >
          <DialogContent
            className="max-h-[90dvh] overflow-y-auto"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus();
            }}
          >
            <DialogHeader className="text-left">
              <DialogTitle className="pr-6">{t("import.review")}</DialogTitle>
              <DialogDescription>
                {preview.original.kind === "prepared"
                  ? t("import.replace-prepared", {
                      total: preview.original.entries.length,
                    })
                  : t("import.replace-favorites", {
                      total: preview.original.spellIds.length,
                    })}
              </DialogDescription>
            </DialogHeader>
            <div className="bg-muted space-y-1 rounded-md p-3 text-sm">
              <p className="font-medium">
                {t("import.summary", {
                  valid: preview.count,
                  skipped: preview.skipped,
                })}
              </p>
              {preview.missingIds.length > 0 && (
                <p className="text-muted-foreground max-h-24 overflow-auto [overflow-wrap:anywhere]">
                  {t("import.missing-spell-ids")}{" "}
                  {preview.missingIds.join(", ")}
                </p>
              )}
            </div>
            <DialogFooter className="flex-col sm:flex-wrap">
              <Button variant="outline" onClick={() => setPreview(null)}>
                {t("actions.cancel")}
              </Button>
              <Button variant="outline" onClick={onExport}>
                {t("import.backup")}
              </Button>
              <Button variant="destructive" onClick={confirm}>
                {t("import.confirm")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
  return { importControls, openImportPicker, isImporting, importMode };
}
