import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  getBook,
  isInBook,
  loadCollections,
  subscribeCollections,
  updateCollections,
} from "~/storage/collections";
import {
  getActivePreparedBook,
  getPreparedBookById,
  getPreparedPrefs,
  getPreparedPrefsByBookId,
  type PreparedPrefs,
} from "~/storage/collections.selectors";
import type {
  CollectionsState,
  PreparedEntry,
  SpellIdBook,
} from "~/storage/collections.type";
import { normalizePositiveIntIds } from "~/storage/prepared-normalize";
import { DEFAULT_BOOK_ID } from "~/storage/keys";

type AddPreparedOptions = {
  notes?: string | undefined;
};

type PreparedEntryPatch = Partial<Omit<PreparedEntry, "entryId" | "spellId">>;

type Ctx = {
  collections: CollectionsState;

  spellbook: {
    toggleDefault: (spellId: number) => void;
    isInDefault: (spellId: number) => boolean;
  };

  spellIdBook: {
    setSpellIds: (bookId: string, spellIds: number[]) => void;
  };

  prepared: {
    add: (spellId: number, opts?: AddPreparedOptions) => string;
    removeEntry: (entryId: string) => void;
    removeAllBySpellId: (spellId: number) => void;
    clear: () => void;
    setEntry: (entryId: string, patch: PreparedEntryPatch) => void;
    resetUsed: () => void;
    isInPrepared: (spellId: number) => boolean;
    getPrefs: () => PreparedPrefs;
    setSelectedClassIds(ids: number[]): void;
    setSelectedDomainIds(ids: number[]): void;
  };

  preparedBook: {
    add: (bookId: string, spellId: number, opts?: AddPreparedOptions) => string;
    replace: (
      bookId: string,
      next: {
        entries: PreparedEntry[];
        selectedClassIds: number[];
        selectedDomainIds: number[];
      },
    ) => void;
    removeEntry: (bookId: string, entryId: string) => void;
    removeAllBySpellId: (bookId: string, spellId: number) => void;
    clear: (bookId: string) => void;
    setEntry: (
      bookId: string,
      entryId: string,
      patch: PreparedEntryPatch,
    ) => void;
    resetUsed: (bookId: string) => void;
    isInPrepared: (bookId: string, spellId: number) => boolean;
    getPrefs: (bookId: string) => PreparedPrefs;
    setSelectedClassIds(bookId: string, ids: number[]): void;
    setSelectedDomainIds(bookId: string, ids: number[]): void;
  };
};

function makeEntryId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getSpellIdBookById(
  state: CollectionsState,
  bookId: string,
): SpellIdBook | null {
  const book = getBook(state, bookId);
  if (!book || book.kind === "prepared") return null;
  return book;
}

function getPreparedTarget(state: CollectionsState, bookId: string | null) {
  return bookId === null
    ? getActivePreparedBook(state)
    : getPreparedBookById(state, bookId);
}

const CollectionsContext = createContext<Ctx | null>(null);

export function CollectionsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [collections, setSnapshot] = useState(loadCollections);

  useEffect(() => subscribeCollections(setSnapshot), []);

  const value = useMemo<Ctx>(() => {
    function setCollections(edit: (draft: CollectionsState) => void) {
      setSnapshot(updateCollections(edit));
    }

    const preparedBook = {
      add: (bookId: string | null, spellId, opts) => {
        const entryId = makeEntryId();
        setCollections((draft) => {
          const b = getPreparedTarget(draft, bookId);
          if (!b) return;

          const entry: PreparedEntry = {
            entryId,
            spellId,
            state: "ok",
            notes: opts?.notes,
          } satisfies PreparedEntry;
          b.entries.push(entry);
        });

        return entryId;
      },
      replace: (bookId, next) => {
        setCollections((draft) => {
          const b = getPreparedBookById(draft, bookId);
          if (!b) return;
          b.entries = [...next.entries];
          b.selectedClassIds = Array.from(
            new Set(
              next.selectedClassIds.filter((n) => Number.isInteger(n) && n > 0),
            ),
          );
          b.selectedDomainIds = Array.from(
            new Set(
              next.selectedDomainIds.filter(
                (n) => Number.isInteger(n) && n > 0,
              ),
            ),
          );
        });
      },
      removeEntry: (bookId: string | null, entryId) => {
        setCollections((draft) => {
          const b = getPreparedTarget(draft, bookId);
          if (!b) return;

          const idx = b.entries.findIndex((e) => e.entryId === entryId);
          if (idx >= 0) b.entries.splice(idx, 1);
        });
      },
      removeAllBySpellId: (bookId: string | null, spellId) => {
        setCollections((draft) => {
          const b = getPreparedTarget(draft, bookId);
          if (!b) return;
          b.entries = b.entries.filter((e) => e.spellId !== spellId);
        });
      },
      clear: (bookId: string | null) => {
        setCollections((draft) => {
          const b = getPreparedTarget(draft, bookId);
          if (!b) return;
          b.entries = [];
        });
      },
      setEntry: (bookId: string | null, entryId, patch) => {
        setCollections((draft) => {
          const b = getPreparedTarget(draft, bookId);
          if (!b) return;
          const e = b.entries.find((x) => x.entryId === entryId);
          if (!e) return;
          Object.assign(e, patch);
        });
      },
      resetUsed: (bookId: string | null) => {
        setCollections((draft) => {
          const b = getPreparedTarget(draft, bookId);
          if (!b) return;
          for (const e of b.entries.filter((e) => e.state === "used")) {
            e.state = "ok";
          }
        });
      },
      isInPrepared: (bookId, spellId) => {
        const b = getPreparedBookById(collections, bookId);
        return b ? b.entries.some((e) => e.spellId === spellId) : false;
      },
      getPrefs: (bookId) => getPreparedPrefsByBookId(collections, bookId),
      setSelectedClassIds: (bookId: string | null, ids) => {
        setCollections((draft) => {
          const b = getPreparedTarget(draft, bookId);
          if (!b) return;
          b.selectedClassIds = Array.from(
            new Set(ids.filter((n) => Number.isInteger(n) && n > 0)),
          );
        });
      },
      setSelectedDomainIds: (bookId: string | null, ids) => {
        setCollections((draft) => {
          const b = getPreparedTarget(draft, bookId);
          if (!b) return;
          b.selectedDomainIds = Array.from(
            new Set(ids.filter((n) => Number.isInteger(n) && n > 0)),
          );
        });
      },
    } satisfies Ctx["preparedBook"];

    return {
      collections,
      spellbook: {
        toggleDefault: (spellId) => {
          setCollections((draft) => {
            const b = getBook(draft, DEFAULT_BOOK_ID);
            if (!b || b.kind === "prepared") return;
            const i = b.spellIds.indexOf(spellId);
            if (i >= 0) b.spellIds.splice(i, 1);
            else b.spellIds.push(spellId);
          });
        },
        isInDefault: (spellId) => {
          const b = collections.books.find((x) => x.id === DEFAULT_BOOK_ID);
          return b ? isInBook(b, spellId) : false;
        },
      },
      spellIdBook: {
        setSpellIds: (bookId, spellIds) => {
          setCollections((draft) => {
            const b = getSpellIdBookById(draft, bookId);
            if (!b) return;
            b.spellIds = normalizePositiveIntIds(spellIds);
          });
        },
      },
      // Resolve the active book in the latest draft, even for a stale callback.
      prepared: {
        add: (spellId, opts) => preparedBook.add(null, spellId, opts),
        removeEntry: (entryId) => preparedBook.removeEntry(null, entryId),
        removeAllBySpellId: (spellId) =>
          preparedBook.removeAllBySpellId(null, spellId),
        clear: () => preparedBook.clear(null),
        setEntry: (entryId, patch) => preparedBook.setEntry(null, entryId, patch),
        resetUsed: () => preparedBook.resetUsed(null),
        isInPrepared: (spellId) =>
          getActivePreparedBook(collections)?.entries.some(
            (entry) => entry.spellId === spellId,
          ) ?? false,
        getPrefs: () => getPreparedPrefs(collections),
        setSelectedClassIds: (ids) => preparedBook.setSelectedClassIds(null, ids),
        setSelectedDomainIds: (ids) => preparedBook.setSelectedDomainIds(null, ids),
      },
      preparedBook,
    };
  }, [collections]);

  return (
    <CollectionsContext.Provider value={value}>
      {children}
    </CollectionsContext.Provider>
  );
}

export function useCollections() {
  const ctx = useContext(CollectionsContext);
  if (!ctx)
    throw new Error("useCollections must be used within CollectionsProvider");
  return ctx;
}
