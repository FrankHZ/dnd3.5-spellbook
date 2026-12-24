import type { ClassListResponse, PublicationStats } from "@dnd/contracts";

// CharacterClass IDs, independent of translation, variants and list availability.
export const phbClasses: ReadonlySet<number> = new Set([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
]);

export function classScope(
  available: ClassListResponse | undefined,
  restrict: boolean,
  stats?: PublicationStats[],
) {
  const candidates = new Set<number>();
  const unknown = new Set<number>();
  const known = new Set<number>();
  const enabled = new Set<number>();
  // The server resolves empty selections to the default edition.
  const books = new Set(available?.rulebookIds);
  if (restrict) {
    for (const { rulebookId, classSources } of stats ?? []) {
      if (classSources?.coverage !== "bounded-candidates") continue;
      for (const { classId } of classSources.supported) {
        known.add(classId);
        if (books.has(rulebookId)) enabled.add(classId);
      }
    }
  }
  for (const { id } of available?.items ?? []) {
    if (restrict && !phbClasses.has(id)) {
      if (!known.has(id)) unknown.add(id);
      else if (!enabled.has(id)) continue;
    }
    candidates.add(id);
  }
  return { candidates, unknown };
}
