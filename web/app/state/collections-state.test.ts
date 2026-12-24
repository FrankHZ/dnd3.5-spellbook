import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  defaultCollectionsState,
  loadCollections,
  saveCollections,
  subscribeCollections,
} from "~/storage/collections";
import { getPreparedEntries } from "~/storage/collections.selectors";
import {
  LS_KEY_COLLECTIONS,
  LS_KEY_PREFS,
  PREPARED_BOOK_ID,
} from "~/storage/keys";
import {
  createMemoryStorage,
  installMemoryStorage,
} from "~/storage/storage-test-utils";
import { CollectionsProvider, useCollections } from "./collections-state";

const storage = installMemoryStorage();

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Keep real callbacks from independent renders without delivering storage events.
function openPage() {
  let page!: ReturnType<typeof useCollections>;
  function Capture() {
    page = useCollections();
    return null;
  }
  renderToStaticMarkup(
    createElement(CollectionsProvider, { children: createElement(Capture) }),
  );
  return page;
}

function entries() {
  return getPreparedEntries(loadCollections());
}

describe("collections across pages", () => {
  it("consumes separate copies in both directions and resets only used entries", () => {
    const setup = openPage().prepared;
    const first = setup.add(42, { notes: "first" });
    const second = setup.add(42, { notes: "second" });
    const reserved = setup.add(12);
    setup.setEntry(reserved, { state: "reserved" });
    const a = openPage();
    const b = openPage();

    a.preparedBook.setEntry(PREPARED_BOOK_ID, first, { state: "used" });
    b.preparedBook.setEntry(PREPARED_BOOK_ID, second, { state: "used" });
    expect(getPreparedEntries(openPage().collections)).toMatchObject([
      { entryId: first, spellId: 42, state: "used", notes: "first" },
      { entryId: second, spellId: 42, state: "used", notes: "second" },
      { entryId: reserved, state: "reserved" },
    ]);

    a.prepared.resetUsed();
    expect(entries().map((e) => e.state)).toEqual(["ok", "ok", "reserved"]);
    b.prepared.setEntry(second, { state: "used" });
    a.prepared.setEntry(first, { state: "used" });
    expect(entries().map((e) => e.state)).toEqual(["used", "used", "reserved"]);
  });

  it("preserves use, legacy IDs and favorites through rapid adds from an old page", () => {
    storage.setItem(
      LS_KEY_COLLECTIONS,
      JSON.stringify({
        version: 2,
        books: [
          {
            id: PREPARED_BOOK_ID,
            kind: "prepared",
            name: "Prepared",
            entries: [{ spellId: 7, used: false, notes: "legacy" }],
            selectedClassIds: [2],
            selectedDomainIds: [3],
          },
        ],
      }),
    );
    const favorites = openPage();
    const prepared = openPage();
    const [{ entryId }] = entries();
    prepared.prepared.setEntry(entryId, { state: "used" });
    favorites.spellbook.toggleDefault(7);
    prepared.spellbook.toggleDefault(9);
    const added = Array.from({ length: 10 }, () => favorites.prepared.add(7));

    const refreshed = openPage();
    expect(refreshed.spellbook.isInDefault(7)).toBe(true);
    expect(refreshed.spellbook.isInDefault(9)).toBe(true);
    expect(refreshed.prepared.getPrefs()).toEqual({
      selectedClassIds: [2],
      selectedDomainIds: [3],
    });
    expect(entries()[0]).toMatchObject({
      entryId,
      state: "used",
      notes: "legacy",
    });
    expect(new Set(added).size).toBe(10);
    expect(
      entries()
        .slice(1)
        .map((e) => e.entryId),
    ).toEqual(added);
  });

  it("patches only specified fields, with last edit winning and no resurrection", () => {
    const a = openPage().prepared;
    const b = openPage();
    const id = a.add(1);
    a.setEntry(id, { state: "used", notes: "old" });
    b.prepared.setEntry(id, { notes: "new" });
    expect(entries()[0]).toMatchObject({ state: "used", notes: "new" });
    a.removeEntry(id);
    b.prepared.setEntry(id, { state: "ok" });
    expect(entries()).toEqual([]);

    a.add(2);
    storage.removeItem(LS_KEY_COLLECTIONS);
    b.spellbook.toggleDefault(8);
    expect(entries()).toEqual([]);
  });

  it("resolves the latest active book while explicit operations stay scoped", () => {
    const old = openPage();
    const state = loadCollections();
    state.activePreparedBookId = "other";
    state.books.push({
      kind: "prepared",
      id: "other",
      name: "Other",
      entries: [],
      selectedClassIds: [],
      selectedDomainIds: [],
    });
    saveCollections(state);
    old.prepared.add(9);
    old.preparedBook.add(PREPARED_BOOK_ID, 3);
    const fresh = openPage();
    expect(fresh.prepared.isInPrepared(9)).toBe(true);
    expect(fresh.prepared.isInPrepared(3)).toBe(false);
    expect(fresh.preparedBook.isInPrepared(PREPARED_BOOK_ID, 3)).toBe(true);
  });

  it("catches up on subscribe, ignores stale payloads and never echoes changes", () => {
    const target = new EventTarget();
    vi.stubGlobal("window", target);
    function notify(key: string | null, storageArea = storage) {
      target.dispatchEvent(
        Object.assign(new Event("storage"), {
          key,
          storageArea,
          newValue: JSON.stringify(defaultCollectionsState),
        }),
      );
    }

    const write = vi.spyOn(storage, "setItem");
    const render = vi.fn();
    const page = openPage();
    expect(write).not.toHaveBeenCalled();
    page.prepared.add(4);
    const unsubscribe = subscribeCollections(render);
    expect(render).toHaveBeenLastCalledWith(loadCollections());
    notify(LS_KEY_PREFS);
    notify(LS_KEY_COLLECTIONS, createMemoryStorage());
    expect(render).toHaveBeenCalledTimes(1);

    page.prepared.add(5);
    notify(LS_KEY_COLLECTIONS);
    expect(render).toHaveBeenLastCalledWith(loadCollections());
    storage.removeItem(LS_KEY_COLLECTIONS);
    notify(LS_KEY_COLLECTIONS);
    expect(render).toHaveBeenLastCalledWith(defaultCollectionsState);
    page.prepared.add(1);
    storage.clear();
    notify(null);
    expect(render).toHaveBeenLastCalledWith(defaultCollectionsState);
    expect(write).toHaveBeenCalledTimes(3);
    unsubscribe();
    notify(LS_KEY_COLLECTIONS);
    expect(render).toHaveBeenCalledTimes(4);
  });
});
