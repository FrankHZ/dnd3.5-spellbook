import type { MouseEvent } from "react";
import { Link, useParams } from "react-router";
import { useTranslation } from "react-i18next";

import { Button } from "~/components/ui/button";
import { PageHeader } from "~/components/PageHeader";
import { StatusCard } from "~/components/StatusCard";
import { useCollections } from "~/state/collections-state";
import { getBook } from "~/storage/collections";
import { PreparedBookDetail } from "./prepared/PreparedBookDetail";
import { PreparedBookJsonActions } from "./prepared/PreparedBookJsonActions";
import { SpellIdBookDetail } from "./spell-id/SpellIdBookDetail";
import { SpellIdBookJsonActions } from "./spell-id/SpellIdBookJsonActions";
import { getCollectionDisplayName } from "./collection-display-name";

// Keyboard removal unmounts the focused button. Prefer a non-destructive
// action in the next row, then the previous row, then the book's Back link.
function keepRowFocus(event: MouseEvent<HTMLDivElement>) {
  if (event.detail !== 0 || !(event.target instanceof Element)) return;
  const row = event.target.closest("[data-book-row]");
  if (!row) return;
  const page = event.currentTarget;
  const rows = Array.from(page.querySelectorAll("[data-book-row]"));
  const index = rows.indexOf(row);
  requestAnimationFrame(() => {
    if (row.isConnected || document.activeElement !== document.body) return;
    const neighbor = rows[index + 1] ?? rows[index - 1];
    const action = neighbor?.querySelector<HTMLElement>("a, button");
    (action ?? page.querySelector<HTMLElement>("[data-book-back]"))?.focus();
  });
}

export default function SpellbookDetailPage() {
  const { t } = useTranslation("collections");
  const { t: tDefault } = useTranslation("collections-default");
  const { id } = useParams();
  const bookId = id ?? "";
  const { collections } = useCollections();
  const book = getBook(collections, bookId) ?? null;

  if (!book) {
    return (
      <div className="page-single">
        <StatusCard
          title={t("books.not-found-title")}
          description={t("books.unknown-id", { bookId })}
        />
      </div>
    );
  }

  const pageClass = book.kind === "prepared" ? "page-wide" : "page-single";

  return (
    <div className={pageClass} onClickCapture={keepRowFocus}>
      <PageHeader
        title={getCollectionDisplayName(book, tDefault)}
        actions={
          <>
            {book.kind === "prepared" && (
              <PreparedBookJsonActions book={book} />
            )}
            {book.kind === "spellbook" && (
              <SpellIdBookJsonActions book={book} />
            )}

            <Button asChild size="sm" variant="outline">
              <Link data-book-back to="/spellbooks">{t("actions.back")}</Link>
            </Button>
          </>
        }
      />

      {book.kind === "spellbook" && <SpellIdBookDetail book={book} />}
      {book.kind === "prepared" && <PreparedBookDetail book={book} />}
    </div>
  );
}
