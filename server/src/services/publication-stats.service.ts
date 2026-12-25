import type {
  PublicationStats,
  PublicationClassSource,
  PublicationDomainSource,
  I18nContext,
  I18nNameOverlay,
} from "@dnd/contracts";
import { contentPrisma } from "#server/lib/content-prisma-client";
import { rulesPrisma } from "#server/lib/rules-prisma-client";
import { DND_SYSTEM } from "#server/config/constant";

export async function listPublicationStats(
  i18n: I18nContext,
): Promise<PublicationStats[]> {
  // Fixed aggregate queries, independent of browse's spell-availability scope.
  const [counts, tables] = await Promise.all([
    contentPrisma.$queryRaw<Array<{ rulebookId: number; count: bigint }>>`
      SELECT sourceRulebookId AS rulebookId, COUNT(DISTINCT id) AS count
      FROM SpellContent GROUP BY sourceRulebookId`,
    contentPrisma.$queryRaw<Array<{ name: string }>>`
      SELECT name FROM sqlite_master WHERE type = 'table'
        AND name IN ('ClassSourceImport', 'ClassSourceMapping',
                     'DomainSourceImport', 'DomainSourceMapping')`,
  ]);
  // Unmigrated/unactivated operator DBs honestly return unknown source coverage.
  const available = new Set(tables.map(({ name }) => name));
  const imported =
    available.has("ClassSourceImport") && available.has("ClassSourceMapping")
      ? await contentPrisma.classSourceImport.findUnique({ where: { id: 1 } })
      : null;
  const domains = new Map<number, PublicationDomainSource[]>();
  if (
    available.has("DomainSourceImport") &&
    available.has("DomainSourceMapping")
  ) {
    const marker = await contentPrisma.domainSourceImport.findUnique({
      where: { id: 1 },
    });
    if (marker) {
      const pairs = await contentPrisma.domainSourceMapping.findMany({
        select: { rulebookId: true, domainId: true, name: true, slug: true },
        orderBy: [{ name: "asc" }, { domainId: "asc" }],
      });
      if (pairs.length === marker.pairCount) {
        for (const { rulebookId, ...domain } of pairs) {
          const group = domains.get(rulebookId) ?? [];
          group.push(domain);
          domains.set(rulebookId, group);
        }
      }
    }
  }
  const rows = imported
    ? await contentPrisma.classSourceMapping.findMany({
        select: {
          rulebookId: true,
          classId: true,
          variantId: true,
          name: true,
          slug: true,
          prestige: true,
          listKind: true,
          disposition: true,
          relation: true,
        },
        orderBy: [{ name: "asc" }, { classId: "asc" }, { variantId: "asc" }],
      })
    : [];
  // The picker stays 3.5-only. Scope filtering also needs known 3.0 sources,
  // including books with no spells in the selected availability union.
  const sourceBooks = rows
    .filter((row) => row.disposition === "supported")
    .map((row) => row.rulebookId);
  const books = await rulesPrisma.rulebook.findMany({
    where: {
      OR: [
        { edition: { system: DND_SYSTEM } },
        { edition: { system: "DnD 3.0" }, id: { in: sourceBooks } },
      ],
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  const overlays =
    i18n.lang === "en" || !rows.length
      ? []
      : await contentPrisma.i18nCharacterClassText.findMany({
          where: {
            classId: {
              in: [
                ...new Set(
                  rows
                    .filter((row) => row.disposition === "supported")
                    .map((row) => row.classId),
                ),
              ],
            },
            lang: i18n.lang,
            variant: i18n.variant ?? "default",
          },
          select: { classId: true, name: true, variant: true },
        });
  const names = new Map<number, I18nNameOverlay>(
    overlays.map((row) => [
      row.classId,
      {
        lang: "zh",
        variant: row.variant,
        name: row.name ?? undefined,
      },
    ]),
  );
  const byBook = new Map<number, typeof rows>();
  for (const row of rows) {
    const group = byBook.get(row.rulebookId) ?? [];
    group.push(row);
    byBook.set(row.rulebookId, group);
  }
  const countByBook = new Map(
    counts.map((row) => [row.rulebookId, Number(row.count)]),
  );
  return books.map((book) => {
    const group = byBook.get(book.id) ?? [];
    const supported = domains.get(book.id);
    return {
      rulebookId: book.id,
      ...(supported && {
        domainSources: {
          coverage: "bounded-candidates" as const,
          inventoryComplete: false as const,
          supported,
        },
      }),
      siteSpellCount: countByBook.get(book.id) ?? 0,
      classSources: {
        coverage: group.length ? "bounded-candidates" : "unknown",
        inventoryComplete: false,
        handoffRevision: imported?.handoffRevision ?? null,
        supported: group
          .filter((row) => row.disposition === "supported")
          .map((row): PublicationClassSource => {
            const { listKind, relation } = row;
            if (
              listKind !== "spells" &&
              listKind !== "maneuvers" &&
              listKind !== "infusions"
            )
              throw new Error("Invalid persisted class-source list kind");
            if (
              relation !== "class-entry" &&
              relation !== "variant" &&
              relation !== "reprint"
            )
              throw new Error("Invalid persisted class-source relation");
            return {
              classId: row.classId,
              variantId: row.variantId,
              name: row.name,
              slug: row.slug,
              prestige: row.prestige,
              listKind,
              i18n: names.get(row.classId),
              relation,
            };
          }),
        excludedCandidateCount: group.filter(
          (row) => row.disposition === "excluded",
        ).length,
        uncertainCandidateCount: group.filter(
          (row) => row.disposition === "source-uncertain",
        ).length,
      },
    };
  });
}
