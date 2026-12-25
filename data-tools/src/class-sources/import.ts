import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type Database from "better-sqlite3";

export const closeoutRevision = "d21381f9074994129c3d0a6f90499bf9a378e32d";
export const closeoutAcceptance = "https://github.com/FrankHZ/dnd3.5-spellbook/issues/781";

export const indexedRevision = "02d5dabfe13bc3b766abe0c113d7818cf459a9b7";
export const indexedAcceptance = "https://github.com/FrankHZ/dnd3.5-spellbook/issues/823";

export function readFixedInput<T>(dataRoot: string, file: string, revision: string, workingFile = file): T {
  const committed = execFileSync("git", [
    "-C",
    dataRoot,
    "show",
    `${revision}:${file}`,
  ]);
  // Git's Windows checkout may use CRLF; acceptance still binds the Git text.
  assert.equal(
    fs.readFileSync(path.join(dataRoot, workingFile), "utf8").replace(/\r\n/g, "\n"),
    committed.toString("utf8").replace(/\r\n/g, "\n"),
    `Changed accepted input: ${file}`,
  );
  return JSON.parse(committed.toString("utf8")) as T;
}

export const previousClassSourceRevision =
  "efe2083c0f5049aabce561517f3f02b9901ba07b";
export const acceptedClassSourceRevision =
  "c9d87c0395db76b9596fba9648566fd79a4eacf3";
export const classSourceEvidenceRevision =
  "3df7edb72b19a57fb9e4a7c897ebf4745bd03465";
const chmRevision = "7aed6890d88a6472f5fe9a857050a3823bdbf8ca";
const acceptance =
  "https://github.com/FrankHZ/dnd3.5-spellbook/issues/632#issuecomment-6217702823";
const promotions = new Map([
  ["109:860:974", "class-entry"],
  ["109:863:977", "class-entry"],
  ["109:865:979", "class-entry"],
  ["75:18:76", "reprint"],
  ["75:16:79", "reprint"],
]);
export const classSourceScope =
  "website-eligible-dnd35-69-classes-84-version-leads";
export type ClassSourceRow = {
  variantId: number;
  classId: number;
  rulebookId: number;
  name: string;
  slug: string;
  prestige: number;
  listKind: string;
  disposition: string;
  relation: string | null;
  evidenceJson: string;
};
type StoredHandoff = {
  readonly previous?: StoredHandoff;
  readonly revision: string;
  readonly sourceRevision: string;
  readonly rows: readonly Readonly<ClassSourceRow>[];
};
export type ClassSourceHandoff = StoredHandoff & {
  readonly previous: StoredHandoff;
};
// A revision label alone cannot authorize arbitrary caller-supplied rows. Only
// this loader can mint an immutable handoff after fixed Git/identity validation.
const authenticated = new WeakSet<ClassSourceHandoff>();
type SourceRow = {
  id: number;
  character_class_id: number;
  rulebook_id: number;
  page: number | null;
  key: string;
  className: string;
  edition: string;
  sourceRevision: string;
  proposal?: { relation: string };
};
type SourceClass = {
  id: number;
  name: string;
  slug: string;
  prestige: number;
  listKind: string;
  versionKeys: string[];
  supportedVersionKeys: string[];
  excludedVersionKeys: string[];
  uncertainVersionKeys: string[];
};

/** Preserve the exact #632 predecessor including its original evidence encoding. */
function loadPublisherInputs(dataRoot: string, rules: Database.Database) {
  assert(
    rules.readonly,
    "Accepted handoff validation requires readonly rules access",
  );
  const read = <T>(file: string, revision = previousClassSourceRevision) =>
    readFixedInput<T>(dataRoot, file, revision);
  const meta = read<{
    sourceRevision: string;
    counts: { classesInvestigated: number; versionsInvestigated: number };
  }>("class-sources/issue-619/final-handoff.json");
  const classes = read<SourceClass[]>("class-sources/issue-619/final-classes.json");
  assert.equal(meta.sourceRevision, chmRevision);
  assert.equal(classes.length, 69);
  assert.equal(meta.counts.classesInvestigated, 69);
  assert.equal(meta.counts.versionsInvestigated, 84);
  const byClass = new Map(classes.map((row) => [row.id, row]));
  assert.equal(byClass.size, 69);
  const groups = [
    ["supported", "final-supported-relationships", 64, "supportedVersionKeys"],
    ["excluded", "final-excluded-relationships", 11, "excludedVersionKeys"],
    ["source-uncertain", "final-source-uncertain", 9, "uncertainVersionKeys"],
  ] as const;
  const rows: ClassSourceRow[] = [];
  const seen = new Set<string>();
  const variant =
    rules.prepare(`SELECT v.id, v.character_class_id, v.rulebook_id, v.page,
    c.name AS className, c.slug, c.prestige, e.system AS edition FROM dnd_characterclassvariant v
    JOIN dnd_characterclass c ON c.id=v.character_class_id
    JOIN dnd_rulebook b ON b.id=v.rulebook_id JOIN dnd_dndedition e ON e.id=b.dnd_edition_id WHERE v.id=?`);
  for (const [disposition, file, count, classKeys] of groups) {
    const sources = read<SourceRow[]>(`class-sources/issue-619/${file}.json`);
    assert.equal(sources.length, count);
    for (const source of sources) {
      const owner = byClass.get(source.character_class_id);
      assert(
        owner && owner[classKeys].includes(source.key),
        "Missing class disposition binding",
      );
      assert.equal(
        source.key,
        `${source.rulebook_id}:${source.character_class_id}:${source.id}`,
      );
      assert(!seen.has(source.key), "Duplicate version key");
      seen.add(source.key);
      assert.equal(source.sourceRevision, meta.sourceRevision);
      assert.equal(source.edition, "DnD 3.5");
      const current = variant.get(source.id) as
        (SourceRow & { slug: string; prestige: number }) | undefined;
      assert(current, "Missing live class version");
      for (const field of [
        "id",
        "character_class_id",
        "rulebook_id",
        "page",
        "className",
        "edition",
      ] as const)
        assert.equal(
          current[field],
          source[field],
          `Stale version ${source.key}: ${field}`,
        );
      assert.equal(current.className, owner.name);
      assert.equal(current.slug, owner.slug);
      assert.equal(current.prestige, owner.prestige);
      assert(["spells", "maneuvers", "infusions"].includes(owner.listKind));
      const relation =
        disposition === "supported" ? source.proposal?.relation : null;
      assert(
        disposition !== "supported" ||
          relation === "class-entry" ||
          relation === "variant",
      );
      rows.push({
        variantId: source.id,
        classId: owner.id,
        rulebookId: source.rulebook_id,
        name: owner.name,
        slug: owner.slug,
        prestige: owner.prestige,
        listKind: owner.listKind,
        disposition,
        relation: relation ?? null,
        evidenceJson: JSON.stringify(source),
      });
    }
  }
  assert.deepEqual(
    [...seen].sort(),
    classes.flatMap((row) => row.versionKeys).sort(),
  );
  const currentKeys = rules
    .prepare(
      `SELECT v.rulebook_id || ':' || v.character_class_id || ':' || v.id AS key
    FROM dnd_characterclassvariant v JOIN dnd_rulebook b ON b.id=v.rulebook_id
    JOIN dnd_dndedition e ON e.id=b.dnd_edition_id
    WHERE e.system='DnD 3.5' AND v.character_class_id IN (${classes.map(() => "?").join(",")})`,
    )
    .all(...classes.map((row) => row.id)) as { key: string }[];
  assert.deepEqual(
    currentKeys.map((row) => row.key).sort(),
    [...seen].sort(),
    "Frozen candidate versions changed",
  );
  const previous: StoredHandoff = Object.freeze({
    revision: previousClassSourceRevision,
    sourceRevision: meta.sourceRevision,
    rows: Object.freeze(
      rows.sort((a, b) => a.variantId - b.variantId).map((row) => Object.freeze(row)),
    ),
  });
  type Decision = Omit<SourceRow, "sourceRevision"> & {
    proposedStatus: string;
    relation: string;
    evidenceLocators: string[];
    priorAuthoritativeEvidence: unknown;
    editionSourceId?: string;
  };
  type Delta = {
    baselineCommit: string;
    evidenceCommit: string;
    priorChmRevision: string;
    rows: Decision[];
  };
  const decisions = read<Delta>(
    "class-sources/issue-632/proposed-dispositions.json",
    acceptedClassSourceRevision,
  );
  const delta = read<Delta>(
    "class-sources/issue-632/proposed-support-delta.json",
    acceptedClassSourceRevision,
  );
  for (const input of [decisions, delta]) {
    assert.equal(input.baselineCommit, previousClassSourceRevision);
    assert.equal(input.evidenceCommit, classSourceEvidenceRevision);
    assert.equal(input.priorChmRevision, chmRevision);
  }
  const uncertain = previous.rows.filter(
    (row) => row.disposition === "source-uncertain",
  );
  assert.deepEqual(
    decisions.rows.map((row) => row.key).sort(),
    uncertain.map((row) => `${row.rulebookId}:${row.classId}:${row.variantId}`).sort(),
  );
  assert.deepEqual(
    delta.rows,
    decisions.rows.filter((row) => row.proposedStatus === "supported"),
  );
  assert.deepEqual(
    delta.rows.map((row) => row.key).sort(),
    [...promotions.keys()].sort(),
  );
  type CatalogSource = { id: string; locators?: { id: string }[] };
  const sources = read<CatalogSource[]>(
    "class-sources/issue-632/sources.json",
    classSourceEvidenceRevision,
  );
  const upgraded = new Map<number, ClassSourceRow>();
  for (const decision of decisions.rows) {
    const prior = uncertain.find((row) => row.variantId === decision.id);
    assert(prior, "Delta version not in previous uncertainty set");
    const old = JSON.parse(prior.evidenceJson) as SourceRow & {
      authoritativeEvidence: unknown;
    };
    for (const field of [
      "key", "id", "character_class_id", "rulebook_id", "page", "className", "edition",
    ] as const)
      assert.deepEqual(
        decision[field], old[field], `Delta identity changed: ${field}`,
      );
    assert.deepEqual(
      decision.priorAuthoritativeEvidence, old.authoritativeEvidence,
    );
    if (!promotions.has(decision.key)) {
      assert.equal(decision.proposedStatus, "unknown");
      continue;
    }
    assert.equal(decision.proposedStatus, "supported");
    assert.equal(decision.relation, promotions.get(decision.key));
    assert(decision.evidenceLocators.length > 0);
    for (const locator of decision.evidenceLocators)
      assert(
        sources.some((source) => source.locators?.some((entry) => entry.id === locator)),
        "Unknown external locator",
      );
    const selectedSources = sources.filter(
      (source) => source.id === decision.editionSourceId ||
        source.locators?.some((entry) => decision.evidenceLocators.includes(entry.id)),
    );
    upgraded.set(prior.variantId, {
      ...prior,
      disposition: "supported",
      relation: decision.relation,
      evidenceJson: JSON.stringify({
        authority: "accepted-external-publisher-evidence",
        acceptance,
        decisionRevision: acceptedClassSourceRevision,
        evidenceRevision: classSourceEvidenceRevision,
        previous: old,
        decision,
        sources: selectedSources,
      }),
    });
  }
  const nextRows = previous.rows.map((row) => upgraded.get(row.variantId) ?? row);
  assert.equal(nextRows.filter((row) => row.disposition === "supported").length, 69);
  assert.equal(
    new Set(nextRows.filter((row) => row.disposition === "supported").map((row) => row.classId)).size,
    65,
  );
  const handoff: ClassSourceHandoff = Object.freeze({
    revision: acceptedClassSourceRevision,
    // Import metadata names both authorities. External evidence is never labeled CHM.
    sourceRevision: JSON.stringify({
      chm: chmRevision, externalPublisher: classSourceEvidenceRevision, acceptance,
    }),
    previous,
    rows: Object.freeze(nextRows.map((row) => Object.freeze(row))),
  });
  authenticated.add(handoff);
  return { handoff, decisions, sources };
}

export function loadAcceptedClassSources(dataRoot: string, rules: Database.Database) {
  return loadPublisherInputs(dataRoot, rules).handoff;
}

/** #781 accepts publication identity only. Preserve both earlier evidence layers. */
export function loadClassSourceCloseout(
  dataRoot: string,
  rules: Database.Database,
): ClassSourceHandoff & { readonly previous: ClassSourceHandoff } {
  const { handoff: previous, decisions: prior, sources: catalog } = loadPublisherInputs(dataRoot, rules);
  const input = readFixedInput<{
    acceptance: string;
    baselineCommit: string;
    evidenceCommit: string;
    scope: string;
    rows: { key: string; page: number; name: string; sourceIds: string[]; basis: string }[];
  }>(dataRoot, "class-sources/issue-781/decisions.json", closeoutRevision);
  assert.equal(input.acceptance, closeoutAcceptance);
  assert.equal(input.baselineCommit, previous.revision);
  assert.equal(input.evidenceCommit, classSourceEvidenceRevision);
  assert.deepEqual(input.rows.map((row) => row.key).sort(),
    ["109:861:975", "109:864:978", "22:462:669", "98:37:26"]);
  const rows = previous.rows.map((row) => {
    if (row.disposition !== "source-uncertain") return row;
    const key = `${row.rulebookId}:${row.classId}:${row.variantId}`;
    const decision = input.rows.find((item) => item.key === key);
    const investigation = prior.rows.find((item) => item.key === key);
    assert(decision && investigation?.proposedStatus === "unknown", "Missing closeout binding");
    const old = JSON.parse(row.evidenceJson) as SourceRow;
    assert.equal(decision.name, row.name);
    assert.equal(decision.page, old.page);
    assert(decision.basis.trim() && decision.sourceIds.length);
    const sources = decision.sourceIds.map((id) => {
      const source = catalog.find((item) => item.id === id);
      assert(source, "Unknown closeout evidence source");
      return source;
    });
    return Object.freeze({
      ...row, disposition: "supported", relation: "class-entry",
      evidenceJson: JSON.stringify({
        authority: "user-accepted-publication-identity", acceptance: input.acceptance,
        scope: input.scope, decisionRevision: closeoutRevision,
        evidenceRevision: input.evidenceCommit, previous: old,
        investigationRevision: previous.revision, investigation, decision, sources,
      }),
    });
  });
  const supported = rows.filter((row) => row.disposition === "supported");
  assert.equal(supported.length, 73);
  assert.equal(new Set(supported.map((row) => row.classId)).size, 69);
  const handoff = Object.freeze({
    revision: closeoutRevision, previous,
    sourceRevision: JSON.stringify({
      ...JSON.parse(previous.sourceRevision), userDecision: closeoutAcceptance,
    }),
    rows: Object.freeze(rows),
  });
  authenticated.add(handoff);
  return handoff;
}

/** Bind each remaining indexed class to its sole variant across both editions. */
export function loadIndexedClassSources(dataRoot: string, rules: Database.Database) {
  const previous = loadClassSourceCloseout(dataRoot, rules);
  const input = readFixedInput<{
    acceptance: string;
    baselineCommit: string;
    chmRevision: string;
    scope: string;
    rows: {
      key: string; name: string; slug: string; prestige: number; page: number;
      publication: string; editionName: string; edition: string;
      basis: string; directory: string; review: string;
    }[];
  }>(dataRoot, "class-sources/issue-823/decisions.json", indexedRevision);
  assert.equal(input.acceptance, indexedAcceptance);
  assert.equal(input.baselineCommit, previous.revision);
  assert.equal(input.chmRevision, chmRevision);
  assert(input.scope.trim());
  assert.deepEqual(input.rows.map((row) => row.key).sort(), [
    "19:461:515", "33:778:887", "33:779:888", "33:781:890", "33:784:893",
    "33:785:894", "37:124:163", "37:132:171", "47:725:819", "54:164:203",
    "94:466:523", "96:68:85", "96:69:87",
  ]);
  const variants = rules.prepare(`SELECT v.rulebook_id || ':' || c.id || ':' || v.id AS key,
    c.name, c.slug, c.prestige, v.page, b.name AS publication,
    e.name AS editionName, e.system AS edition
    FROM dnd_characterclassvariant v JOIN dnd_characterclass c ON c.id=v.character_class_id
    LEFT JOIN dnd_rulebook b ON b.id=v.rulebook_id
    LEFT JOIN dnd_dndedition e ON e.id=b.dnd_edition_id WHERE v.character_class_id=?`);
  const rows = [...previous.rows];
  for (const decision of input.rows) {
    const { basis, directory, review, ...identity } = decision;
    const [rulebookId, classId, variantId] = decision.key.split(":").map(Number) as [number, number, number];
    assert.deepEqual(variants.all(classId), [identity], `Stale or ambiguous variant ${decision.key}`);
    assert.equal(identity.edition, variantId === 203 ? "DnD 3.5" : "DnD 3.0");
    assert.equal(identity.prestige, rulebookId === 96 ? 0 : 1);
    assert.equal(basis, variantId === 203 ? "chm-entry" : "rules-variant");
    assert(/^Contents[.]hhc:[1-9][0-9]*$/.test(directory) && review.trim());
    rows.push(Object.freeze({
      variantId, classId, rulebookId, name: identity.name, slug: identity.slug,
      prestige: identity.prestige, listKind: "spells", disposition: "supported",
      relation: "class-entry", evidenceJson: JSON.stringify({
        authority: "user-accepted-publication-identity", acceptance: input.acceptance,
        decisionRevision: indexedRevision, scope: input.scope, chmRevision, decision,
      }),
    }));
  }
  const supported = rows.filter((row) => row.disposition === "supported");
  const ids = new Set(supported.map((row) => row.classId));
  assert.equal(supported.length, 86);
  assert.equal(ids.size, 82);
  assert.deepEqual(new Set(rules.prepare("SELECT DISTINCT class_id FROM idx_spell_class_level")
    .pluck().all()), ids, "Indexed class coverage changed");
  const handoff = Object.freeze({
    revision: indexedRevision, previous,
    sourceRevision: JSON.stringify({
      ...JSON.parse(previous.sourceRevision), indexedClassDecision: indexedAcceptance,
    }),
    rows: Object.freeze(rows.sort((a, b) => a.variantId - b.variantId)),
  });
  authenticated.add(handoff);
  return handoff;
}

function scopeOf(handoff: StoredHandoff) {
  return handoff.revision === indexedRevision
    ? "indexed-dnd30-dnd35-82-classes-97-version-leads" : classSourceScope;
}

/** Owns only the fixed mapping overlay and its acceptance metadata. */
export function importClassSources(
  db: Database.Database,
  handoff: ClassSourceHandoff,
  apply = false,
) {
  assert(
    [acceptedClassSourceRevision, closeoutRevision, indexedRevision].includes(handoff.revision),
    "Unaccepted handoff revision; downgrade forbidden",
  );
  assert(
    authenticated.has(handoff), "Require the authenticated immutable handoff loader",
  );
  const inspect = (): StoredHandoff | undefined => {
    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('ClassSourceImport','ClassSourceMapping')",
    ).all();
    assert(tables.length === 0 || tables.length === 2, "Partial class-source schema");
    if (!tables.length) {
      assert(!apply, "Apply requires the maintained content migration first");
      return undefined;
    }
    const imports = db.prepare("SELECT * FROM ClassSourceImport").all();
    const rows = db.prepare("SELECT * FROM ClassSourceMapping ORDER BY variantId").all();
    if (!imports.length) {
      assert.equal(rows.length, 0, "Unbound source rows");
      return undefined;
    }
    const revision = (imports[0] as { handoffRevision: string }).handoffRevision;
    let expected: StoredHandoff | undefined = handoff;
    while (expected && expected.revision !== revision) expected = expected.previous;
    assert(expected, "Existing handoff metadata differs");
    assert.deepEqual(imports, [{
      id: 1, handoffRevision: expected.revision,
      sourceRevision: expected.sourceRevision, scope: scopeOf(expected),
    }], "Existing handoff metadata differs");
    assert.deepEqual(rows, expected.rows, "Persisted class-source state differs");
    return expected;
  };
  const before = inspect();
  if (apply && before !== handoff) {
    assert(!db.inTransaction, "Importer owns its transaction");
    db.transaction(() => {
      assert.equal(inspect(), before, "Source state changed before write");
      const total = () => db.prepare("SELECT total_changes()").pluck().get() as number;
      const start = total();
      const existing = new Map(before?.rows.map((row) => [row.variantId, row]));
      const columns =
        "variantId classId rulebookId name slug prestige listKind disposition relation evidenceJson".split(" ");
      const insert = db.prepare(
        `INSERT INTO ClassSourceMapping (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")})`,
      );
      const update = db.prepare(
        "UPDATE ClassSourceMapping SET disposition=?, relation=?, evidenceJson=? WHERE variantId=?",
      );
      let changedRows = 0;
      for (const row of handoff.rows) {
        const old = existing.get(row.variantId);
        if (!old) {
          assert.equal(insert.run(...columns.map((key) => row[key as keyof ClassSourceRow])).changes, 1);
        } else if (old.disposition !== row.disposition) {
          assert.equal(update.run(row.disposition, row.relation, row.evidenceJson, row.variantId).changes, 1);
        } else continue;
        changedRows++;
      }
      db.prepare(before
        ? "UPDATE ClassSourceImport SET handoffRevision=?, sourceRevision=?, scope=? WHERE id=1"
        : "INSERT INTO ClassSourceImport VALUES (1,?,?,?)"
      ).run(handoff.revision, handoff.sourceRevision, scopeOf(handoff));
      if (handoff.revision !== acceptedClassSourceRevision)
        assert.equal(total() - start, changedRows + 1, "Unexpected mapping side effects");
      assert.equal(inspect(), handoff);
    }).immediate();
    return { state: "after", changed: true, wouldChange: false, rows: handoff.rows.length };
  }
  return {
    state: before === handoff ? "after" : "before",
    predecessor: !before ? "empty" : before === handoff ? "after"
      : before === handoff.previous ? "previous"
      : before.revision === previousClassSourceRevision ? "original" : "publisher",
    changed: false, wouldChange: before !== handoff, rows: handoff.rows.length,
  };
}
