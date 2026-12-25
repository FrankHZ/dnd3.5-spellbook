import {
  SPELL_RESISTANCE_PHRASES,
  SPELL_SAVING_THROW_PHRASES,
} from "@dnd/contracts";
import type {
  I18nContext,
  RulebookId,
  SpellComponentFilters,
  SpellMechanicDetailFacet,
  SpellMechanicFilters,
  SpellMechanicDetailMetadata,
  SpellMechanicDisplayCoverage,
  SpellTaxonomyFilterIds,
} from "@dnd/contracts";
import { contentPrisma } from "#server/lib/content-prisma-client";
import { Prisma } from "#prisma-content/generated/client";
import { SpellRow } from "#server/services/spells/spells.repo.rules";
import {
  expandDescriptorBucketFilterIds,
  expandSchoolFilterIds,
  expandSubschoolFilterIds,
} from "#server/services/spells/taxonomy-normalization";
import { toFts5Query } from "#server/services/spells/full-text-query";

type LegacyShapedSpell = SpellRow & {
  added: Date;
  description: string;
  description_html: string;
  verified: boolean;
  verified_author_id: number | null;
  verified_time: Date | null;
  mechanicDetailMetadata?: SpellMechanicDetailMetadata | undefined;
};

type MechanicFacetRow = Prisma.SpellMechanicFacetGetPayload<
  Record<string, never>
>;

const CONTENT_SEARCH_SCHEMA_VERSION = 2;

export type NormalizedFullTextSearchInput = {
  i18n: I18nContext;
  q: string;
  rulebookIds: number[];
  classIds: number[];
  domainIds: number[];
  level: number | "all" | null;
  taxonomyFilters: SpellTaxonomyFilterIds;
  componentFilters: SpellComponentFilters;
  mechanicFilters: SpellMechanicFilters;
  page: number;
  pageSize: number;
};

function normalizedTaxonomyWhere(filters: SpellTaxonomyFilterIds) {
  const conditions: Prisma.Sql[] = [];

  const facetCondition = (facetType: string, ids: number[]) => Prisma.sql`
    EXISTS (
      SELECT 1
      FROM "SpellTaxonomyFacet" tf
      WHERE tf."spellId" = s."id"
        AND tf."facetType" = ${facetType}
        AND tf."reviewStatus" = 'accepted'
        AND tf."legacyFacetId" IN (${Prisma.join(ids)})
    )
  `;

  const descriptorFacetCondition = () => {
    const descriptorConditions: Prisma.Sql[] = [];
    const bucketLegacyIds = expandDescriptorBucketFilterIds(
      filters.descriptorBuckets,
    );

    if (filters.descriptorIds.length > 0) {
      descriptorConditions.push(
        Prisma.sql`tf."legacyFacetId" IN (${Prisma.join(filters.descriptorIds)})`,
      );
    }
    if (filters.descriptorBuckets.includes("see-text")) {
      descriptorConditions.push(Prisma.sql`tf."facetKey" = 'see-text'`);
    }
    if (bucketLegacyIds.length > 0) {
      descriptorConditions.push(
        Prisma.sql`tf."legacyFacetId" IN (${Prisma.join(bucketLegacyIds)})`,
      );
    }
    if (descriptorConditions.length === 0) return null;

    return Prisma.sql`
      EXISTS (
        SELECT 1
        FROM "SpellTaxonomyFacet" tf
        WHERE tf."spellId" = s."id"
          AND tf."facetType" = 'descriptor'
          AND tf."reviewStatus" = 'accepted'
          AND (${Prisma.join(descriptorConditions, " OR ")})
      )
    `;
  };

  if (filters.schoolIds.length > 0) {
    conditions.push(
      facetCondition("school", expandSchoolFilterIds(filters.schoolIds)),
    );
  }
  if (filters.subschoolIds.length > 0) {
    conditions.push(
      facetCondition(
        "subschool",
        expandSubschoolFilterIds(filters.subschoolIds),
      ),
    );
  }
  const descriptorCondition = descriptorFacetCondition();
  if (descriptorCondition) {
    conditions.push(descriptorCondition);
  }

  return conditions.length > 0
    ? Prisma.sql`AND ${Prisma.join(conditions, " AND ")}`
    : Prisma.empty;
}

function normalizedComponentWhere(filters: SpellComponentFilters) {
  const conditions = filters.componentKeys.map(
    (componentType) => Prisma.sql`
    EXISTS (
      SELECT 1
      FROM "SpellComponent" cf
      WHERE cf."spellId" = s."id"
        AND cf."componentType" = ${componentType}
        AND cf."present" = true
        AND cf."reviewStatus" = 'accepted'
    )
  `,
  );

  return conditions.length > 0
    ? Prisma.sql`AND ${Prisma.join(conditions, " AND ")}`
    : Prisma.empty;
}

function normalizedMechanicWhere(filters: SpellMechanicFilters) {
  const conditions: Prisma.Sql[] = [];
  const mechanicCondition = (
    mechanicType: string,
    keys: string[],
  ) => Prisma.sql`
    EXISTS (
      SELECT 1
      FROM "SpellMechanicFacet" mf
      WHERE mf."spellId" = s."id"
        AND mf."mechanicType" = ${mechanicType}
        AND mf."reviewStatus" = 'accepted'
        AND mf."category" IN (${Prisma.join(keys)})
    )
  `;

  if (filters.castingTimeKeys.length > 0) {
    conditions.push(mechanicCondition("casting_time", filters.castingTimeKeys));
  }
  if (filters.rangeKeys.length > 0) {
    conditions.push(mechanicCondition("range", filters.rangeKeys));
  }
  if (filters.durationKeys.length > 0) {
    conditions.push(mechanicCondition("duration", filters.durationKeys));
  }
  if (filters.savingThrowKeys.length > 0) {
    conditions.push(mechanicCondition("saving_throw", filters.savingThrowKeys));
  }
  if (filters.spellResistanceKeys.length > 0) {
    conditions.push(
      mechanicCondition("spell_resistance", filters.spellResistanceKeys),
    );
  }

  return conditions.length > 0
    ? Prisma.sql`AND ${Prisma.join(conditions, " AND ")}`
    : Prisma.empty;
}

function normalizedListWhere(input: NormalizedFullTextSearchInput) {
  const hasListScope =
    input.classIds.length > 0 ||
    input.domainIds.length > 0 ||
    input.level !== null;
  if (!hasListScope) return Prisma.empty;

  const listKinds: Prisma.Sql[] = [];
  if (input.classIds.length > 0) {
    listKinds.push(Prisma.sql`
      (le."listType" = 'class' AND le."ownerLegacyId" IN (${Prisma.join(input.classIds)}))
    `);
  }
  if (input.domainIds.length > 0) {
    listKinds.push(Prisma.sql`
      (le."listType" = 'domain' AND le."ownerLegacyId" IN (${Prisma.join(input.domainIds)}))
    `);
  }
  if (listKinds.length === 0) {
    listKinds.push(Prisma.sql`le."listType" IN ('class', 'domain')`);
  }
  const levelCondition =
    typeof input.level === "number"
      ? Prisma.sql`AND le."level" = ${input.level}`
      : Prisma.empty;

  return Prisma.sql`
    AND EXISTS (
      SELECT 1
      FROM "SpellListEntry" le
      WHERE le."spellId" = s."id"
        AND (${Prisma.join(listKinds, " OR ")})
        ${levelCondition}
    )
  `;
}

function fullTextEligibleRows(
  input: NormalizedFullTextSearchInput,
  matchQuery: string,
) {
  const variant = input.i18n.variant ?? "effective";
  const selectedDocuments = input.i18n.lang === "zh"
    ? Prisma.sql`AND (("SpellSearchDocument"."lang" = 'en' AND "SpellSearchDocument"."variant" = 'default')
        OR ("SpellSearchDocument"."lang" = 'zh' AND (
          ("SpellSearchDocument"."variant" = ${variant}
            ${variant === "effective" ? Prisma.sql`AND EXISTS (
              SELECT 1 FROM I18nSpellText chosen WHERE chosen.spellId = s."legacySpellId"
                AND chosen.lang = 'zh' AND chosen.variant = 'effective')` : Prisma.empty})
          ${variant === "effective" ? Prisma.sql`OR ("SpellSearchDocument"."variant" = 'chm' AND NOT EXISTS (
            SELECT 1 FROM I18nSpellText chosen WHERE chosen.spellId = s."legacySpellId"
              AND chosen.lang = 'zh' AND chosen.variant = 'effective'))` : Prisma.empty})))`
    : Prisma.sql`AND "SpellSearchDocument"."lang" = 'en' AND "SpellSearchDocument"."variant" = 'default'`;
  return Prisma.sql`
    SELECT
      s."legacySpellId" AS id,
      -"SpellSearchDocument"."rank" AS score
    FROM "SpellSearchDocument"
    JOIN "SpellContent" s
      ON s."legacySpellId" = CAST("SpellSearchDocument"."spellId" AS INTEGER)
    WHERE "SpellSearchDocument" MATCH ${matchQuery}
      AND "SpellSearchDocument"."rank"
        MATCH 'bm25(0.0, 0.0, 0.0, 12.0, 8.0, 4.0, 2.0, 1.0)'
      AND s."sourceRulebookId" IN (${Prisma.join(input.rulebookIds)})
      ${selectedDocuments}
      ${normalizedTaxonomyWhere(input.taxonomyFilters)}
      ${normalizedComponentWhere(input.componentFilters)}
      ${normalizedMechanicWhere(input.mechanicFilters)}
      ${normalizedListWhere(input)}
  `;
}

export async function hasCompatibleContentSearchIndex() {
  const tableRows = await contentPrisma.$queryRaw<Array<{ name: string }>>`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table'
      AND name IN ('SpellSearchDocument', 'SpellSearchIndexState')
  `;
  if (new Set(tableRows.map((row) => row.name)).size !== 2) return false;

  const stateRows = await contentPrisma.$queryRaw<
    Array<{ schemaVersion: number; documentCount: number }>
  >`
    SELECT "schemaVersion", "documentCount"
    FROM "SpellSearchIndexState"
    WHERE "id" = 1
  `;
  const state = stateRows[0];
  return (
    state?.schemaVersion === CONTENT_SEARCH_SCHEMA_VERSION &&
    Number(state.documentCount) > 0
  );
}

export async function queryNormalizedFullTextSearch(
  input: NormalizedFullTextSearchInput,
) {
  if (input.rulebookIds.length === 0) return { total: 0, ids: [] };
  const matchQuery = toFts5Query(input.q);
  if (!matchQuery) return { total: 0, ids: [] };
  if (!(await hasCompatibleContentSearchIndex())) return null;

  const eligibleRows = fullTextEligibleRows(input, matchQuery);
  const countRows = await contentPrisma.$queryRaw<Array<{ total: number }>>(
    Prisma.sql`
      WITH eligible AS (${eligibleRows}),
      best AS (
        SELECT id, MAX(score) AS score
        FROM eligible
        GROUP BY id
      )
      SELECT COUNT(*) AS total FROM best
    `,
  );
  const total = Number(countRows[0]?.total ?? 0);
  const offset = (input.page - 1) * input.pageSize;
  const pageRows = await contentPrisma.$queryRaw<
    Array<{ id: number; score: number }>
  >(
    Prisma.sql`
      WITH eligible AS (${eligibleRows}),
      best AS (
        SELECT id, MAX(score) AS score
        FROM eligible
        GROUP BY id
      )
      SELECT best.id, best.score
      FROM best
      JOIN "SpellContent" s ON s."legacySpellId" = best.id
      ORDER BY best.score DESC, s."canonicalName" COLLATE NOCASE ASC, best.id ASC
      LIMIT ${input.pageSize} OFFSET ${offset}
    `,
  );
  return {
    total,
    ids: pageRows.map((row) => Number(row.id)),
  };
}

export async function queryNormalizedIdsByName(
  name: string,
  rulebookIds: number[],
  taxonomyFilters: SpellTaxonomyFilterIds,
  componentFilters: SpellComponentFilters,
  mechanicFilters: SpellMechanicFilters,
  maxCandidates: number,
) {
  if (rulebookIds.length === 0) return [];

  const qLower = name.toLowerCase();
  const like = `%${qLower}%`;
  const idRows = await contentPrisma.$queryRaw<Array<{ id: number }>>(
    Prisma.sql`
      SELECT s."legacySpellId" AS id
      FROM "SpellContent" s
      WHERE s."sourceRulebookId" IN (${Prisma.join(rulebookIds)})
        AND LOWER(s."canonicalName") LIKE ${like}
        ${normalizedTaxonomyWhere(taxonomyFilters)}
        ${normalizedComponentWhere(componentFilters)}
        ${normalizedMechanicWhere(mechanicFilters)}
      ORDER BY LOWER(s."canonicalName") ASC, s."legacySpellId" ASC
      LIMIT ${maxCandidates}
    `,
  );

  return idRows.map((row) => Number(row.id));
}

export async function fetchNormalizedSpellsInOrder(ids: number[]) {
  return hydrateNormalizedSpells(ids);
}

export async function queryNormalizedSpellDetail(id: number) {
  const rows = await hydrateNormalizedSpells([id], {
    includeMechanicDetails: true,
  });
  return rows[0] ?? null;
}

export async function queryNormalizedSpellsByIds(ids: number[]) {
  if (ids.length === 0) return [];
  return hydrateNormalizedSpells(ids);
}

export async function queryNormalizedByExactNames(
  names: string[],
  rulebookIds: RulebookId[],
): Promise<SpellRow[]> {
  if (names.length === 0 || rulebookIds.length === 0) return [];

  const spells = await contentPrisma.spellContent.findMany({
    where: {
      canonicalName: { in: names },
      sourceRulebookId: { in: rulebookIds },
    },
    select: {
      legacySpellId: true,
      canonicalName: true,
      slug: true,
    },
  });

  return spells.map((spell) => ({
    id: spell.legacySpellId,
    name: spell.canonicalName,
    slug: spell.slug,
  })) as SpellRow[];
}

export async function queryNormalizedByClassAndDomainWithLevel(
  classIds: number[],
  domainIds: number[],
  level: number,
  rulebookIds: number[],
  taxonomyFilters: SpellTaxonomyFilterIds,
  componentFilters: SpellComponentFilters,
  mechanicFilters: SpellMechanicFilters,
  page: number,
  pageSize: number,
) {
  if (rulebookIds.length === 0) {
    return { total: 0, spellsInOrder: [] };
  }

  const classScope = classIds.length > 0 ? classIds : [-1];
  const domainScope = domainIds.length > 0 ? domainIds : [-1];

  const countRows = await contentPrisma.$queryRaw<Array<{ cnt: number }>>(
    Prisma.sql`
      SELECT COUNT(*) AS cnt
      FROM (
        SELECT DISTINCT le."spellId"
        FROM "SpellListEntry" le
        WHERE le."rulebookId" IN (${Prisma.join(rulebookIds)})
          AND le."level" = ${level}
          AND (
            (le."listType" = 'class' AND le."ownerLegacyId" IN (${Prisma.join(classScope)}))
            OR
            (le."listType" = 'domain' AND le."ownerLegacyId" IN (${Prisma.join(domainScope)}))
          )
      ) u
      JOIN "SpellContent" s ON s."id" = u."spellId"
      WHERE 1 = 1
        ${normalizedTaxonomyWhere(taxonomyFilters)}
        ${normalizedComponentWhere(componentFilters)}
        ${normalizedMechanicWhere(mechanicFilters)}
    `,
  );
  const total = Number(countRows[0]?.cnt ?? 0);
  const offset = (page - 1) * pageSize;

  const idRows = await contentPrisma.$queryRaw<Array<{ id: number }>>(
    Prisma.sql`
      SELECT s."legacySpellId" AS id
      FROM (
        SELECT DISTINCT le."spellId"
        FROM "SpellListEntry" le
        WHERE le."rulebookId" IN (${Prisma.join(rulebookIds)})
          AND le."level" = ${level}
          AND (
            (le."listType" = 'class' AND le."ownerLegacyId" IN (${Prisma.join(classScope)}))
            OR
            (le."listType" = 'domain' AND le."ownerLegacyId" IN (${Prisma.join(domainScope)}))
          )
      ) u
      JOIN "SpellContent" s ON s."id" = u."spellId"
      WHERE 1 = 1
        ${normalizedTaxonomyWhere(taxonomyFilters)}
        ${normalizedComponentWhere(componentFilters)}
        ${normalizedMechanicWhere(mechanicFilters)}
      ORDER BY s."canonicalName" ASC, s."legacySpellId" ASC
      LIMIT ${pageSize} OFFSET ${offset}
    `,
  );

  const ids = idRows.map((row) => Number(row.id));
  return { total, spellsInOrder: await hydrateNormalizedSpells(ids) };
}

export async function queryNormalizedByClassAndDomainAllLevels(
  classIds: number[],
  domainIds: number[],
  rulebookIds: number[],
  taxonomyFilters: SpellTaxonomyFilterIds,
  componentFilters: SpellComponentFilters,
  mechanicFilters: SpellMechanicFilters,
  page: number,
  pageSize: number,
) {
  if (rulebookIds.length === 0) {
    return { total: 0, spellsInOrder: [], levelsInOrder: [] };
  }

  const classScope = classIds.length > 0 ? classIds : [-1];
  const domainScope = domainIds.length > 0 ? domainIds : [-1];

  const countRows = await contentPrisma.$queryRaw<Array<{ cnt: number }>>(
    Prisma.sql`
      SELECT COUNT(*) AS cnt
      FROM (
        SELECT le."spellId", le."level"
        FROM "SpellListEntry" le
        WHERE le."rulebookId" IN (${Prisma.join(rulebookIds)})
          AND (
            (le."listType" = 'class' AND le."ownerLegacyId" IN (${Prisma.join(classScope)}))
            OR
            (le."listType" = 'domain' AND le."ownerLegacyId" IN (${Prisma.join(domainScope)}))
          )
        GROUP BY le."spellId", le."level"
      ) u
      JOIN "SpellContent" s ON s."id" = u."spellId"
      WHERE 1 = 1
        ${normalizedTaxonomyWhere(taxonomyFilters)}
        ${normalizedComponentWhere(componentFilters)}
        ${normalizedMechanicWhere(mechanicFilters)}
    `,
  );
  const total = Number(countRows[0]?.cnt ?? 0);
  const offset = (page - 1) * pageSize;

  const rowPairs = await contentPrisma.$queryRaw<
    Array<{ id: number; level: number }>
  >(
    Prisma.sql`
      SELECT s."legacySpellId" AS id, u."level" AS level
      FROM (
        SELECT le."spellId", le."level"
        FROM "SpellListEntry" le
        WHERE le."rulebookId" IN (${Prisma.join(rulebookIds)})
          AND (
            (le."listType" = 'class' AND le."ownerLegacyId" IN (${Prisma.join(classScope)}))
            OR
            (le."listType" = 'domain' AND le."ownerLegacyId" IN (${Prisma.join(domainScope)}))
          )
        GROUP BY le."spellId", le."level"
      ) u
      JOIN "SpellContent" s ON s."id" = u."spellId"
      WHERE 1 = 1
        ${normalizedTaxonomyWhere(taxonomyFilters)}
        ${normalizedComponentWhere(componentFilters)}
        ${normalizedMechanicWhere(mechanicFilters)}
      ORDER BY u."level" ASC, s."canonicalName" ASC, s."legacySpellId" ASC
      LIMIT ${pageSize} OFFSET ${offset}
    `,
  );

  const ids = rowPairs.map((row) => Number(row.id));
  const levelsInOrder = rowPairs.map((row) => Number(row.level));
  return {
    total,
    spellsInOrder: await hydrateNormalizedSpells(ids),
    levelsInOrder,
  };
}

type MechanicTranslation = {
  spellId: string;
  mechanicType: string;
  rawText: string;
  zh: string;
};

// This optional projection is installed separately from normalized builds.
async function detailTranslations(spellIds: string[]): Promise<MechanicTranslation[]> {
  if (!spellIds.length) return [];
  const tables = await contentPrisma.$queryRaw<{ name: string }[]>`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name = 'SpellMechanicTranslation'
  `;
  if (!tables.length) return [];
  return contentPrisma.$queryRaw<MechanicTranslation[]>`
    SELECT spellId, mechanicType, rawText, zh FROM SpellMechanicTranslation
    WHERE spellId IN (${Prisma.join(spellIds)})
  `;
}

async function hydrateNormalizedSpells(
  ids: number[],
  options: { includeMechanicDetails?: boolean } = {},
) {
  if (ids.length === 0) return [];

  const spells = await contentPrisma.spellContent.findMany({
    where: { legacySpellId: { in: ids } },
  });
  const spellIds = spells.map((spell) => spell.id);
  const rulebookIds = Array.from(
    new Set(spells.map((spell) => spell.sourceRulebookId)),
  );

  const [rulebooks, facets, listEntries, components, mechanicFacets, translations] =
    await Promise.all([
      contentPrisma.rulebookContent.findMany({
        where: { legacyRulebookId: { in: rulebookIds } },
      }),
      contentPrisma.spellTaxonomyFacet.findMany({
        where: { spellId: { in: spellIds } },
        orderBy: [
          { spellId: "asc" },
          { facetType: "asc" },
          { sortOrder: "asc" },
        ],
      }),
      contentPrisma.spellListEntry.findMany({
        where: { spellId: { in: spellIds } },
        orderBy: [{ spellId: "asc" }, { listType: "asc" }, { level: "asc" }],
      }),
      contentPrisma.spellComponent.findMany({
        where: { spellId: { in: spellIds } },
      }),
      options.includeMechanicDetails
        ? contentPrisma.spellMechanicFacet.findMany({
            where: {
              spellId: { in: spellIds },
            },
            orderBy: [{ spellId: "asc" }, { mechanicType: "asc" }],
          })
        : Promise.resolve([]),
      options.includeMechanicDetails
        ? detailTranslations(spellIds)
        : Promise.resolve([]),
    ]);

  const rulebookById = new Map(
    rulebooks.map((rulebook) => [rulebook.legacyRulebookId, rulebook]),
  );
  const facetsBySpell = groupBy(facets, (facet) => facet.spellId);
  const listEntriesBySpell = groupBy(listEntries, (entry) => entry.spellId);
  const componentsBySpell = groupBy(
    components,
    (component) => component.spellId,
  );
  const mechanicFacetsBySpell = groupBy(
    mechanicFacets,
    (facet) => facet.spellId,
  );
  const spellByLegacyId = new Map(
    spells.map((spell) => [
      spell.legacySpellId,
      toLegacyShapedSpell(
        spell,
        rulebookById.get(spell.sourceRulebookId),
        facetsBySpell.get(spell.id) ?? [],
        listEntriesBySpell.get(spell.id) ?? [],
        componentsBySpell.get(spell.id) ?? [],
        mechanicFacetsBySpell.get(spell.id) ?? [],
        translations.filter((row) => row.spellId === spell.id),
      ),
    ]),
  );

  return ids
    .map((id) => spellByLegacyId.get(id))
    .filter((spell): spell is LegacyShapedSpell => Boolean(spell));
}

function toLegacyShapedSpell(
  spell: any,
  rulebook: any,
  facets: any[],
  listEntries: any[],
  components: any[],
  mechanicFacets: MechanicFacetRow[],
  translations: MechanicTranslation[],
): LegacyShapedSpell {
  if (!rulebook) {
    throw new Error(`Missing RulebookContent for spell ${spell.legacySpellId}`);
  }

  const school = facets.find((facet) => facet.facetType === "school") ?? null;
  const subschool =
    facets.find((facet) => facet.facetType === "subschool") ?? null;
  const descriptors = facets.filter(
    (facet) => facet.facetType === "descriptor",
  );
  const rawMechanics = {
    casting_time: spell.castingTimeRaw,
    range: spell.rangeRaw,
    target: spell.targetRaw,
    effect: spell.effectRaw,
    area: spell.areaRaw,
    duration: spell.durationRaw,
    saving_throw: spell.savingThrowRaw,
    spell_resistance: spell.resistanceRaw,
  };
  const mechanicDetailMetadata = buildMechanicDetailMetadata(
    mechanicFacets,
    rawMechanics,
    translations,
  );

  const componentPresent = (type: string) =>
    Boolean(
      components.find((component) => component.componentType === type)?.present,
    );

  return {
    id: spell.legacySpellId,
    slug: spell.slug,
    name: spell.canonicalName,
    page: spell.sourcePage,
    rulebook: {
      id: rulebook.legacyRulebookId,
      abbr: rulebook.abbr,
      name: rulebook.name,
      slug: rulebook.slug,
      ...(rulebook.displayAbbr ? { displayAbbr: rulebook.displayAbbr } : {}),
      ...(rulebook.displayName ? { displayName: rulebook.displayName } : {}),
    },
    spellSchool: school
      ? {
          id: school.legacyFacetId ?? 0,
          name: school.name,
          slug: school.slug ?? school.facetKey,
        }
      : null,
    spellSubschool: subschool
      ? {
          id: subschool.legacyFacetId ?? 0,
          name: subschool.name,
          slug: subschool.slug ?? subschool.facetKey,
        }
      : null,
    spellDescriptors: descriptors.map((descriptor) => ({
      spellDescriptor: {
        id: descriptor.legacyFacetId,
        name: descriptor.name,
        slug: descriptor.slug ?? descriptor.facetKey,
        rawText: descriptor.rawText,
      },
    })),
    verbal_component: componentPresent("verbal"),
    somatic_component: componentPresent("somatic"),
    material_component: componentPresent("material"),
    arcane_focus_component: componentPresent("arcane_focus"),
    divine_focus_component: componentPresent("divine_focus"),
    xp_component: componentPresent("xp"),
    meta_breath_component: componentPresent("metabreath"),
    true_name_component: componentPresent("truename"),
    corrupt_component: componentPresent("corrupt"),
    extra_components: spell.componentsRaw,
    ...rawMechanics,
    corrupt_level: spell.corruptLevel ?? null,
    spellClassIndexes: listEntries
      .filter((entry) => entry.listType === "class")
      .map((entry) => ({
        rulebookId: entry.rulebookId,
        classId: entry.ownerLegacyId,
        level: entry.level,
        extra: entry.rawExtra ?? "",
        characterClass: {
          id: entry.ownerLegacyId,
          slug: entry.ownerSlug,
          name: entry.ownerName,
          prestige: Boolean(entry.ownerPrestige),
        },
      })),
    spellDomainIndexes: listEntries
      .filter((entry) => entry.listType === "domain")
      .map((entry) => ({
        rulebookId: entry.rulebookId,
        domainId: entry.ownerLegacyId,
        level: entry.level,
        extra: entry.rawExtra ?? "",
        domain: {
          id: entry.ownerLegacyId,
          slug: entry.ownerSlug,
          name: entry.ownerName,
        },
      })),
    added: toDate(spell.addedAt),
    description: spell.descriptionText,
    description_html: spell.descriptionHtml ?? spell.descriptionText,
    verified: Boolean(spell.verified),
    verified_author_id: spell.verifiedAuthorId ?? null,
    verified_time: spell.verifiedTime ? toDate(spell.verifiedTime) : null,
    ...(mechanicDetailMetadata ? { mechanicDetailMetadata } : {}),
  } as LegacyShapedSpell;
}

// Old clients reconstruct durations from category, amount and flags. Only
// the original complete grammar can be reconstructed without losing clauses.
const SIMPLE_DURATION =
  /^(?:Instantaneous|Permanent|Concentration|\d+ (?:round|minute|hour|day)s?(?:\/level)?)(?: \(D\))?$/;

function buildMechanicDetailMetadata(
  facets: MechanicFacetRow[],
  raw: Record<string, string | null>,
  translations: MechanicTranslation[],
): SpellMechanicDetailMetadata | undefined {
  const metadata: SpellMechanicDetailMetadata = {};

  for (const facet of facets) {
    const flags = parseFlagsJson(facet.flagsJson);
    const detail = mechanicDetailFacet(facet, flags);
    const translation = translations.find((row) => row.mechanicType === facet.mechanicType);
    if (
      translation &&
      (facet.displayCoverage === "partial" || facet.displayCoverage === "review") &&
      facet.normalizedText === null &&
      facet.sourceField === facet.mechanicType &&
      facet.rawText === translation.rawText &&
      raw[facet.mechanicType] === translation.rawText &&
      /[A-Za-z]/.test(translation.rawText) &&
      typeof translation.zh === "string" &&
      translation.zh.trim()
    ) {
      detail.translationZh = { rawText: translation.rawText, text: translation.zh };
    }

    if (facet.mechanicType === "casting_time") {
      metadata.castingTime = detail;
    } else if (facet.mechanicType === "range") {
      // Older clients render every complete "personal" range as self only.
      // Distinguish these in detail without changing the stored filter bucket.
      if (detail.displayCoverage === "complete" && detail.category === "personal") {
        if (detail.normalizedText === "Personal or touch") {
          detail.category = "personal_or_touch";
        } else if (detail.normalizedText === "Personal and touch") {
          detail.category = "personal_and_touch";
        }
      }
      metadata.range = detail;
    } else if (facet.mechanicType === "target") {
      metadata.target = detail;
    } else if (facet.mechanicType === "effect") {
      metadata.effect = detail;
    } else if (facet.mechanicType === "area") {
      metadata.area = detail;
    } else if (facet.mechanicType === "duration") {
      if (
        detail.displayCoverage === "complete" &&
        detail.normalizedText &&
        ["instantaneous", "permanent", "concentration", "timed"].includes(detail.category) &&
        !SIMPLE_DURATION.test(detail.normalizedText)
      ) {
        detail.category = "duration_phrase";
      }
      metadata.duration = {
        ...detail,
        ...(facet.reviewStatus === "accepted"
          ? pickTrueFlags(flags, ["dismissible", "discharge"])
          : {}),
      };
    } else if (facet.mechanicType === "saving_throw") {
      // Old clients reduce complete saves and resistances to the filter
      // category and a few flags. A phrase ID forces whole-value fallback.
      metadata.savingThrow = {
        ...detail,
        category: phraseCategory(detail, SPELL_SAVING_THROW_PHRASES),
        ...(facet.reviewStatus === "accepted"
          ? pickTrueFlags(flags, ["partial", "negates", "harmless", "object"])
          : {}),
      };
    } else if (facet.mechanicType === "spell_resistance") {
      metadata.spellResistance = {
        ...detail,
        category: phraseCategory(detail, SPELL_RESISTANCE_PHRASES),
        ...(facet.reviewStatus === "accepted"
          ? pickTrueFlags(flags, ["harmless", "object"])
          : {}),
      };
    }
  }

  return hasKeys(metadata) ? metadata : undefined;
}

function phraseCategory(
  detail: SpellMechanicDetailFacet,
  phrases: ReadonlyMap<string, string>,
) {
  if (detail.displayCoverage !== "complete" || !detail.normalizedText) {
    return detail.category;
  }
  const phrase = phrases.get(detail.normalizedText);
  return phrase?.replaceAll("-", "_") ?? detail.category;
}

function mechanicDetailFacet(
  facet: MechanicFacetRow,
  flags: Record<string, boolean | string>,
): SpellMechanicDetailFacet {
  return {
    category: facet.category,
    amount: facet.amount,
    unit: facet.unit,
    flags,
    normalizedText: facet.normalizedText,
    displayCoverage: facet.displayCoverage as SpellMechanicDisplayCoverage,
  };
}

function parseFlagsJson(
  value: string | null,
): Record<string, boolean | string> {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).filter(
          (entry): entry is [string, boolean | string] =>
            typeof entry[1] === "boolean" || typeof entry[1] === "string",
        ),
      );
    }
  } catch {
    return {};
  }
  return {};
}

function pickTrueFlags<const T extends string>(
  flags: Record<string, boolean | string>,
  keys: readonly T[],
): Partial<Record<T, boolean>> {
  const picked: Partial<Record<T, boolean>> = {};
  for (const key of keys) {
    if (flags[key] === true) picked[key] = true;
  }
  return picked;
}

function hasKeys(value: object) {
  return Object.keys(value).length > 0;
}

function toDate(value: Date | string) {
  return value instanceof Date ? value : new Date(value);
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string) {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const existing = grouped.get(key);
    if (existing) existing.push(row);
    else grouped.set(key, [row]);
  }
  return grouped;
}
