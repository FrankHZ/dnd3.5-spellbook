import type {
  ClassListResponse,
  DomainListResponse,
  PublicationStats,
} from "@dnd/contracts";

// CharacterClass IDs, independent of translation, variants and list availability.
export const phbClasses: ReadonlySet<number> = new Set([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
]);

export function classScope(
  available: ClassListResponse | undefined,
  restrict: boolean,
  stats?: PublicationStats[],
) {
  return sourceScope(
    available,
    restrict,
    stats,
    (id) => phbClasses.has(id),
    (book) =>
      book.classSources?.coverage === "bounded-candidates"
        ? book.classSources.supported.map((s) => s.classId)
        : [],
  );
}

export function domainScope(
  available: DomainListResponse | undefined,
  restrict: boolean,
  stats?: PublicationStats[],
) {
  // The 22 PHB 3.5 domain IDs form a contiguous block, independent of class IDs.
  return sourceScope(
    available,
    restrict,
    stats,
    (id) => id >= 97 && id <= 118,
    (book) =>
      book.domainSources?.coverage === "bounded-candidates"
        ? book.domainSources.supported.map((s) => s.domainId)
        : [],
  );
}

function sourceScope(
  available: ClassListResponse | DomainListResponse | undefined,
  restrict: boolean,
  stats: PublicationStats[] | undefined,
  exempt: (id: number) => boolean,
  supported: (book: PublicationStats) => number[],
) {
  const candidates = new Set<number>();
  const unknown = new Set<number>();
  const known = new Set<number>();
  const enabled = new Set<number>();
  // The server resolves empty selections to the default edition.
  const books = new Set(available?.rulebookIds);
  if (restrict) {
    for (const book of stats ?? []) {
      for (const id of supported(book)) {
        known.add(id);
        if (books.has(book.rulebookId)) enabled.add(id);
      }
    }
  }
  for (const { id } of available?.items ?? []) {
    if (restrict && !exempt(id)) {
      if (!known.has(id)) unknown.add(id);
      else if (!enabled.has(id)) continue;
    }
    candidates.add(id);
  }
  return { candidates, unknown };
}
