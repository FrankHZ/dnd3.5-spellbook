import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import Database from "better-sqlite3";

import {
  chooseExact,
  exactNameMatchKeys,
  normalizeName,
} from "../short-desc/en-summary-matching";
import {
  parsePatchJsonlText,
  spellUpdateEntries,
  type UpdateSpellOperation,
  isSpellUpdateNoop,
  validateInsertSpellShape,
  validateLevelShape,
  validateUpdateSpellShape,
} from "../rules/spells-schema";
import { verifySpellOperation } from "../rules/manifest";
import {
  applySpellPatchAtomically,
  applySpellUpdates,
  validatePatch,
} from "../rules/spells";
import {
  parseRulebookPatchJsonlText,
  validateInsertRulebookShape,
  type InsertRulebookOperation,
} from "../rules/rulebooks-schema";
import {
  buildReviewArtifacts,
  extractSourcePackageEntriesFromText,
  makeRulebookResolver,
  manualReviewBlocker,
  parseSourceAppearance,
  parsedSpellNameIssueCodes,
  sourceAppearances,
  sourceLabelKey,
  spellNameVariants,
  summarizeInventory,
} from "../rules/spells-full";
import { classifySourceLabel } from "../rules/spells-full-source-rulebooks";
import { readSummaryJsonlText } from "../short-desc/summary-row-schema";
import { mapBookLabelToAbbr, normalizeBookLabel } from "../zh-parser/mapping";
import {
  auditNormalizedContent,
  normalizeRulesContent,
  type LegacyRulesContentInput,
} from "../rules-content/normalize";
import {
  MECHANIC_TYPES,
  normalizeMechanicValue,
  validateMechanicDisplayValue,
} from "../rules-content/mechanics";
import {
  auditRulebookLabels,
  readRulebookPublicationJsonlText,
} from "../rulebooks/labels-audit";
import {
  deriveRulebookPublicationMetadata,
  readRulebookPublicationMetadataJsonlText,
} from "../rulebooks/publication-metadata";
import {
  buildContentSearchDocuments,
  replaceContentSearchIndex,
} from "../db/content-search-documents";

type TestCase = {
  name: string;
  run: () => void;
};

type FixtureManifest = {
  schemaVersion: number;
  dataRoots: string[];
  mappings: Array<{
    dataPath: string;
    portableFixturePaths: string[];
    note?: string;
  }>;
};

const tests: TestCase[] = [
  {
    name: "content search documents rebuild a portable FTS index",
    run: () => {
      const documents = buildContentSearchDocuments({
        spells: [
          {
            spellId: 100,
            canonicalName: "Fireball",
            slug: "fireball",
            descriptionText: "A burst of flame damages creatures in the area.",
            castingTimeRaw: "1 standard action",
            rangeRaw: "Long",
            targetRaw: null,
            effectRaw: null,
            areaRaw: "20-ft.-radius spread",
            durationRaw: "Instantaneous",
            savingThrowRaw: "Reflex half",
            resistanceRaw: "Yes",
          },
        ],
        texts: [
          { spellId: 100, lang: "zh", variant: "effective", name: "审核名称", descriptionText: "审核正文" },
          {
            spellId: 100,
            lang: "zh",
            variant: "chm",
            name: "火球术",
            descriptionText: "爆炸火焰对区域内生物造成伤害。",
          },
        ],
        summaries: [
          { spellId: 100, lang: "zh", variant: "chm", summaryText: "maintained Chinese summary" },
          { spellId: 100, lang: "zh", variant: "effective", summaryText: "unselected effective summary" },
          { spellId: 100, lang: "zh", variant: "other", summaryText: "other variant summary" },
          {
            spellId: 100,
            lang: "en",
            variant: "imarvin",
            summaryText: "Deals fire damage in a wide area.",
          },
        ],
        mechanics: [
          {
            spellId: 100,
            rawText: "Long (400 ft. + 40 ft./level)",
            category: "long",
            normalizedText: "Long (400 ft. + 40 ft./level)",
          },
        ],
      });

      assert.deepEqual(
        documents.map((document) => `${document.lang}:${document.variant}`),
        ["en:default", "en:imarvin", "zh:chm", "zh:effective", "zh:other"],
      );
      for (const document of documents.filter(document => document.variant !== "effective"))
        assert(!document.aliases.includes("审核名称"), "effective names must not leak into old aliases");
      assert.equal(documents.find(document => document.variant === "effective")!.body, "审核正文");
      assert.equal(documents.find(document => document.variant === "effective")!.summary, "maintained Chinese summary");
      assert.equal(documents.find(document => document.variant === "chm")!.summary, "maintained Chinese summary");
      assert.equal(documents.find(document => document.variant === "other")!.summary, "other variant summary");
      assert(documents.every(document => !document.summary.includes("unselected effective summary")));
      assert(documents.every(document => !document.aliases.includes("火球术")), "superseded localized names stay in their own document");

      const db = new Database(":memory:");
      try {
        db.exec(`
          CREATE VIRTUAL TABLE "SpellSearchDocument" USING fts5(
            "spellId" UNINDEXED,
            "lang" UNINDEXED,
            "variant" UNINDEXED,
            "name",
            "aliases",
            "summary",
            "mechanics",
            "body",
            tokenize = 'trigram'
          );
          CREATE TABLE "SpellSearchIndexState" (
            "id" INTEGER PRIMARY KEY,
            "schemaVersion" INTEGER NOT NULL,
            "rebuiltAt" DATETIME NOT NULL,
            "documentCount" INTEGER NOT NULL
          );
        `);
        replaceContentSearchIndex(db, documents);

        const chineseMatches = db
          .prepare(`
            SELECT "spellId", "lang"
            FROM "SpellSearchDocument"
            WHERE "SpellSearchDocument" MATCH ?
          `)
          .all('"火球术"') as Array<{ spellId: number; lang: string }>;
        assert.equal(chineseMatches.length, 1);
        assert.deepEqual(
          Array.from(new Set(chineseMatches.map((row) => row.spellId))),
          [100],
        );

        const state = db
          .prepare(
            'SELECT "schemaVersion", "documentCount" FROM "SpellSearchIndexState"',
          )
          .get();
        assert.deepEqual(state, {
          schemaVersion: 2,
          documentCount: documents.length,
        });
      } finally {
        db.close();
      }
    },
  },
  {
    name: "script manifest classifies every npm script",
    run: () => {
      const dataToolsRoot = path.resolve(__dirname, "..", "..");
      const packageJson = JSON.parse(
        fs.readFileSync(path.join(dataToolsRoot, "package.json"), "utf-8"),
      ) as { scripts: Record<string, string> };
      const manifest = JSON.parse(
        fs.readFileSync(
          path.join(dataToolsRoot, "scripts.manifest.json"),
          "utf-8",
        ),
      ) as {
        commands: Record<
          string,
          {
            module: string;
            lifecycle: string;
            requiresLocalData: boolean;
            requiresSqlite: boolean;
            writeCapable: boolean;
          }
        >;
      };
      const scriptNames = Object.keys(packageJson.scripts).sort();
      const manifestNames = Object.keys(manifest.commands).sort();
      assert.deepEqual(manifestNames, scriptNames);

      const modules = new Set([
        "harness",
        "phb",
        "rules",
        "rules-content",
        "rulebooks",
        "short-desc",
        "zh-parser",
      ]);
      const lifecycles = new Set([
        "portable",
        "local-acceptance",
        "maintained-local",
        "dormant-local",
      ]);
      for (const [name, command] of Object.entries(manifest.commands)) {
        assert.ok(modules.has(command.module), `${name}: invalid module`);
        assert.ok(
          lifecycles.has(command.lifecycle),
          `${name}: invalid lifecycle`,
        );
        assert.equal(
          typeof command.requiresLocalData,
          "boolean",
          `${name}: requiresLocalData must be boolean`,
        );
        assert.equal(
          typeof command.requiresSqlite,
          "boolean",
          `${name}: requiresSqlite must be boolean`,
        );
        assert.equal(
          typeof command.writeCapable,
          "boolean",
          `${name}: writeCapable must be boolean`,
        );
      }
    },
  },
  {
    name: "server DB fixture manifest mirrors maintained data inputs",
    run: () => {
      const repoRoot = path.resolve(__dirname, "..", "..", "..");
      const manifestPath = path.join(
        repoRoot,
        "server",
        "db",
        "fixtures.manifest.json",
      );
      const manifest = JSON.parse(
        fs.readFileSync(manifestPath, "utf-8"),
      ) as FixtureManifest;

      assert.equal(manifest.schemaVersion, 1);
      assert.ok(manifest.dataRoots.length > 0);
      assert.ok(manifest.mappings.length > 0);

      const mappedDataPaths = new Set<string>();
      for (const mapping of manifest.mappings) {
        assert.ok(mapping.dataPath.startsWith("data/"), mapping.dataPath);
        assert.equal(
          mappedDataPaths.has(mapping.dataPath),
          false,
          `duplicate fixture data mapping: ${mapping.dataPath}`,
        );
        mappedDataPaths.add(mapping.dataPath);
        assert.ok(
          manifest.dataRoots.some((root) => isSameOrChild(root, mapping.dataPath)),
          `${mapping.dataPath} is outside fixture manifest dataRoots`,
        );
        assert.ok(
          mapping.portableFixturePaths.length > 0,
          `${mapping.dataPath} has no portable fixture paths`,
        );
        for (const portablePath of mapping.portableFixturePaths) {
          assert.ok(
            portablePath.startsWith("server/db/"),
            `${portablePath} must stay under server/db`,
          );
          assert.ok(
            fs.existsSync(path.join(repoRoot, portablePath)),
            `missing portable fixture for ${mapping.dataPath}: ${portablePath}`,
          );
        }
      }

    },
  },
  {
    name: "source-label mapping normalizes built-in Chinese labels",
    run: () => {
      assert.equal(normalizeBookLabel(" 《 九剑 》 "), "九剑");
      assert.deepEqual(mapBookLabelToAbbr("《 九剑 》"), {
        abbr: "ToB",
        norm: "九剑",
      });
      assert.deepEqual(mapBookLabelToAbbr(" 模型手册 "), {
        abbr: "MH",
        norm: "模型手册",
      });
      assert.deepEqual(mapBookLabelToAbbr("未知规则书"), {
        abbr: null,
        norm: "未知规则书",
      });
    },
  },
  {
    name: "English name matching normalizes punctuation and known aliases",
    run: () => {
      assert.equal(normalizeName(" Protégé’s Spell (M) "), "protege's spell");
      assert.ok(exactNameMatchKeys("Undeniable Gravity, Legion's").includes(
        "mass undeniable gravity",
      ));
      assert.deepEqual(
        chooseExact(
          [{ name: "Mass Undeniable Gravity" }, { name: "Fireball" }],
          "Undeniable Gravity, Legion's",
        ),
        [{ name: "Mass Undeniable Gravity" }],
      );
      assert.deepEqual(
        chooseExact([{ name: "Rebuke, Final" }, { name: "Fireball" }], "Final Rebuke"),
        [{ name: "Rebuke, Final" }],
      );
      assert.deepEqual(
        chooseExact([{ name: "Haste, Swift" }, { name: "Fireball" }], "Swift Haste"),
        [{ name: "Haste, Swift" }],
      );
    },
  },
  {
    name: "spells-full source helpers parse appearances and rulebook aliases",
    run: () => {
      assert.deepEqual(parseSourceAppearance("Complete Mage 128"), {
        raw: "Complete Mage 128",
        label: "Complete Mage",
        page: 128,
      });
      assert.deepEqual(parseSourceAppearance("Player’s Handbook 3.0 173"), {
        raw: "Player’s Handbook 3.0 173",
        label: "Player’s Handbook 3.0",
        page: 173,
      });
      assert.deepEqual(parseSourceAppearance("Dragon Magazine 304"), {
        raw: "Dragon Magazine 304",
        label: "Dragon Magazine 304",
        page: null,
      });
      assert.deepEqual(
        sourceAppearances(
          "Forgotten Realms: Magic of Faerûn 108; Spell Compendium",
        ).map((source) => ({
          label: source.label,
          page: source.page,
        })),
        [
          { label: "Forgotten Realms: Magic of Faerûn", page: 108 },
          { label: "Spell Compendium", page: null },
        ],
      );
      assert.equal(sourceLabelKey("Player’s Handbook 3.5"), "player s handbook 3 5");
      assert.deepEqual(spellNameVariants("Acid Breath / Mestil’s Acid Breath"), [
        "Acid Breath",
        "Mestil’s Acid Breath",
      ]);
      assert.deepEqual(spellNameVariants("False Vision 1"), [
        "False Vision 1",
        "False Vision",
      ]);
      assert.deepEqual(spellNameVariants("War Cry/Warcry"), [
        "War Cry/Warcry",
        "War Cry",
        "Warcry",
      ]);
      assert.deepEqual(spellNameVariants("Perniarch, Planar"), [
        "Perniarch, Planar",
        "Perinarch, Planar",
      ]);
      assert.deepEqual(spellNameVariants("Junglerazor"), [
        "Junglerazor",
        "Junglerazer",
      ]);
      assert.deepEqual(spellNameVariants("Rejuvenate Corpse"), [
        "Rejuvenate Corpse",
        "Rejuvenative Corpse",
      ]);
      assert.deepEqual(spellNameVariants("Invisibility, Superior"), [
        "Invisibility, Superior",
        "Superior Invisibility",
      ]);
      assert.deepEqual(
        extractSourcePackageEntriesFromText(
          [
            "A Moment Ago [Kalamar: Player's Guide 3.0 162]",
            'Acid Orb (See "Orb of Acid")',
            'Circle of Doom [Player\'s Handbook 3.0 184] (see "mass inflict light wounds")',
            "Components: V, S",
          ].join("\n"),
        ),
        [
          {
            name: "A Moment Ago",
            source: "Kalamar: Player's Guide 3.0 162",
            rawLine: "A Moment Ago [Kalamar: Player's Guide 3.0 162]",
            kind: "sourced",
          },
          {
            name: "Acid Orb",
            source: null,
            rawLine: 'Acid Orb (See "Orb of Acid")',
            kind: "redirect",
          },
          {
            name: "Circle of Doom",
            source: "Player's Handbook 3.0 184",
            rawLine:
              'Circle of Doom [Player\'s Handbook 3.0 184] (see "mass inflict light wounds")',
            kind: "sourced",
          },
        ],
      );
      assert.deepEqual(
        parsedSpellNameIssueCodes({
          name: "Material Component: An amount of coin or other valuables equal to 1 gp or more.",
          source: "",
          school: "",
        }),
        ["missing-source", "sentence-ending", "colon"],
      );

      const resolveRulebook = makeRulebookResolver([
        { id: 1, abbr: "Sc_", name: "Spell Compendium" },
        { id: 2, abbr: "Mag", name: "Magic of Faerun" },
        { id: 3, abbr: "PH", name: "Player's Handbook v.3.5" },
        { id: 4, abbr: "DMG", name: "Dungeon Master's Guide v.3.5" },
        { id: 5, abbr: "Drg309", name: "Dragon Magazine #309" },
        { id: 6, abbr: "CoS", name: "City of Stormreach" },
      ]);
      assert.equal(
        resolveRulebook(parseSourceAppearance("Spell Compendium")).targetRulebook
          ?.abbr,
        "Sc_",
      );
      assert.equal(
        resolveRulebook(
          parseSourceAppearance("Forgotten Realms: Magic of Faerûn 108"),
        ).targetRulebook?.abbr,
        "Mag",
      );
      assert.equal(
        resolveRulebook(parseSourceAppearance("Player’s Handbook 3.5"))
          .targetRulebook?.abbr,
        "PH",
      );
      assert.equal(
        resolveRulebook(parseSourceAppearance("Dungeon Master’s Guide 3.5"))
          .targetRulebook?.abbr,
        "DMG",
      );
      assert.equal(
        resolveRulebook(parseSourceAppearance("Dragon Magazine 309"))
          .targetRulebook?.abbr,
        "Drg309",
      );
      assert.equal(
        resolveRulebook(parseSourceAppearance("Eberron: City of Stormreach"))
          .targetRulebook?.abbr,
        "CoS",
      );

      assert.deepEqual(
        summarizeInventory([
          {
            category: "ready",
            name: "Ready Spell",
            source: "Spell Compendium",
            sourceLabel: "Spell Compendium",
            page: null,
            targetRulebook: "Sc_",
            notes: [],
          },
          {
            category: "deferred",
            name: "Deferred Spell",
            source: "Unknown Source",
            sourceLabel: "Unknown Source",
            page: null,
            notes: ["unmapped source label"],
          },
        ]).counts,
        {
          ready: 1,
          duplicate: 0,
          mismatch: 0,
          "manual-review": 0,
          deferred: 1,
        },
      );

      const reviewArtifacts = buildReviewArtifacts([
        {
          category: "duplicate",
          name: "Existing Spell",
          source: "Spell Compendium",
          sourceLabel: "Spell Compendium",
          page: null,
          targetRulebook: "Sc_",
          notes: [],
        },
        {
          category: "manual-review",
          name: "Wake of Trailing",
          source: "Stormwrack",
          sourceLabel: "Stormwrack",
          page: 124,
          targetRulebook: "Sto",
          notes: ["possible duplicate of existing Sto row Wake Trailing"],
        },
        {
          category: "mismatch",
          name: "Obsolete Spell",
          source: "Player’s Handbook 3.0",
          sourceLabel: "Player’s Handbook 3.0",
          page: null,
          targetRulebook: "PHB",
          targetRulebookEdition: "Core (3.0)",
          notes: ["obsolete 3.0 source row"],
        },
        {
          category: "manual-review",
          name: "Ambiguous Spell",
          source: "Player’s Handbook",
          sourceLabel: "Player’s Handbook",
          page: null,
          notes: ["ambiguous source label"],
        },
        {
          category: "manual-review",
          name: "Lesser (Spell Name)",
          source: "Spell Compendium",
          sourceLabel: "Spell Compendium",
          page: null,
          notes: ["parser artifact"],
        },
        {
          category: "manual-review",
          name: "Leonal’s Road",
          source: "Book of Exalted Deeds",
          sourceLabel: "Book of Exalted Deeds",
          page: null,
          notes: ["header-only parse artifact"],
        },
      ]);
      assert.deepEqual(
        reviewArtifacts.rejected.map((row) => row.reviewReason),
        [
          "already-in-rules-db",
          "confirmed-typo-or-duplicate",
          "out-of-scope-edition",
          "parser-artifact",
          "parser-artifact",
        ],
      );
      assert.deepEqual(
        reviewArtifacts.ambiguous.map((row) => row.reviewReason),
        ["source-or-edition-ambiguity"],
      );
    },
  },
  {
    name: "spells-full deferred source classifier separates rulebook families",
    run: () => {
      assert.equal(
        classifySourceLabel("Dragon Magazine 304").sourceCategory,
        "wotc-3e35-periodical",
      );
      assert.equal(
        classifySourceLabel("Dragon Magazine 304").importDisposition,
        "defer-out-of-scope",
      );
      assert.equal(
        classifySourceLabel("Dragon Magazine 309").importDisposition,
        "candidate-import-rulebook",
      );
      assert.equal(
        classifySourceLabel("Dragon Magazine 344 82, Eberron: Sharn")
          .importDisposition,
        "manual-review-source",
      );
      assert.equal(
        classifySourceLabel("Rokugan: Magic of Rokugan").importDisposition,
        "defer-out-of-scope",
      );
      assert.equal(
        classifySourceLabel("Dragonlance: Age of Mortals").importDisposition,
        "defer-out-of-scope",
      );
      assert.equal(
        classifySourceLabel("Far Corners of the World: Fire and Ash")
          .sourceCategory,
        "wotc-web-article",
      );
      assert.equal(
        classifySourceLabel("Player’s Handbook").sourceCategory,
        "ambiguous-core-source",
      );
      assert.match(
        manualReviewBlocker({ name: "Augment Truefiend" }, "TM") ?? "",
        /Augment Truefriend/,
      );
      assert.match(
        manualReviewBlocker({ name: "Wake of Trailing" }, "Sto") ?? "",
        /Wake Trailing/,
      );
    },
  },
  {
    name: "structured rulebook patch JSONL validates shape and rejects unsafe fields",
    run: () => {
      const valid: InsertRulebookOperation = {
        op: "insertRulebook",
        id: 116,
        dndEditionId: 5,
        rulebook: {
          name: "Dragon Magazine #309",
          abbr: "Drg309",
          slug: "dragon-magazine-309",
          description: "",
          year: "2003",
          officialUrl: "",
          image: null,
          published: null,
        },
        source: {
          sourceLabel: "Dragon Magazine 309",
          provenance: "portable fixture",
        },
      };
      const errors: string[] = [];
      const operations = parseRulebookPatchJsonlText(
        `${JSON.stringify(valid)}\n`,
        errors,
      );
      assert.deepEqual(errors, []);
      assert.equal(operations.length, 1);
      const shape = validateInsertRulebookShape(
        operations[0]?.value ?? valid,
        1,
        errors,
      );
      assert.deepEqual(errors, []);
      assert.equal(shape.abbr, "Drg309");

      const invalidErrors: string[] = [];
      const invalid: InsertRulebookOperation = {
        ...valid,
        id: -1,
        rulebook: {
          ...valid.rulebook,
          abbr: "TooLong8",
          slug: "Dragon Magazine 309",
          year: "03",
        },
      };
      const invalidOps = parseRulebookPatchJsonlText(
        `${JSON.stringify(invalid)}\n{"op":"unknown"}\n`,
        invalidErrors,
      );
      assert.equal(invalidOps.length, 1);
      validateInsertRulebookShape(invalidOps[0]?.value ?? invalid, 1, invalidErrors);
      assert.ok(invalidErrors.some((error) => error.includes("unsupported operation")));
      assert.ok(invalidErrors.some((error) => error.includes("id must be")));
      assert.ok(invalidErrors.some((error) => error.includes("abbr must be")));
      assert.ok(invalidErrors.some((error) => error.includes("slug is not normalized")));
      assert.ok(invalidErrors.some((error) => error.includes("four-digit year")));
    },
  },
  {
    name: "summary JSONL validation accepts reviewed rows and rejects duplicates",
    run: () => {
      const valid = {
        schemaVersion: 1,
        spellId: 10,
        rulebookId: 20,
        lang: "zh",
        variant: "chm",
        summaryText: "短描述。",
        sourceKey: "chm:10",
        sourceName: "九剑",
        sourceKind: "chm-overview",
        reviewStatus: "accepted",
      };
      const { rows, errors } = readSummaryJsonlText(`${JSON.stringify(valid)}\n`);
      assert.deepEqual(errors, []);
      assert.equal(rows[0]?.id, "spell-summary:10:zh:chm");

      const duplicate = readSummaryJsonlText(
        `${JSON.stringify(valid)}\n${JSON.stringify(valid)}\n`,
      );
      assert.equal(duplicate.rows.length, 1);
      assert.ok(
        duplicate.errors.some((error) =>
          error.includes("duplicate spell/lang/variant"),
        ),
      );

      const invalid = readSummaryJsonlText(
        JSON.stringify({ ...valid, lang: "fr", reviewStatus: "todo" }),
      );
      assert.ok(invalid.errors.some((error) => error.includes("lang must be")));
      assert.ok(
        invalid.errors.some((error) =>
          error.includes("reviewStatus must be accepted"),
        ),
      );
    },
  },
  {
    name: "target, area and effect require the entire field including limits",
    run: () => {
      for (const [field, raw, category] of [
        ["target", "Up to one creature/level", "creature"],
        ["target", "Willing living creature touched", "creature"],
        ["target", "One creature/level, no two of which are more than 30 ft. apart", "creature"],
        ["target", "One creature/level, no two of which can be more than 30 ft. apart", "creature"],
        ["target", "One weapon", "text"],
        ["area", "10-ft.-radius emanation, centered on you", "emanation"],
        ["area", "Up to two 10-ft. cubes/level (S)", "text"],
        ["effect", "Two or more summoned creatures, no two of which can be more than 30 ft. apart", "creature"],
        ["effect", "One orb of fire", "text"],
      ] as const) {
        const value = normalizeMechanicValue(field, raw.toUpperCase());
        assert.equal(value.category, category);
        assert.equal(value.displayCoverage, "complete");
        assert.equal(value.normalizedText, raw);
        assert.equal(value.issueCode, null);
        assert.deepEqual(validateMechanicDisplayValue(value), []);
        assert.equal(normalizeMechanicValue(field, raw + " except allies").normalizedText, null);
      }
      for (const [field, raw] of [
        ["area", "One creature/level"],
        ["target", "One orb of fire"],
        ["effect", "20-ft.-radius spread"],
        ["area", "Up to two 10-ft. cubes/level (D)"],
        ["area", "10-ft.-radius emanation, centered on an enemy"],
        ["target", "One creature/level, no two of which are more than 31 ft. apart"],
        ["effect", "Two or more summoned creatures"],
      ] as const) {
        assert.equal(normalizeMechanicValue(field, raw).normalizedText, null);
      }
    },
  },
  {
    name: "whole mechanic phrases preserve filter classification and reject extra conditions",
    run: () => {
      for (const field of MECHANIC_TYPES) {
        const value = normalizeMechanicValue(field, " SEE  TEXT ");
        assert.equal(value.normalizedText, "See text");
        assert.equal(value.displayCoverage, "complete");
        assert.deepEqual(validateMechanicDisplayValue(value), []);
        assert.equal(normalizeMechanicValue(field, "See text or below").normalizedText, null);
      }
      for (const [field, raw, category] of [
        ["target", "You", "text"],
        ["target", "One creature", "creature"],
        ["target", "Creature touched", "creature"],
        ["target", "One living creature", "creature"],
        ["target", "Living creature touched", "creature"],
        ["target", "Weapon touched", "text"],
        ["target", "Caster", "text"],
        ["effect", "Ray", "ray"],
        ["effect", "Magical sensor", "text"],
        ["effect", "One summoned creature", "creature"],
        ["area", "Cone", "text"],
        ["area", "Cone-shaped burst", "burst"],
        ["area", "Cone-shaped emanation", "emanation"],
        ["range", "Melee attack", "special"],
        ["range", "Personal or touch", "personal"],
        ["range", "Personal and touch", "personal"],
      ] as const) {
        const value = normalizeMechanicValue(field, raw);
        assert.equal(value.category, category);
        assert.equal(value.displayCoverage, "complete");
        assert.equal(value.normalizedText, raw);
        assert.deepEqual(validateMechanicDisplayValue(value), []);
        assert.equal(normalizeMechanicValue(field, raw + " or more").normalizedText, null);
      }
      for (const [field, raw] of [
        ["target", "Ray"],
        ["area", "One creature"],
        ["effect", "Cone"],
        ["casting_time", "1 action"],
        ["casting_time", "1 full round"],
        ["duration", "1 min./level or until discharged"],
        ["duration", "1 min./2 levels"],
        ["duration", "1.5 min."],
      ] as const) {
        assert.equal(normalizeMechanicValue(field, raw).normalizedText, null);
      }
      for (const raw of ["1 round", "1 full-round action"]) {
        assert.equal(normalizeMechanicValue("casting_time", raw).normalizedText, raw);
      }
      assert.equal(normalizeMechanicValue("target", "Creature Touched").normalizedText, "Creature touched");
      for (const suffix of ["", " (D)", "/level", " / level (D)"]) {
        assert.deepEqual(
          normalizeMechanicValue("duration", "10 min." + suffix),
          normalizeMechanicValue("duration", "10 minutes" + suffix),
        );
      }
    },
  },
  {
    name: "complete save and resistance phrases keep the stored filter buckets",
    run: () => {
      for (const [field, text, category] of [
        ["saving_throw", "None; see text", "special"],
        ["saving_throw", "None (see text)", "special"],
        ["saving_throw", "Will disbelief (if interacted with)", "will"],
        ["saving_throw", "None or Reflex half; see text", "reflex"],
        ["saving_throw", "None and Will negates (object)", "will"],
        ["saving_throw", "Fortitude partial; see text", "fortitude"],
        ["spell_resistance", "No and Yes (object)", "no"],
        ["spell_resistance", "Yes (harmless); see text", "yes"],
      ] as const) {
        const value = normalizeMechanicValue(field, text.toUpperCase());
        assert.equal(value.normalizedText, text);
        assert.equal(value.category, category);
        assert.equal(value.displayCoverage, "complete");
        assert.equal(value.issueCode, null);
        assert.deepEqual(validateMechanicDisplayValue(value), []);
        assert.equal(normalizeMechanicValue(field, text + " on entry").normalizedText, null);
      }
      for (const [field, raw] of [
        ["saving_throw", "No; see text"],
        ["saving_throw", "None or Will negates (object)"],
        ["saving_throw", "Will disbelief (if touched)"],
        ["saving_throw", "Fortitude partial; see text below"],
        ["spell_resistance", "None; see text"],
        ["spell_resistance", "No or Yes (object)"],
        ["spell_resistance", "Yes (object); see text"],
      ] as const) {
        assert.equal(normalizeMechanicValue(field, raw).normalizedText, null);
      }
    },
  },
  {
    name: "duration phrases keep the original filter bucket and require every clause",
    run: () => {
      for (const [text, category] of [
        ["Stance", "special"],
        ["End of turn", "special"],
        ["One day/level (D)", "special"],
        ["Instantaneous; see text", "instantaneous"],
        ["1 round/3 levels", "timed"],
        ["1d4+1 rounds", "timed"],
        ["1 hour/level (D) or until expended", "timed"],
        ["Permanent until triggered, then 1 round/level", "permanent"],
        ["Concentration, up to 1 round/level + 1 round", "concentration"],
      ] as const) {
        const value = normalizeMechanicValue("duration", text.toUpperCase());
        assert.equal(value.displayCoverage, "complete");
        assert.equal(value.issueCode, null);
        assert.equal(value.category, category);
        assert.equal(value.normalizedText, text);
        assert.equal(normalizeMechanicValue("duration", text + " unless interrupted").normalizedText, null);
      }
      const timed = normalizeMechanicValue("duration", "1 hour/level (D) or until discharged");
      assert.equal(timed.flags.dismissible, true);
      assert.equal(timed.flags.discharge, true);
      for (const raw of ["1 round/4 levels", "1d4+2 rounds", "Permanent until triggered, then 2 rounds"]) {
        assert.equal(normalizeMechanicValue("duration", raw).normalizedText, null);
      }
    },
  },
  {
    name: "range aliases preserve the exact increment and denominator",
    run: () => {
      for (const [raw, category] of [
        ["Close (25 ft + 5 ft / 2 levels)", "close"],
        ["Close (25ft. + 5ft./2 levels)", "close"],
        ["Medium (100 ft + 10 ft / level)", "medium"],
      ] as const) {
        assert.deepEqual(normalizeMechanicValue("range", raw), normalizeMechanicValue("range", category));
        assert.equal(normalizeMechanicValue("range", raw + " or touch").normalizedText, null);
      }
      for (const raw of [
        "Close (25 ft + 5 ft / level)",
        "Close (25ft. + 5ft./3 levels)",
        "Medium (100 ft + 15 ft / level)",
      ]) {
        const value = normalizeMechanicValue("range", raw);
        assert.equal(value.displayCoverage, "partial");
        assert.equal(value.normalizedText, null);
      }
    },
  },
  {
    name: "mechanics display coverage requires full grammar consumption",
    run: () => {
      const completeDuration = normalizeMechanicValue(
        "duration",
        "1 round/level (D)",
      );
      assert.deepEqual(
        {
          category: completeDuration.category,
          amount: completeDuration.amount,
          unit: completeDuration.unit,
          flags: completeDuration.flags,
          normalizedText: completeDuration.normalizedText,
          displayCoverage: completeDuration.displayCoverage,
        },
        {
          category: "timed",
          amount: 1,
          unit: "round",
          flags: {
            concentration: false,
            discharge: false,
            dismissible: true,
            perLevel: true,
          },
          normalizedText: "1 round/level (D)",
          displayCoverage: "complete",
        },
      );
      assert.deepEqual(validateMechanicDisplayValue(completeDuration), []);

      const partialDuration = normalizeMechanicValue(
        "duration",
        "1 round/level or until discharged by the caster",
      );
      assert.equal(partialDuration.category, "timed");
      assert.equal(partialDuration.displayCoverage, "partial");
      assert.equal(partialDuration.normalizedText, null);

      const partialTarget = normalizeMechanicValue(
        "target",
        "One creature/level, no two of which can be more than 30 ft. apart; see text",
      );
      assert.equal(partialTarget.category, "creature");
      assert.equal(partialTarget.displayCoverage, "partial");

      const reviewRange = normalizeMechanicValue("range", "See text for exceptions");
      assert.equal(reviewRange.displayCoverage, "review");
      assert.equal(reviewRange.issueCode, "range.review");
      assert.deepEqual(validateMechanicDisplayValue(reviewRange), []);

      const emptyResistance = normalizeMechanicValue(
        "spell_resistance",
        null,
      );
      assert.equal(emptyResistance.displayCoverage, "empty");
      assert.equal(emptyResistance.normalizedText, null);

      assert.deepEqual(
        validateMechanicDisplayValue({
          displayCoverage: "complete",
          normalizedText: null,
          issueCode: null,
        }),
        ["complete mechanics require normalizedText"],
      );
    },
  },
  {
    name: "qualified no-save and spaced per-level mechanics retain their semantics",
    run: () => {
      for (const raw of ["None (harmless)", "No (object)", "None (harmless, object)"]) {
        const value = normalizeMechanicValue("saving_throw", raw);
        assert.equal(value.category, "none");
        assert.equal(value.flags.allowsSave, false);
        assert.equal(value.flags.harmless, raw.includes("harmless"));
        assert.equal(value.flags.object, raw.includes("object"));
        assert.equal(value.normalizedText, raw.replace(/^No\b/, "None"));
        assert.equal(value.displayCoverage, "complete");
      }
      for (const raw of ["1 minute / level", "1 minute/ level", "1 minute /level"]) {
        const value = normalizeMechanicValue("duration", raw);
        assert.equal(value.flags.perLevel, true);
        assert.equal(value.amount, 1);
        assert.equal(value.unit, "minute");
        assert.equal(value.normalizedText, "1 minute/level");
        assert.equal(value.displayCoverage, "complete");
      }
      const qualified = normalizeMechanicValue("duration", "2 hours / level (D)");
      assert.equal(qualified.normalizedText, "2 hours/level (D)");
      assert.equal(qualified.flags.dismissible, true);
      for (const [kind, raw] of [
        ["saving_throw", "None (harmless); see text"],
        ["saving_throw", "None or Will negates"],
        ["duration", "1 minute / level or until discharged"],
      ] as const) {
        const value = normalizeMechanicValue(kind, raw);
        assert.notEqual(value.displayCoverage, "complete");
        assert.equal(value.normalizedText, null);
      }
    },
  },
  {
    name: "rules content normalizer preserves raw mechanics and emits review issues",
    run: () => {
      const input: LegacyRulesContentInput = {
        rulebooks: [
          {
            id: 1,
            dndEditionId: 1,
            name: "Player's Handbook",
            abbr: "PHB",
            slug: "players-handbook",
            displayAbbr: "PH",
            publicationCategory: "core",
            publicationFamily: "core",
            publicationSourceKind: "rulebook",
            publicationDisplayOrder: 10001,
            publicationYear: "2003",
            publicationDate: "2003-07-01",
            publicationUrl: null,
            publicationImage: null,
            publicationReviewStatus: "accepted",
          },
        ],
        spells: [
          {
            id: 10,
            added: "2020-01-01T00:00:00.000Z",
            rulebookId: 1,
            page: 231,
            name: "Fixture Spell",
            slug: "fixture-spell",
            schoolId: 2,
            schoolName: "Evocation",
            schoolSlug: "evocation",
            subSchoolId: null,
            subSchoolName: null,
            subSchoolSlug: null,
            verbalComponent: true,
            somaticComponent: true,
            materialComponent: true,
            arcaneFocusComponent: false,
            divineFocusComponent: false,
            xpComponent: false,
            metaBreathComponent: false,
            trueNameComponent: false,
            corruptComponent: false,
            extraComponents: "ruby dust worth 50 gp",
            castingTime: "1 standard action",
            range: "Close (25 ft. + 5 ft./2 levels)",
            target: "One creature",
            effect: null,
            area: null,
            duration: "1 round/level (D)",
            savingThrow: "Reflex half",
            spellResistance: "Yes",
            description: "Fixture rules text.",
            descriptionHtml: "<p>Fixture rules text.</p>",
            verified: true,
            verifiedAuthorId: null,
            verifiedTime: null,
          },
          {
            id: 11,
            added: "2020-01-01T00:00:00.000Z",
            rulebookId: 1,
            page: 232,
            name: "Combined Taxonomy Fixture",
            slug: "combined-taxonomy-fixture",
            schoolId: 10,
            schoolName: "Conjuration/Evocation",
            schoolSlug: "conjurationevocation",
            subSchoolId: 20,
            subSchoolName: "Creation or Calling",
            subSchoolSlug: "creation-or-calling",
            verbalComponent: true,
            somaticComponent: true,
            materialComponent: false,
            arcaneFocusComponent: false,
            divineFocusComponent: false,
            xpComponent: false,
            metaBreathComponent: false,
            trueNameComponent: false,
            corruptComponent: false,
            extraComponents: null,
            castingTime: "1 standard action",
            range: "Medium",
            target: "One creature",
            effect: null,
            area: null,
            duration: "Instantaneous",
            savingThrow: "None",
            spellResistance: "Yes",
            description: "Combined taxonomy fixture text.",
            descriptionHtml: "<p>Combined taxonomy fixture text.</p>",
            verified: true,
            verifiedAuthorId: null,
            verifiedTime: null,
          },
        ],
        descriptors: [
          { spellId: 10, descriptorId: 3, name: "Fire", slug: "fire" },
          {
            spellId: 11,
            descriptorId: 39,
            name: "see text for summon monster I",
            slug: "see-text-for-summon-monster-i",
          },
        ],
        listEntries: [
          {
            id: 100,
            spellId: 10,
            listType: "class",
            ownerId: 5,
            ownerName: "Wizard",
            ownerSlug: "wizard",
            level: 3,
            rulebookId: 1,
            extra: "except specialist variants",
            sourceTable: "dnd_spellclasslevel",
          },
        ],
      };

      const normalized = normalizeRulesContent(input, "2026-07-02T00:00:00.000Z");
      assert.equal(normalized.counts.spells, 2);
      assert.equal(normalized.rulebooks[0]?.displayAbbr, "PH");
      assert.equal(normalized.rulebooks[0]?.publicationCategory, "core");
      assert.equal(normalized.rulebooks[0]?.publicationDisplayOrder, 10001);
      assert.equal(normalized.rulebooks[0]?.publicationYear, "2003");
      assert.equal(normalized.rulebooks[0]?.publicationDate, "2003-07-01");
      assert.equal(normalized.spells[0]?.descriptionText, "Fixture rules text.");
      assert.equal(normalized.spells[0]?.verified, true);
      assert.equal(normalized.taxonomyFacets.length, 7);
      const combinedTaxonomy = normalized.taxonomyFacets.filter(
        (row) => row.spellId === "spell:11",
      );
      assert.deepEqual(
        combinedTaxonomy
          .filter((row) => row.facetType === "school")
          .map((row) => row.facetKey)
          .sort(),
        ["conjuration", "evocation"],
      );
      assert.deepEqual(
        combinedTaxonomy
          .filter((row) => row.facetType === "subschool")
          .map((row) => row.facetKey)
          .sort(),
        ["calling", "creation"],
      );
      assert.equal(
        combinedTaxonomy.some((row) =>
          ["conjurationevocation", "creation-or-calling"].includes(row.facetKey),
        ),
        false,
      );
      assert.deepEqual(
        combinedTaxonomy
          .filter((row) => row.facetType === "descriptor")
          .map((row) => ({
            legacyFacetId: row.legacyFacetId,
            facetKey: row.facetKey,
            name: row.name,
            rawText: row.rawText,
          })),
        [
          {
            legacyFacetId: null,
            facetKey: "see-text",
            name: "See text",
            rawText: "see text for summon monster I",
          },
        ],
      );
      assert.ok(
        normalized.mechanicFacets.some(
          (row) =>
            row.mechanicType === "casting_time" &&
            row.category === "standard_action" &&
            row.amount === 1 &&
            row.normalizedText === "1 standard action" &&
            row.displayCoverage === "complete",
        ),
      );
      assert.ok(
        normalized.mechanicFacets.some(
          (row) => row.mechanicType === "range" && row.category === "close",
        ),
      );
      assert.ok(
        normalized.components.some(
          (row) =>
            row.componentType === "other" &&
            row.reviewStatus === "review" &&
            row.rawText === "ruby dust worth 50 gp",
        ),
      );
      assert.ok(
        normalized.issues.some(
          (row) => row.issueCode === "list.extra.review",
        ),
      );

      const audit = auditNormalizedContent(normalized);
      assert.equal(audit.reviewCounts.components, 1);
      assert.equal(audit.issueCounts["component.extra.review"], 1);
      assert.equal(audit.mechanicDisplayCoverage.complete, 12);
      assert.equal(audit.mechanicDisplayCoverage.partial ?? 0, 0);
      assert.equal(audit.mechanicDisplayCoverage.empty, 4);
    },
  },
  {
    name: "rulebook publication metadata classifies common source families",
    run: () => {
      assert.deepEqual(
        deriveRulebookPublicationMetadata({
          id: 4,
          name: "Player's Handbook",
          abbr: "PH",
          slug: "players-handbook",
          editionSlug: "core-35",
          editionCore: true,
        }),
        {
          category: "core",
          family: "core",
          sourceKind: "rulebook",
          displayOrder: 10004,
          reviewStatus: "accepted",
        },
      );
      assert.deepEqual(
        deriveRulebookPublicationMetadata({
          id: 82,
          name: "Dragon Magazine 344",
          abbr: "Dr344",
          slug: "dragon-magazine-344",
          editionSlug: "dragon-magazine-35",
          editionCore: false,
        }),
        {
          category: "magazine",
          family: "magazine",
          sourceKind: "magazine",
          displayOrder: 40082,
          reviewStatus: "accepted",
        },
      );
      assert.equal(
        deriveRulebookPublicationMetadata(
          {
            id: 32,
            name: "Magic of Faerun",
            abbr: "Mag",
            slug: "magic-of-faerun",
            editionSlug: "forgotten-realms-35",
          },
          { family: "forgotten-realms", displayOrder: 30010 },
        ).displayOrder,
        30010,
      );
    },
  },
  {
    name: "canonical rulebook publication JSONL validates publication metadata",
    run: () => {
      const valid = readRulebookPublicationMetadataJsonlText(
        `${JSON.stringify({
          schemaVersion: 1,
          legacyRulebookId: 9,
          source: "rules-clean+chm-publications",
          name: "Magic of Eberron",
          abbr: "MoE",
          displayAbbr: "MoE",
          zhName: "艾伯伦魔法",
          category: "setting",
          family: "eberron",
          sourceKind: "rulebook",
          displayOrder: 30009,
          year: "2005",
          published: "2005-10-20",
          officialUrl: null,
          image: null,
          isbn10: "0786936967",
          isbn13: "9780786936960",
          metadataSources: ["https://openlibrary.org/books/OL8144458M"],
          reviewStatus: "accepted",
        })}\n`,
        "fixture.jsonl",
      );
      assert.deepEqual(valid.errors, []);
      assert.equal(valid.rows[0]?.legacyRulebookId, 9);
      assert.equal(valid.rows[0]?.published, "2005-10-20");
      assert.equal(valid.rows[0]?.isbn13, "9780786936960");
      assert.deepEqual(valid.rows[0]?.metadataSources, [
        "https://openlibrary.org/books/OL8144458M",
      ]);

      const invalid = readRulebookPublicationMetadataJsonlText(
        JSON.stringify({
          schemaVersion: 1,
          legacyRulebookId: 6,
          source: "rules-clean",
          name: "Bad Date",
          abbr: "BD",
          category: "supplement",
          family: "supplemental",
          sourceKind: "rulebook",
          displayOrder: -1,
          year: "05",
          published: "2005-12",
          isbn10: "bad",
          isbn13: "978078693702X",
          metadataSources: ["openlibrary.org/books/OL8144458M"],
          reviewStatus: "accepted",
        }),
        "fixture.jsonl",
      );
      assert.ok(
        invalid.errors.some((error) =>
          error.includes("displayOrder must be a non-negative integer"),
        ),
      );
      assert.ok(
        invalid.errors.some((error) => error.includes("year must be YYYY")),
      );
      assert.ok(
        invalid.errors.some((error) =>
          error.includes("published must be YYYY-MM-DD"),
        ),
      );
      assert.ok(
        invalid.errors.some((error) => error.includes("isbn10 must be ISBN-10")),
      );
      assert.ok(
        invalid.errors.some((error) => error.includes("isbn13 must be ISBN-13")),
      );
      assert.ok(
        invalid.errors.some((error) =>
          error.includes("metadataSources must be an array of HTTP URLs"),
        ),
      );
    },
  },
  {
    name: "rulebook label audit flags source artifacts and missing localized names",
    run: () => {
      const report = auditRulebookLabels(
        [
          {
            id: 1,
            name: "Spell Compendium",
            abbr: "Sc_",
            slug: "spell-compendium",
            editionSlug: "supplementals-35",
            spellCount: 120,
            zhName: "法术大全",
            chmSourceLabels: ["法术大全"],
            publicationDisplayAbbr: "SpC",
            publicationZhName: "万法大全",
            publicationSource: "artifacts/chm-clean/出版物.html",
          },
          {
            id: 2,
            name: "Source With Missing Translation",
            abbr: "SWT",
            slug: "source-with-missing-translation",
            editionSlug: "supplementals-35",
            spellCount: 1,
          },
          {
            id: 3,
            name: "Source With Same Proposed Label",
            abbr: "SWT",
            slug: "source-with-same-proposed-label",
            editionSlug: "supplementals-35",
            spellCount: 1,
            zhName: "重复缩写来源",
          },
          {
            id: 4,
            name: "Unused Source",
            abbr: "UN",
            slug: "unused-source",
            editionSlug: "supplementals-35",
            spellCount: 0,
          },
        ],
        "2026-07-02T00:00:00.000Z",
      );

      const spellCompendium = report.rows.find((row) => row.rulebookId === 1);
      assert.equal(spellCompendium?.proposedDisplayAbbr, "SpC");
      assert.equal(spellCompendium?.status, "replace");
      assert.ok(spellCompendium?.issues.includes("source-abbr-artifact"));
      assert.ok(
        spellCompendium?.issues.includes("publication-display-abbr-mismatch"),
      );

      const missingTranslation = report.rows.find((row) => row.rulebookId === 2);
      assert.equal(missingTranslation?.status, "needs-review");
      assert.ok(missingTranslation?.issues.includes("missing-zh-name"));
      assert.ok(
        missingTranslation?.issues.includes("duplicate-proposed-display-abbr"),
      );

      const unused = report.rows.find((row) => row.rulebookId === 4);
      assert.equal(unused?.status, "defer");
      assert.equal(report.counts.replace, 1);
      assert.equal(report.counts.needsReview, 2);
      assert.equal(report.counts.defer, 1);
      assert.equal(report.counts.duplicateProposedDisplayAbbrs, 2);
    },
  },
  {
    name: "rulebook publication JSONL validates maintained display labels",
    run: () => {
      const valid = readRulebookPublicationJsonlText(
        `${JSON.stringify({
          schemaVersion: 1,
          source: "chm-publications",
          displayAbbr: "SpC",
          englishName: "Spell Compendium",
          zhName: "万法大全",
          category: "supplement",
          family: "supplemental",
          sourceKind: "rulebook",
          displayOrder: 20006,
          reviewStatus: "accepted",
        })}\n`,
        "fixture.jsonl",
      );
      assert.deepEqual(valid.errors, []);
      assert.equal(valid.rows[0]?.displayAbbr, "SpC");
      assert.equal(valid.rows[0]?.category, "supplement");
      assert.equal(valid.rows[0]?.displayOrder, 20006);

      const duplicate = readRulebookPublicationJsonlText(
        `${JSON.stringify(valid.rows[0])}\n${JSON.stringify(valid.rows[0])}\n`,
        "fixture.jsonl",
      );
      assert.ok(
        duplicate.errors.some((error) =>
          error.includes("duplicate englishName"),
        ),
      );

      const invalid = readRulebookPublicationJsonlText(
        JSON.stringify({
          schemaVersion: 1,
          source: "chm-publications",
          englishName: "Spell Compendium",
          reviewStatus: "todo",
        }),
        "fixture.jsonl",
      );
      assert.ok(
        invalid.errors.some((error) =>
          error.includes("displayAbbr is required"),
        ),
      );
      assert.ok(
        invalid.errors.some((error) =>
          error.includes("reviewStatus is invalid"),
        ),
      );
    },
  },
  {
    name: "structured spell patch schema catches portable JSONL errors",
    run: () => {
      const parseErrors: string[] = [];
      const parsed = parsePatchJsonlText(
        "{}\n[]\n{\"op\":\"deleteSpell\"}\nnot-json",
        parseErrors,
      );
      assert.equal(parsed.length, 0);
      assert.ok(parseErrors.some((error) => error.includes("unsupported operation")));
      assert.ok(parseErrors.some((error) => error.includes("must be a JSON object")));
      assert.ok(parseErrors.some((error) => error.includes("invalid JSON")));

      const shapeErrors: string[] = [];
      validateInsertSpellShape(
        {
          op: "insertSpell",
          id: 1,
          source: { rulebook: "SC" },
          spell: {
            name: "Fixture Spell",
            slug: "Fixture Spell",
            school: "Evocation",
            description: "Text",
            descriptionHtml: "<p>Text</p>",
          },
          levels: { classes: [{ class: "Wizard", level: 10 }] },
        },
        1,
        shapeErrors,
      );
      assert.ok(shapeErrors.some((error) => error.includes("slug is not normalized")));

      validateLevelShape(
        { class: "Wizard", level: 10 },
        1,
        "levels.classes",
        0,
        shapeErrors,
      );
      assert.ok(shapeErrors.some((error) => error.includes("level must be 0..9")));

      const okErrors: string[] = [];
      const ok = validateInsertSpellShape(
        {
          op: "insertSpell",
          id: 2,
          source: { rulebook: "SC" },
          spell: {
            name: "Fixture Spell",
            slug: "fixture-spell",
            school: "Evocation",
            description: "Text",
            descriptionHtml: "<p>Text</p>",
          },
          levels: { classes: [{ class: "Wizard", level: 1 }] },
        },
        1,
        okErrors,
      );
      assert.deepEqual(okErrors, []);
      assert.equal(ok.name, "Fixture Spell");
      assert.equal(ok.classLevels[0]?.level, 1);
    },
  },
  {
    name: "structured spell updates are narrow, paired, and preserve unlisted fields",
    run: () => {
      const validErrors: string[] = [];
      const valid = validateUpdateSpellShape(
        {
          op: "updateSpell",
          id: 7,
          spell: {
            extraComponents: " M/DF ",
            description: "Corrected fixture text.",
            descriptionHtml: "<p>Corrected fixture text.</p>",
          },
        },
        1,
        validErrors,
      );
      assert.deepEqual(validErrors, []);
      assert.deepEqual(valid.fields, {
        extraComponents: "M/DF",
        description: "Corrected fixture text.",
        descriptionHtml: "<p>Corrected fixture text.</p>",
      });
      assert.equal(
        isSpellUpdateNoop(valid.fields, {
          slug: "fixture-spell",
          extraComponents: "M/DF",
          description: "Corrected fixture text.",
          descriptionHtml: "<p>Corrected fixture text.</p>",
        }),
        true,
      );

      const invalidErrors: string[] = [];
      validateUpdateSpellShape(
        {
          op: "updateSpell",
          id: 7,
          spell: { description: "Unpaired text.", school: "Evocation" },
        } as never,
        2,
        invalidErrors,
      );
      assert.ok(
        invalidErrors.some((error) => error.includes("unsupported spell update field")),
      );
      assert.ok(
        invalidErrors.some((error) => error.includes("must be updated together")),
      );

      const emptyErrors: string[] = [];
      validateUpdateSpellShape(
        { op: "updateSpell", id: 7, spell: {} },
        3,
        emptyErrors,
      );
      assert.ok(
        emptyErrors.some((error) => error.includes("at least one spell update field")),
      );

      const db = new Database(":memory:");
      try {
        db.exec(`
          CREATE TABLE dnd_spell (
            id INTEGER PRIMARY KEY,
            slug TEXT NOT NULL,
            extra_components TEXT,
            description TEXT NOT NULL,
            description_html TEXT NOT NULL,
            untouched TEXT NOT NULL
          );
          INSERT INTO dnd_spell VALUES (
            7,
            'fixture-spell',
            NULL,
            'Original fixture text.',
            '<p>Original fixture text.</p>',
            'preserved'
          );
        `);
        applySpellUpdates(db, [
          {
            spellId: 7,
            fields: valid.fields,
          },
        ]);
        const row = db
          .prepare(`
            SELECT slug, extra_components AS extraComponents, description,
              description_html AS descriptionHtml, untouched
            FROM dnd_spell
            WHERE id = 7
          `)
          .get() as {
          slug: string;
          extraComponents: string | null;
          description: string;
          descriptionHtml: string;
          untouched: string;
        };
        assert.deepEqual(row, {
          slug: "fixture-spell",
          extraComponents: "M/DF",
          description: "Corrected fixture text.",
          descriptionHtml: "<p>Corrected fixture text.</p>",
          untouched: "preserved",
        });
      } finally {
        db.close();
      }
    },
  },
  {
    name: "conditional spell corrections clear fields, preserve relations, and reject stale or unsafe patches atomically",
    run: () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spell-patch-test-"));
      const patchPath = path.join(dir, "synthetic.jsonl");
      const db = new Database(":memory:");
      try {
        db.exec(`
          CREATE TABLE dnd_spell (id INTEGER PRIMARY KEY, name TEXT, slug TEXT,
            extra_components TEXT, description TEXT, description_html TEXT,
            casting_time TEXT, range TEXT, target TEXT, effect TEXT, area TEXT,
            duration TEXT, saving_throw TEXT, spell_resistance TEXT,
            verbal_component INTEGER, somatic_component INTEGER, material_component INTEGER,
            arcane_focus_component INTEGER, divine_focus_component INTEGER, xp_component INTEGER,
            meta_breath_component INTEGER, true_name_component INTEGER, corrupt_component INTEGER);
          INSERT INTO dnd_spell VALUES (7, 'Fixture', 'fixture', NULL, 'Text', '<p>Text</p>',
            'Old action', 'Old range', 'Misplaced area', 'Misplaced duration', NULL,
            NULL, 'Old save', 'No', 1,0,0,0,1,0,0,0,0);
          INSERT INTO dnd_spell SELECT 8,'Unrelated','unrelated',extra_components,description,
            description_html,casting_time,range,target,effect,area,duration,saving_throw,
            spell_resistance,verbal_component,somatic_component,material_component,
            arcane_focus_component,divine_focus_component,xp_component,meta_breath_component,
            true_name_component,corrupt_component FROM dnd_spell WHERE id=7;
          CREATE TABLE dnd_spellclasslevel (id INTEGER PRIMARY KEY, spell_id INTEGER, character_class_id INTEGER, level INTEGER, extra TEXT);
          INSERT INTO dnd_spellclasslevel VALUES (1,7,1,1,''), (2,7,2,3,''), (3,7,1,2,'variant');
          CREATE TABLE idx_spell_class_level (spell_id INTEGER, class_id INTEGER, level INTEGER, extra TEXT);
          INSERT INTO idx_spell_class_level SELECT spell_id,character_class_id,level,extra FROM dnd_spellclasslevel;
          CREATE TABLE dnd_spelldomainlevel (id INTEGER PRIMARY KEY, domain_id INTEGER, spell_id INTEGER, level INTEGER, extra TEXT);
          CREATE TABLE dnd_spell_descriptors (id INTEGER PRIMARY KEY, spell_id INTEGER, spelldescriptor_id INTEGER);
          CREATE TABLE dnd_rulebook (id INTEGER, abbr TEXT);
          CREATE TABLE dnd_spellschool (id INTEGER, name TEXT);
          CREATE TABLE dnd_spellsubschool (id INTEGER, name TEXT);
          CREATE TABLE dnd_spelldescriptor (id INTEGER, name TEXT);
          CREATE TABLE dnd_characterclass (id INTEGER, name TEXT);
          INSERT INTO dnd_characterclass VALUES (1,'Cleric'),(2,'Paladin'),(99,'Cleric');
          CREATE TABLE dnd_domain (id INTEGER, name TEXT);
        `);
        for (const column of [
          "added TEXT",
          "rulebook_id INTEGER",
          "page INTEGER",
          "school_id INTEGER",
          "sub_school_id INTEGER",
          "corrupt_level INTEGER",
          "verified INTEGER",
          "verified_author_id INTEGER",
          "verified_time TEXT",
        ]) {
          db.exec(`ALTER TABLE dnd_spell ADD COLUMN ${column}`);
        }
        db.exec(
          "INSERT INTO dnd_rulebook VALUES (1, 'FIX'); INSERT INTO dnd_spellsubschool VALUES (1,'Counter'); UPDATE dnd_spell SET rulebook_id=1, page=8, sub_school_id=1;",
        );
        const baseline = db
          .prepare("SELECT * FROM dnd_spell ORDER BY id")
          .all();
        const patch = {
          op: "updateSpell",
          id: 7,
          spell: {
            page: 9,
            subschoolId: null,
            castingTime: "2 rounds",
            range: "Personal",
            target: null,
            effect: "",
            area: "60-ft.-radius burst",
            duration: "1 round/level",
            savingThrow: "None",
            spellResistance: "Yes",
            components: { somatic: true, divineFocus: false },
          },
          expected: {
            spell: {
              page: 8,
              subschoolId: 1,
              castingTime: "Old action",
              range: "Old range",
              target: "Misplaced area",
              effect: "Misplaced duration",
              area: null,
              duration: null,
              savingThrow: "Old save",
              spellResistance: "No",
              components: { somatic: false, divineFocus: true },
            },
          },
          levels: {
            classes: [
              { class: "Cleric", extra: "", level: 4, expectedLevel: 1 },
            ],
          },
        };
        const validate = (value: unknown) => {
          fs.writeFileSync(patchPath, JSON.stringify(value) + "\n", "utf8");
          return validatePatch(db, patchPath);
        };
        assert.ok(
          validate({ ...patch, mystery: 1 }).errors.some((e) =>
            e.includes("unsupported updateSpell"),
          ),
        );
        assert.ok(
          validate({
            ...patch,
            spell: { subschoolId: 999 },
            expected: { spell: { subschoolId: 1 } },
          }).errors.some((e) => e.includes("subschool id does not exist")),
        );
        assert.ok(
          validate({ ...patch, spell: { range: 123 } }).errors.some((e) =>
            e.includes("must be a string or null"),
          ),
        );
        assert.ok(
          validate({ ...patch, expected: undefined }).errors.some((e) =>
            e.includes("expected.spell"),
          ),
        );
        assert.ok(
          validate({
            op: "updateSpell",
            id: 7,
            spell: { extraComponents: null },
          }).errors.some((error) =>
            error.includes("expected.spell.extraComponents is required"),
          ),
        );
        assert.ok(
          validate({
            ...patch,
            expected: { spell: { ...patch.expected.spell, target: "wrong" } },
          }).errors.some((e) => e.includes("does not match")),
        );
        assert.ok(
          validate({
            ...patch,
            levels: {
              classes: [
                { class: "Cleric", level: 4, expectedLevel: 1 },
                { class: "Cleric", level: 4, expectedLevel: 1 },
              ],
            },
          }).errors.some((e) => e.includes("duplicate class")),
        );
        assert.ok(
          validate({
            ...patch,
            levels: {
              classes: [{ class: "Missing", level: 4, expectedLevel: 1 }],
            },
          }).errors.some((e) => e.includes("not found")),
        );
        assert.ok(
          validate({
            ...patch,
            levels: {
              classes: [{ class: "Cleric", level: 10, expectedLevel: 1 }],
            },
          }).errors.some((e) => e.includes("0..9")),
        );
        assert.ok(
          validate({
            ...patch,
            expected: {
              spell: {
                ...patch.expected.spell,
                components: { somatic: false },
              },
            },
          }).errors.some((e) => e.includes("divineFocus")),
        );
        assert.deepEqual(
          db.prepare("SELECT * FROM dnd_spell ORDER BY id").all(),
          baseline,
        );
        for (const page of [0, -1, 1.5, "9", "", true]) {
          assert.ok(
            validate({
              ...patch,
              spell: { page },
              expected: { spell: { page: 8 } },
            }).errors.some((error) =>
              error.includes("positive integer or null"),
            ),
          );
        }
        assert.ok(
          validate({
            ...patch,
            spell: { page: 9 },
            expected: undefined,
          }).errors.some((error) => error.includes("expected.spell.page")),
        );
        const validation = validate(patch);
        assert.deepEqual(validation.errors, []);
        const updates = validation.operations.filter(
          (op) => op.kind === "updateSpell",
        );
        const rebuild = [
          {
            sqlPath: "synthetic-index.sql",
            sql: `DELETE FROM idx_spell_class_level;
          INSERT INTO idx_spell_class_level SELECT spell_id,character_class_id,level,extra FROM dnd_spellclasslevel;`,
          },
        ];
        // The same resolved operation must be guarded when applied, not only when validated.
        db.prepare(
          "UPDATE dnd_spell SET range='concurrent change' WHERE id=7",
        ).run();
        assert.throws(
          () => applySpellPatchAtomically(db, [], updates, rebuild),
          /expected range/,
        );
        assert.equal(
          (
            db.prepare("SELECT target FROM dnd_spell WHERE id=7").get() as {
              target: string;
            }
          ).target,
          "Misplaced area",
        );
        db.prepare("UPDATE dnd_spell SET range='Old range' WHERE id=7").run();
        assert.throws(
          () =>
            applySpellPatchAtomically(db, [], updates, [
              ...rebuild,
              { sqlPath: "fail.sql", sql: "INSERT INTO missing VALUES (1)" },
            ]),
          /no such table/,
        );
        assert.deepEqual(
          db.prepare("SELECT * FROM dnd_spell ORDER BY id").all(),
          baseline,
        );
        assert.equal(
          (
            db
              .prepare(
                "SELECT level FROM idx_spell_class_level WHERE class_id=1 AND extra='' ",
              )
              .get() as { level: number }
          ).level,
          1,
        );
        // A later operation's bad condition rolls back an earlier successful row change.
        assert.throws(
          () =>
            applySpellPatchAtomically(
              db,
              [],
              [
                ...updates,
                {
                  spellId: 8,
                  fields: { range: "New" },
                  expected: { range: "bad" },
                },
              ],
              rebuild,
            ),
          /expected range/,
        );
        assert.deepEqual(
          db.prepare("SELECT * FROM dnd_spell ORDER BY id").all(),
          baseline,
        );
        applySpellPatchAtomically(db, [], updates, rebuild);
        const row = db
          .prepare(
            `SELECT page, sub_school_id AS subschoolId, casting_time AS castingTime, range, target, effect, area, duration,
          saving_throw AS savingThrow, spell_resistance AS spellResistance, somatic_component AS somatic,
          divine_focus_component AS divineFocus FROM dnd_spell WHERE id=7`,
          )
          .get();
        assert.deepEqual(row, {
          page: 9,
          subschoolId: null,
          castingTime: "2 rounds",
          range: "Personal",
          target: null,
          effect: "",
          area: "60-ft.-radius burst",
          duration: "1 round/level",
          savingThrow: "None",
          spellResistance: "Yes",
          somatic: 1,
          divineFocus: 0,
        });
        // Read the derived list used by browse/generation, with unrelated/variant memberships retained.
        assert.deepEqual(
          db
            .prepare(
              `SELECT c.name, i.level, i.extra FROM idx_spell_class_level i
          JOIN dnd_characterclass c ON c.id=i.class_id WHERE i.spell_id=7 ORDER BY c.id,i.extra`,
            )
            .all(),
          [
            { name: "Cleric", level: 4, extra: "" },
            { name: "Cleric", level: 2, extra: "variant" },
            { name: "Paladin", level: 3, extra: "" },
          ],
        );
        const manifestPatch: UpdateSpellOperation = {
          ...patch,
          op: "updateSpell",
          spell: {
            ...patch.spell,
            slug: "fixture",
            extraComponents: null,
            description: "Text",
            descriptionHtml: "<p>Text</p>",
            components: {
              verbal: true,
              somatic: true,
              material: false,
              arcaneFocus: false,
              divineFocus: false,
              xp: false,
              metaBreath: false,
              trueName: false,
              corrupt: false,
            },
          },
        };
        const presence = (operation: UpdateSpellOperation = manifestPatch) =>
          verifySpellOperation(db, "synthetic.jsonl", 1, operation);
        assert.equal(presence().status, "verified");
        assert.deepEqual(presence().issues, []);
        // Presence validates the applied result; old expected values are intentionally no longer current.
        for (const entry of spellUpdateEntries(manifestPatch.spell!)) {
          const drift =
            entry.value === null
              ? ""
              : typeof entry.value === "number"
                ? 1 - entry.value
                : null;
          db.prepare(`UPDATE dnd_spell SET ${entry.column}=? WHERE id=7`).run(
            drift,
          );
          assert.equal(
            presence().status,
            "mismatch",
            `${entry.field} drift status`,
          );
          assert.ok(
            presence().issues.includes(`${entry.field} mismatch`),
            `${entry.field} drift issue`,
          );
          db.prepare(`UPDATE dnd_spell SET ${entry.column}=? WHERE id=7`).run(
            entry.value,
          );
        }
        assert.equal(
          presence({ op: "updateSpell", id: 7, levels: patch.levels }).status,
          "verified",
        );
        db.prepare("UPDATE dnd_spellclasslevel SET level=1 WHERE id=1").run();
        assert.equal(presence().status, "mismatch");
        assert.ok(presence().issues.includes("missing class level: Cleric 4"));
        db.prepare(
          "UPDATE dnd_spellclasslevel SET level=4, extra='drift' WHERE id=1",
        ).run();
        assert.equal(presence().status, "mismatch");
        db.prepare("UPDATE dnd_spellclasslevel SET extra='' WHERE id=1").run();
        assert.equal(presence().status, "verified");
        const consumerSpell = db
          .prepare(
            `SELECT id, page, name, slug, description,
          description_html AS descriptionHtml, casting_time AS castingTime, range, target,
          effect, area, duration, saving_throw AS savingThrow, spell_resistance AS spellResistance,
          verbal_component AS verbalComponent, somatic_component AS somaticComponent,
          material_component AS materialComponent, arcane_focus_component AS arcaneFocusComponent,
          divine_focus_component AS divineFocusComponent, xp_component AS xpComponent,
          meta_breath_component AS metaBreathComponent, true_name_component AS trueNameComponent,
          corrupt_component AS corruptComponent FROM dnd_spell WHERE id=7`,
          )
          .get() as LegacyRulesContentInput["spells"][number];
        const consumerLists = db
          .prepare(
            `SELECT scl.id, scl.spell_id AS spellId, 'class' AS listType,
          c.id AS ownerId, c.name AS ownerName, lower(c.name) AS ownerSlug, scl.level, scl.extra,
          'dnd_spellclasslevel' AS sourceTable FROM dnd_spellclasslevel scl
          JOIN dnd_characterclass c ON c.id=scl.character_class_id
          JOIN idx_spell_class_level idx ON idx.spell_id=scl.spell_id AND idx.class_id=scl.character_class_id
            AND idx.level=scl.level AND idx.extra=scl.extra WHERE scl.spell_id=7 ORDER BY scl.id`,
          )
          .all() as LegacyRulesContentInput["listEntries"];
        const normalized = normalizeRulesContent(
          {
            rulebooks: [
              {
                id: 1,
                dndEditionId: 1,
                name: "Fixture Book",
                abbr: "FIX",
                slug: "fixture-book",
                publicationCategory: "supplement",
                publicationFamily: "fixture",
                publicationSourceKind: "rulebook",
                publicationDisplayOrder: 1,
                publicationYear: null,
                publicationDate: null,
                publicationUrl: null,
                publicationImage: null,
                publicationReviewStatus: "review",
              },
            ],
            spells: [
              {
                ...consumerSpell,
                added: "2026-01-01",
                rulebookId: 1,
                schoolId: 1,
                schoolName: "Transmutation",
                schoolSlug: "transmutation",
                verified: false,
              },
            ],
            descriptors: [],
            listEntries: consumerLists,
          },
          "2026-01-01T00:00:00Z",
        );
        assert.equal(normalized.spells[0]?.sourcePage, 9);
        assert.equal(normalized.spells[0]?.targetRaw, null);
        assert.equal(normalized.spells[0]?.effectRaw, null);
        assert.equal(normalized.spells[0]?.areaRaw, "60-ft.-radius burst");
        assert.equal(normalized.spells[0]?.resistanceRaw, "Yes");
        assert.ok(
          normalized.components.some(
            (item) => item.componentType === "somatic" && item.present,
          ),
        );
        assert.ok(
          !normalized.components.some(
            (item) => item.componentType === "divine_focus" && item.present,
          ),
        );
        assert.deepEqual(
          normalized.listEntries.map((item) => [
            item.ownerName,
            item.level,
            item.rawExtra,
          ]),
          [
            ["Cleric", 4, null],
            ["Paladin", 3, null],
            ["Cleric", 2, "variant"],
          ],
        );
        assert.deepEqual(
          db.prepare("SELECT * FROM dnd_spell WHERE id=8").get(),
          baseline[1],
        );
        assert.ok(
          validate(patch).errors.some((e) => e.includes("does not match")),
        );
        assert.throws(
          () => applySpellPatchAtomically(db, [], updates, rebuild),
          /does not match/,
        );
        assert.ok(
          validate({
            op: "updateSpell",
            id: 7,
            spell: { range: "Personal" },
            expected: { spell: { range: "Personal" } },
          }).errors.some((e) => e.includes("does not change")),
        );
        const exactBodyPatch: UpdateSpellOperation = {
          op: "updateSpell",
          id: 7,
          spell: {
            description: " \nCorrected\n ",
            descriptionHtml: "\t<p>Corrected</p>\n",
          },
          expected: {
            spell: { description: "Text", descriptionHtml: "<p>Text</p>" },
          },
        };
        const exactBody = validate(exactBodyPatch);
        assert.deepEqual(exactBody.errors, []);
        applySpellPatchAtomically(
          db,
          [],
          exactBody.operations.filter((op) => op.kind === "updateSpell"),
          rebuild,
        );
        assert.deepEqual(
          db
            .prepare(
              "SELECT description,description_html AS descriptionHtml FROM dnd_spell WHERE id=7",
            )
            .get(),
          exactBodyPatch.spell,
        );
        assert.equal(presence(exactBodyPatch).status, "verified");
        db.prepare("UPDATE dnd_spell SET description_html=? WHERE id=7").run(
          exactBodyPatch.spell!.descriptionHtml!.trim(),
        );
        assert.equal(presence(exactBodyPatch).status, "mismatch");
        db.prepare("UPDATE dnd_spell SET description_html=? WHERE id=7").run(
          exactBodyPatch.spell!.descriptionHtml,
        );
        const legacyBodyPatch: UpdateSpellOperation = {
          op: "updateSpell",
          id: 7,
          spell: {
            extraComponents: " Legacy focus ",
            description: " Legacy ",
            descriptionHtml: " \n<p>Legacy</p>\n ",
          },
        };
        const legacyBody = validate(legacyBodyPatch);
        assert.deepEqual(legacyBody.errors, []);
        applySpellPatchAtomically(
          db,
          [],
          legacyBody.operations.filter((op) => op.kind === "updateSpell"),
          rebuild,
        );
        assert.deepEqual(
          db
            .prepare(
              "SELECT extra_components AS extraComponents,description,description_html AS descriptionHtml FROM dnd_spell WHERE id=7",
            )
            .get(),
          { extraComponents: "Legacy focus", description: "Legacy", descriptionHtml: "<p>Legacy</p>" },
        );
        assert.equal(presence(legacyBodyPatch).status, "verified");
        db.prepare("UPDATE dnd_spell SET description_html=? WHERE id=7").run(
          " <p>Legacy</p>",
        );
        assert.equal(presence(legacyBodyPatch).status, "mismatch");
        db.prepare("UPDATE dnd_spell SET description_html=? WHERE id=7").run(
          "<p>Legacy</p>",
        );
        const clearPage = validate({
          op: "updateSpell",
          id: 7,
          spell: { page: null },
          expected: { spell: { page: 9 } },
        });
        assert.deepEqual(clearPage.errors, []);
        applySpellPatchAtomically(
          db,
          [],
          clearPage.operations.filter((op) => op.kind === "updateSpell"),
          rebuild,
        );
        assert.equal(
          (
            db.prepare("SELECT page FROM dnd_spell WHERE id=7").get() as {
              page: null;
            }
          ).page,
          null,
        );
        assert.equal(
          presence({ op: "updateSpell", id: 7, spell: { page: null } }).status,
          "verified",
        );
        db.exec(
          "INSERT INTO dnd_characterclass VALUES (6,'Druid'); INSERT INTO dnd_spelldescriptor VALUES (1,'Good'),(2,'Light'),(3,'Cold'); INSERT INTO dnd_spell_descriptors VALUES (1,8,3);",
        );
        const taxonomyPatch: UpdateSpellOperation = {
          op: "updateSpell",
          id: 7,
          descriptors: ["Good", "Light"],
          expected: { descriptors: [] },
          levels: {
            classes: [{ class: "Druid", level: 5, expectedLevel: null }],
          },
        };
        assert.ok(
          validate({ ...taxonomyPatch, expected: undefined }).errors.some(
            (error) => error.includes("expected.descriptors"),
          ),
        );
        assert.ok(
          validate({
            ...taxonomyPatch,
            descriptors: ["Good", "good"],
          }).errors.some((error) => error.includes("duplicate")),
        );
        assert.ok(
          validate({ ...taxonomyPatch, descriptors: ["Unknown"] }).errors.some(
            (error) => error.includes("not found"),
          ),
        );
        assert.ok(
          validate({
            ...taxonomyPatch,
            expected: { descriptors: ["Cold"] },
          }).errors.some((error) => error.includes("do not match current set")),
        );
        assert.ok(
          validate({
            ...taxonomyPatch,
            levels: {
              classes: [{ class: "Cleric", level: 5, expectedLevel: null }],
            },
          }).errors.some((error) => error.includes("ambiguous")),
        );
        const taxonomy = validate(taxonomyPatch);
        assert.deepEqual(taxonomy.errors, []);
        const taxonomyUpdates = taxonomy.operations.filter(
          (op) => op.kind === "updateSpell",
        );
        assert.throws(
          () =>
            applySpellPatchAtomically(db, [], taxonomyUpdates, [
              ...rebuild,
              { sqlPath: "fail.sql", sql: "INSERT INTO missing VALUES(1)" },
            ]),
          /no such table/,
        );
        assert.deepEqual(
          db.prepare("SELECT * FROM dnd_spell_descriptors ORDER BY id").all(),
          [{ id: 1, spell_id: 8, spelldescriptor_id: 3 }],
        );
        assert.equal(
          (
            db
              .prepare(
                "SELECT COUNT(*) AS n FROM dnd_spellclasslevel WHERE character_class_id=6",
              )
              .get() as { n: number }
          ).n,
          0,
        );
        db.prepare("INSERT INTO dnd_spell_descriptors VALUES(2,7,1)").run();
        assert.throws(
          () => applySpellPatchAtomically(db, [], taxonomyUpdates, rebuild),
          /expected descriptors/,
        );
        db.prepare("DELETE FROM dnd_spell_descriptors WHERE spell_id=7").run();
        db.prepare("INSERT INTO dnd_spellclasslevel VALUES(4,7,6,2,'')").run();
        assert.throws(
          () => applySpellPatchAtomically(db, [], taxonomyUpdates, rebuild),
          /relationship to be absent/,
        );
        db.prepare(
          "DELETE FROM dnd_spellclasslevel WHERE character_class_id=6",
        ).run();
        applySpellPatchAtomically(db, [], taxonomyUpdates, rebuild);
        assert.deepEqual(
          db
            .prepare(
              `SELECT d.name FROM dnd_spell_descriptors sd
          JOIN dnd_spelldescriptor d ON d.id=sd.spelldescriptor_id WHERE sd.spell_id=7 ORDER BY d.name`,
            )
            .all(),
          [{ name: "Good" }, { name: "Light" }],
        );
        assert.deepEqual(
          db
            .prepare(
              `SELECT c.name,idx.level FROM idx_spell_class_level idx
          JOIN dnd_characterclass c ON c.id=idx.class_id WHERE idx.spell_id=7 AND c.id IN (1,2,6) AND idx.extra='' ORDER BY c.id`,
            )
            .all(),
          [
            { name: "Cleric", level: 4 },
            { name: "Paladin", level: 3 },
            { name: "Druid", level: 5 },
          ],
        );
        assert.deepEqual(
          db
            .prepare("SELECT * FROM dnd_spell_descriptors WHERE spell_id=8")
            .all(),
          [{ id: 1, spell_id: 8, spelldescriptor_id: 3 }],
        );
        assert.equal(presence(taxonomyPatch).status, "verified");
        assert.equal(
          presence({ ...taxonomyPatch, descriptors: ["Good"] }).status,
          "mismatch",
        );
        assert.equal(
          presence({ ...taxonomyPatch, descriptors: ["Good", "Light", "Cold"] })
            .status,
          "mismatch",
        );
        assert.ok(
          validate(taxonomyPatch).errors.some((error) =>
            error.includes("expected descriptors"),
          ),
        );
        assert.throws(
          () => applySpellPatchAtomically(db, [], taxonomyUpdates, rebuild),
          /expected descriptors/,
        );
        assert.ok(
          validate({
            op: "updateSpell",
            id: 7,
            levels: taxonomyPatch.levels,
          }).errors.some((error) =>
            error.includes("relationship to be absent"),
          ),
        );
        const clearDescriptors = validate({
          op: "updateSpell",
          id: 7,
          descriptors: [],
          expected: { descriptors: ["Light", "Good"] },
        });
        assert.deepEqual(clearDescriptors.errors, []);
        applySpellPatchAtomically(
          db,
          [],
          clearDescriptors.operations.filter((op) => op.kind === "updateSpell"),
          rebuild,
        );
        assert.equal(
          presence({ op: "updateSpell", id: 7, descriptors: [] }).status,
          "verified",
        );
        assert.equal(
          (
            db
              .prepare(
                "SELECT COUNT(*) AS n FROM dnd_spell_descriptors WHERE spell_id=7",
              )
              .get() as { n: number }
          ).n,
          0,
        );
        db.prepare("INSERT INTO dnd_spellclasslevel VALUES (5,7,1,4,'')").run();
        assert.equal(
          presence({ op: "updateSpell", id: 7, levels: patch.levels }).status,
          "mismatch",
        );
        assert.ok(
          validate({
            op: "updateSpell",
            id: 7,
            levels: {
              classes: [{ class: "Cleric", level: 5, expectedLevel: 4 }],
            },
          }).errors.some((e) => e.includes("exactly one")),
        );
      } finally {
        db.close();
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  },
  {
    name: "structured spell apply rolls back every mutation when index rebuild fails",
    run: () => {
      const db = new Database(":memory:");
      try {
        db.exec(`
          CREATE TABLE dnd_spell (
            id INTEGER PRIMARY KEY,
            added TEXT,
            rulebook_id INTEGER,
            page INTEGER,
            name TEXT,
            school_id INTEGER,
            sub_school_id INTEGER,
            verbal_component INTEGER,
            somatic_component INTEGER,
            material_component INTEGER,
            arcane_focus_component INTEGER,
            divine_focus_component INTEGER,
            xp_component INTEGER,
            casting_time TEXT,
            range TEXT,
            target TEXT,
            effect TEXT,
            area TEXT,
            duration TEXT,
            saving_throw TEXT,
            spell_resistance TEXT,
            description TEXT,
            slug TEXT,
            meta_breath_component INTEGER,
            true_name_component INTEGER,
            extra_components TEXT,
            description_html TEXT,
            corrupt_component INTEGER,
            corrupt_level INTEGER,
            verified INTEGER,
            verified_author_id INTEGER,
            verified_time TEXT
          );
          CREATE TABLE dnd_spell_descriptors (
            id INTEGER PRIMARY KEY,
            spell_id INTEGER,
            spelldescriptor_id INTEGER
          );
          CREATE TABLE dnd_spellclasslevel (
            id INTEGER PRIMARY KEY,
            character_class_id INTEGER,
            spell_id INTEGER,
            level INTEGER,
            extra TEXT
          );
          CREATE TABLE dnd_spelldomainlevel (
            id INTEGER PRIMARY KEY,
            domain_id INTEGER,
            spell_id INTEGER,
            level INTEGER,
            extra TEXT
          );
          CREATE TABLE derived_spell_names (
            spell_id INTEGER PRIMARY KEY,
            name TEXT NOT NULL
          );
          INSERT INTO dnd_spell (
            id, added, rulebook_id, name, school_id, description, slug,
            extra_components, description_html, verified
          ) VALUES (
            7, '2026-07-18 00:00:00', 1, 'Existing Spell', 2,
            'Original text.', 'existing-spell', NULL,
            '<p>Original text.</p>', 0
          );
          INSERT INTO derived_spell_names VALUES (999, 'pre-rebuild marker');
        `);

        assert.throws(
          () =>
            applySpellPatchAtomically(
              db,
              [
                {
                  op: {
                    op: "insertSpell",
                    id: 8,
                    source: { rulebook: "SC", page: 42 },
                    spell: {
                      name: "Atomic Fixture Spell",
                      slug: "atomic-fixture-spell",
                      school: "Evocation",
                      description: "Inserted text.",
                      descriptionHtml: "<p>Inserted text.</p>",
                      added: "2026-07-18 00:00:00",
                    },
                  },
                  spellId: 8,
                  rulebookId: 1,
                  schoolId: 2,
                  subschoolId: null,
                  descriptorIds: [],
                  classLevels: [],
                  domainLevels: [],
                },
              ],
              [
                {
                  spellId: 7,
                  fields: {
                    extraComponents: "M/DF",
                    description: "Updated text.",
                    descriptionHtml: "<p>Updated text.</p>",
                  },
                },
              ],
              [
                {
                  sqlPath: "rebuild-derived-spell-names.sql",
                  sql: `
                    -- Legacy derive scripts may own a standalone transaction.
                    BEGIN;
                    DELETE FROM derived_spell_names;
                    INSERT INTO derived_spell_names
                      SELECT id, name FROM dnd_spell;
                    CREATE TRIGGER derived_spell_names_after_insert
                    AFTER INSERT ON dnd_spell
                    BEGIN
                      INSERT OR REPLACE INTO derived_spell_names
                        VALUES (NEW.id, NEW.name);
                    END;
                    COMMIT;
                    -- The maintained apply workflow owns the real transaction.
                  `,
                },
                {
                  sqlPath: "failing-derived-index.sql",
                  sql: "INSERT INTO missing_spell_index VALUES (1);",
                },
              ],
            ),
          /no such table: missing_spell_index/,
        );

        assert.throws(
          () =>
            applySpellPatchAtomically(
              db,
              [],
              [{ spellId: 7, fields: { slug: "must-not-change" } }],
              [
                {
                  sqlPath: "unexpected-transaction-control.sql",
                  sql: "SELECT 1;\nCOMMIT;",
                },
              ],
            ),
          /unexpected transaction control outside a whole-script wrapper/,
        );

        const spells = db
          .prepare(`
            SELECT id, name, slug, extra_components AS extraComponents,
              description, description_html AS descriptionHtml
            FROM dnd_spell
            ORDER BY id
          `)
          .all();
        assert.deepEqual(spells, [
          {
            id: 7,
            name: "Existing Spell",
            slug: "existing-spell",
            extraComponents: null,
            description: "Original text.",
            descriptionHtml: "<p>Original text.</p>",
          },
        ]);
        assert.deepEqual(
          db
            .prepare("SELECT spell_id AS spellId, name FROM derived_spell_names")
            .all(),
          [{ spellId: 999, name: "pre-rebuild marker" }],
        );
        assert.equal(
          db
            .prepare(
              "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'trigger' AND name = ?",
            )
            .pluck()
            .get("derived_spell_names_after_insert"),
          0,
        );
      } finally {
        db.close();
      }
    },
  },
];

function isSameOrChild(root: string, candidate: string) {
  return candidate === root || candidate.startsWith(`${root}/`);
}

for (const test of tests) {
  test.run();
  console.log(`ok - ${test.name}`);
}

console.log(`Portable data-tools tests OK (${tests.length})`);
