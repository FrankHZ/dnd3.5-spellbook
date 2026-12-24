import type {
  PublicationClassSource,
  PublicationStats,
  Rulebook,
} from "@dnd/contracts";

// PHB core 11 CharacterClass IDs stay unannotated by design.
export const PHB_CORE_CLASS_IDS = new Set([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
]);

export type LevelPublicationSource = {
  rulebook: Rulebook;
  relation?: PublicationClassSource["relation"];
};

export type LevelSourceIndex = {
  classes: Map<number, LevelPublicationSource[]>;
  domains: Map<number, LevelPublicationSource[]>;
};

const RELATION_RANK: Record<PublicationClassSource["relation"], number> = {
  "class-entry": 0,
  variant: 1,
  reprint: 2,
};

function compareSources(
  a: LevelPublicationSource,
  b: LevelPublicationSource,
): number {
  const rankA = a.relation ? RELATION_RANK[a.relation] : 0;
  const rankB = b.relation ? RELATION_RANK[b.relation] : 0;
  if (rankA !== rankB) return rankA - rankB;

  const orderA = a.rulebook.publicationDisplayOrder ?? Number.MAX_SAFE_INTEGER;
  const orderB = b.rulebook.publicationDisplayOrder ?? Number.MAX_SAFE_INTEGER;
  if (orderA !== orderB) return orderA - orderB;

  return a.rulebook.id - b.rulebook.id;
}

function finalizeMap(
  raw: Map<number, Map<number, LevelPublicationSource>>,
): Map<number, LevelPublicationSource[]> {
  const out = new Map<number, LevelPublicationSource[]>();
  for (const [id, byRulebook] of raw) {
    const list = Array.from(byRulebook.values()).sort(compareSources);
    if (list.length > 0) {
      out.set(id, list);
    }
  }
  return out;
}

export function buildLevelSourceIndex(
  stats: readonly PublicationStats[] | undefined,
  rulebooks: readonly Rulebook[] | undefined,
): LevelSourceIndex {
  const classesRaw = new Map<number, Map<number, LevelPublicationSource>>();
  const domainsRaw = new Map<number, Map<number, LevelPublicationSource>>();

  if (!stats?.length || !rulebooks?.length) {
    return { classes: new Map(), domains: new Map() };
  }

  const rulebookById = new Map<number, Rulebook>();
  for (const rulebook of rulebooks) {
    rulebookById.set(rulebook.id, rulebook);
  }

  for (const stat of stats) {
    const rulebook = rulebookById.get(stat.rulebookId);
    if (!rulebook) continue;

    if (stat.classSources?.coverage === "bounded-candidates") {
      for (const source of stat.classSources.supported) {
        if (PHB_CORE_CLASS_IDS.has(source.classId)) continue;
        let byRulebook = classesRaw.get(source.classId);
        if (!byRulebook) {
          byRulebook = new Map();
          classesRaw.set(source.classId, byRulebook);
        }
        const existing = byRulebook.get(rulebook.id);
        if (
          !existing ||
          (existing.relation ? RELATION_RANK[existing.relation] : 0) >
            RELATION_RANK[source.relation]
        ) {
          byRulebook.set(rulebook.id, {
            rulebook,
            relation: source.relation,
          });
        }
      }
    }

    if (stat.domainSources?.coverage === "bounded-candidates") {
      for (const source of stat.domainSources.supported) {
        let byRulebook = domainsRaw.get(source.domainId);
        if (!byRulebook) {
          byRulebook = new Map();
          domainsRaw.set(source.domainId, byRulebook);
        }
        if (!byRulebook.has(rulebook.id)) {
          byRulebook.set(rulebook.id, { rulebook });
        }
      }
    }
  }

  return {
    classes: finalizeMap(classesRaw),
    domains: finalizeMap(domainsRaw),
  };
}
