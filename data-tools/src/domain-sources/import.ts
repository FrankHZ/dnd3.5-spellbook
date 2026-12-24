import assert from "node:assert/strict";
import childProcess from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";

// Definition pairs only. https://github.com/FrankHZ/dnd3.5-spellbook/issues/783#issuecomment-8040847480
export const domainRevision = "4fe6e7bfa7b6f9ac872186e929610c7874130bf2";
const file = "domain-sources/issue-783/candidate.json";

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

// Keep the fixed Git lookup and the write in one operation. No caller-supplied
// rows, revision labels or spell publication IDs can grant source authority.
export function importDomainSources(
  dataRoot: string,
  rules: Database.Database,
  content: Database.Database,
  apply = false,
) {
  assert(rules.readonly, "Readonly rules required");
  const committed = childProcess
    .execFileSync("git", ["-C", dataRoot, "show", `${domainRevision}:${file}`])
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
  assert.deepEqual(
    input.books.map((b) => b.rulebookId),
    [6, 86],
  );
  const book = rules.prepare(
    "SELECT id AS rulebookId, name, slug, dnd_edition_id AS editionId FROM dnd_rulebook WHERE id=?",
  );
  for (const expected of input.books)
    assert.deepEqual(
      book.get(expected.rulebookId),
      expected,
      "Rulebook identity changed",
    );

  const rows = input.rows;
  assert.equal(rows.length, 97);
  assert.equal(rows.filter((r) => r.rulebookId === 6).length, 22);
  assert.equal(rows.filter((r) => r.rulebookId === 86).length, 75);
  assert.equal(
    new Set(rows.map((r) => r.domainId)).size,
    97,
    "Unexpected overlap in first batch",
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
      assert.equal(inspect(), "empty");
      const insert = content.prepare(
        "INSERT INTO DomainSourceMapping (rulebookId,domainId,name,slug) VALUES (@rulebookId,@domainId,@name,@slug)",
      );
      for (const row of rows) insert.run(row);
      content
        .prepare(
          "INSERT INTO DomainSourceImport (id,handoffRevision,pairCount) VALUES (@id,@handoffRevision,@pairCount)",
        )
        .run(marker);
      assert.equal(inspect(), "installed");
    })
    .immediate();
  return { state: "installed", changed: true, ...marker };
}
