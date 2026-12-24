import assert from "node:assert/strict";
import childProcess from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";

// Definition pairs only. https://github.com/FrankHZ/dnd3.5-spellbook/issues/783#issuecomment-8040847480
export const firstRevision = "4fe6e7bfa7b6f9ac872186e929610c7874130bf2";
// https://github.com/FrankHZ/dnd3.5-spellbook/issues/802#issuecomment-8046652856
export const definitionRevision = "461fee58725510e731c3574e9507631c7a7a00ed";
// https://github.com/FrankHZ/dnd3.5-spellbook/issues/804#issuecomment-8046744263
export const reprintRevision = "0a2a26bdfbb45d0464bc3bce571ebf50a02f46f8";
// https://github.com/FrankHZ/dnd3.5-spellbook/issues/806#issuecomment-8047231766
export const issue806Revision = "44efbc9c840fff912e0377c48b3fdfd7839045f6";
// https://github.com/FrankHZ/dnd3.5-spellbook/issues/807#issuecomment-8047206854
export const issue807Revision = "5f26d450d4ef30483dd148eec031c6f5f1ff2063";
// https://github.com/FrankHZ/dnd3.5-spellbook/issues/808#issuecomment-8047244795
export const issue808Revision = "58b976ca9910608cba5a6e241e4fea26515edf5f";
const secondRevision = [
  firstRevision,
  definitionRevision,
  reprintRevision,
].join("+");

export const domainRevision = [
  secondRevision,
  issue806Revision,
  issue807Revision,
  issue808Revision,
].join("+");

type Pair = {
  rulebookId: number;
  domainId: number;
  name: string;
  slug: string;
};
type Book = {
  rulebookId: number;
  name: string;
  slug: string;
  editionId: number;
};

function byPair(a: Pair, b: Pair) {
  return a.rulebookId - b.rulebookId || a.domainId - b.domainId;
}

function candidate(dataRoot: string, issue: number, revision: string) {
  const file = `domain-sources/issue-${issue}/candidate.json`;
  const committed = childProcess
    .execFileSync("git", [
      "--no-replace-objects",
      "-C",
      dataRoot,
      "show",
      `${revision}:${file}`,
    ])
    .toString("utf8");
  assert.equal(
    fs.readFileSync(path.join(dataRoot, file), "utf8").replace(/\r\n/g, "\n"),
    committed.replace(/\r\n/g, "\n"),
    "Changed domain input",
  );
  const input: {
    schemaVersion: number;
    status: string;
    books: Book[];
    rows: Pair[];
  } = JSON.parse(committed);
  assert.equal(input.schemaVersion, 1);
  assert.equal(input.status, "candidate");
  const ids = new Set(input.books.map((b) => b.rulebookId));
  assert.equal(ids.size, input.books.length, "Duplicate book");
  for (const row of input.rows) assert(ids.has(row.rulebookId), "Unbound book");
  return input;
}

// Keep the fixed Git lookup and the write in one operation. No caller-supplied
// rows, revision labels or spell publication IDs can grant source authority.
export function importDomainSources(
  dataRoot: string,
  rules: Database.Database,
  content: Database.Database,
  apply = false,
) {
  assert(rules.readonly, "Readonly rules required");
  const first = candidate(dataRoot, 783, firstRevision);
  const definitions = candidate(dataRoot, 802, definitionRevision);
  const reprints = candidate(dataRoot, 804, reprintRevision);
  assert.deepEqual(
    first.books.map((b) => b.rulebookId),
    [6, 86],
  );
  assert.equal(first.rows.length, 97);
  assert.equal(first.rows.filter((r) => r.rulebookId === 6).length, 22);
  assert.equal(first.rows.filter((r) => r.rulebookId === 86).length, 75);
  const original = new Set(first.rows.map((r) => r.domainId));
  assert.equal(original.size, 97, "Unexpected overlap in first batch");
  assert.equal(definitions.rows.length, 18);
  const added = new Set(definitions.rows.map((r) => r.domainId));
  assert.equal(added.size, 17, "Unexpected new domain count");
  for (const id of added) assert(!original.has(id), "Expected new domain");

  assert.equal(reprints.rows.length, 31);
  for (const { domainId } of reprints.rows)
    assert(original.has(domainId), "Expected first-batch domain for reprint");

  const third = [
    candidate(dataRoot, 806, issue806Revision),
    candidate(dataRoot, 807, issue807Revision),
    candidate(dataRoot, 808, issue808Revision),
  ];
  assert.deepEqual(
    third.map((input) => input.rows.length),
    [10, 7, 5],
  );
  const latest = third.flatMap((input) => input.rows);
  const newIds = new Set(latest.map((r) => r.domainId));
  assert.equal(newIds.size, 20, "Unexpected third-batch domain count");
  for (const id of newIds)
    assert(!original.has(id) && !added.has(id), "Expected third-batch domain");

  const books = [
    ...first.books,
    ...definitions.books,
    ...reprints.books,
    ...third.flatMap((input) => input.books),
  ];
  const extra = [...definitions.rows, ...reprints.rows];
  const secondRows = [...first.rows, ...extra].sort(byPair);
  const rows = [...secondRows, ...latest].sort(byPair);
  assert.equal(
    new Set(rows.map((r) => `${r.rulebookId}:${r.domainId}`)).size,
    rows.length,
    "Duplicate domain pair",
  );
  assert.equal(
    new Set(secondRows.map((r) => r.rulebookId)).size,
    14,
    "Unexpected second-batch book count",
  );
  assert.equal(
    new Set(rows.map((r) => r.rulebookId)).size,
    22,
    "Unexpected book count",
  );
  const book = rules.prepare(
    `SELECT b.id AS rulebookId, b.name, b.slug, b.dnd_edition_id AS editionId
     FROM dnd_rulebook b JOIN dnd_dndedition e ON e.id=b.dnd_edition_id
     WHERE b.id=? AND e.system='DnD 3.5'`,
  );
  for (const expected of books)
    assert.deepEqual(
      book.get(expected.rulebookId),
      expected,
      "Rulebook identity changed",
    );

  const domain = rules.prepare(
    "SELECT id AS domainId, name, slug FROM dnd_domain WHERE id=?",
  );
  for (const { rulebookId, ...identity } of rows)
    assert.deepEqual(
      domain.get(identity.domainId),
      identity,
      "Domain identity changed",
    );

  const previous = {
    id: 1,
    handoffRevision: firstRevision,
    pairCount: first.rows.length,
  };
  const second = {
    id: 1,
    handoffRevision: secondRevision,
    pairCount: secondRows.length,
  };
  const marker = {
    id: 1,
    handoffRevision: domainRevision,
    pairCount: rows.length,
  };
  const inspect = () => {
    assert(
      content.prepare("SELECT 1 FROM SpellContent LIMIT 1").get(),
      "Populated content required",
    );
    const contentBook = content.prepare(
      "SELECT legacyRulebookId AS rulebookId, name, slug, editionId FROM RulebookContent WHERE legacyRulebookId=?",
    );
    for (const expected of books)
      assert.deepEqual(
        contentBook.get(expected.rulebookId),
        expected,
        "Content book changed",
      );
    const owners = content.prepare(
      "SELECT DISTINCT ownerName AS name, ownerSlug AS slug FROM SpellListEntry WHERE listType='domain' AND ownerLegacyId=?",
    );
    for (const { domainId, name, slug } of rows)
      assert.deepEqual(
        owners.all(domainId),
        [{ name, slug }],
        "Content owner changed",
      );

    const tables = content
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('DomainSourceImport','DomainSourceMapping')",
      )
      .all();
    if (!tables.length && !apply) return "unmigrated";
    assert.equal(tables.length, 2, "Complete domain migration required");
    const imports = content.prepare("SELECT * FROM DomainSourceImport").all();
    const saved = content
      .prepare(
        "SELECT * FROM DomainSourceMapping ORDER BY rulebookId, domainId",
      )
      .all();
    if (!imports.length && !saved.length) return "empty";
    const revision = (imports[0] as typeof marker | undefined)?.handoffRevision;
    if (revision === firstRevision) {
      assert.deepEqual(imports, [previous], "Unexpected first import");
      assert.deepEqual(saved, first.rows, "First mappings differ");
      return "previous";
    }
    if (revision === secondRevision) {
      assert.deepEqual(imports, [second], "Unexpected second import");
      assert.deepEqual(saved, secondRows, "Second mappings differ");
      return "second";
    }
    assert.deepEqual(imports, [marker], "Unexpected domain import");
    assert.deepEqual(saved, rows, "Domain mappings differ");
    return "installed";
  };

  const state = inspect();
  if (!apply || state === "installed")
    return { state, changed: false, ...marker };
  assert(!content.inTransaction, "Importer owns its transaction");
  content
    .transaction(() => {
      assert.equal(inspect(), state, "Domain state changed before write");
      const total = () =>
        content.prepare("SELECT total_changes()").pluck().get() as number;
      const start = total();
      const pending =
        state === "second"
          ? latest
          : state === "previous"
            ? [...extra, ...latest]
            : rows;
      const insert = content.prepare(
        "INSERT INTO DomainSourceMapping (rulebookId,domainId,name,slug) VALUES (@rulebookId,@domainId,@name,@slug)",
      );
      for (const row of pending) insert.run(row);
      content
        .prepare(
          state !== "empty"
            ? "UPDATE DomainSourceImport SET handoffRevision=@handoffRevision,pairCount=@pairCount WHERE id=@id"
            : "INSERT INTO DomainSourceImport (id,handoffRevision,pairCount) VALUES (@id,@handoffRevision,@pairCount)",
        )
        .run(marker);
      assert.equal(
        total() - start,
        pending.length + 1,
        "Unexpected mapping side effects",
      );
      assert.equal(inspect(), "installed");
    })
    .immediate();
  return { state: "installed", changed: true, ...marker };
}
