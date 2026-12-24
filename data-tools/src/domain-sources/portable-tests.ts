import assert from "node:assert/strict";
import childProcess from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { repoRoot } from "../shared/env";
import {
  firstRevision,
  definitionRevision,
  reprintRevision,
  issue806Revision,
  issue807Revision,
  issue808Revision,
  domainRevision,
  importDomainSources,
} from "./import";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "domain-import-"));
const file = (issue: number) => `domain-sources/issue-${issue}/candidate.json`;
const local = (issue: number) => path.join(root, file(issue));
const book = (rulebookId: number) => ({
  rulebookId,
  name: "Synthetic " + rulebookId,
  slug: "book-" + rulebookId,
  editionId: 1,
});
const pair = (rulebookId: number, domainId: number) => ({
  rulebookId,
  domainId,
  name: "Synthetic",
  slug: "owner-" + domainId,
});
const books = [6, 86].map(book);
const rows = Array.from({ length: 97 }, (_, i) =>
  pair(i < 22 ? 6 : 86, 200 + i),
);
const extra = Array.from({ length: 17 }, (_, i) => pair(41 + (i % 7), 400 + i));
extra.push(pair(40, 400));
const first = { schemaVersion: 1, status: "candidate", books, rows };
const definitions = {
  ...first,
  books: Array.from({ length: 8 }, (_, i) => book(40 + i)),
  rows: extra,
};
const reprints = {
  ...first,
  books: Array.from({ length: 8 }, (_, i) => book(44 + i)),
  rows: Array.from({ length: 31 }, (_, i) => pair(44 + (i % 8), 200 + i)),
};
// Two new identities each have a second definition. Include books from the
// preceding batch so an upgrade cannot infer pending rows from book IDs.
const additions = (start: number, ids: number[]) => ({
  ...first,
  books: [...new Set(ids)].map(book),
  rows: ids.map((id, i) => pair(id, start + i)),
});
const group806 = additions(500, [45, 46, 47, 48, 49, 52, 52, 53, 53]);
group806.rows.push(pair(52, 500));
const group807 = additions(509, [54, 54, 55, 55, 56, 56, 56]);
const group808 = additions(516, [45, 57, 58, 59]);
group808.rows.push(pair(59, 516));
const latest = [...group806.rows, ...group807.rows, ...group808.rows];
const inputs = [
  [783, firstRevision, first],
  [802, definitionRevision, definitions],
  [804, reprintRevision, reprints],
  [806, issue806Revision, group806],
  [807, issue807Revision, group807],
  [808, issue808Revision, group808],
] as const;
const rulesFile = path.join(root, "rules.sqlite");
let rules = new Database(rulesFile);
const db = new Database(path.join(root, "content.sqlite"));
const original = childProcess.execFileSync;
try {
  const save = () => {
    for (const [issue, , input] of inputs) {
      fs.mkdirSync(path.dirname(local(issue)), { recursive: true });
      fs.writeFileSync(local(issue), JSON.stringify(input));
    }
  };
  save();
  childProcess.execFileSync = ((cmd: string, args: string[]) => {
    assert.equal(cmd, "git");
    assert.deepEqual(args.slice(0, -1), [
      "--no-replace-objects",
      "-C",
      root,
      "show",
    ]);
    const match = inputs.find(
      ([issue, revision]) => args.at(-1) === revision + ":" + file(issue),
    );
    assert(match, "Unexpected Git input");
    return Buffer.from(JSON.stringify(match[2]));
  }) as typeof original;

  rules.exec(`CREATE TABLE dnd_rulebook(id,name,slug,dnd_edition_id);
    CREATE TABLE dnd_dndedition(id,system);
    INSERT INTO dnd_dndedition VALUES(1,'DnD 3.5'),(2,'DnD 3.0');
    CREATE TABLE dnd_domain(id,name,slug);`);
  db.exec(`CREATE TABLE SpellContent(id);
    INSERT INTO SpellContent VALUES(1);
    CREATE TABLE RulebookContent(legacyRulebookId,name,slug,editionId);
    CREATE TABLE SpellListEntry(listType,ownerLegacyId,ownerName,ownerSlug,rulebookId);
    CREATE TABLE ClassSourceMapping(id);
    INSERT INTO ClassSourceMapping VALUES(42);`);
  const bookIds = new Set(
    inputs.flatMap(([, , input]) => input.books.map((b) => b.rulebookId)),
  );
  assert.equal(bookIds.size, 22);
  for (const b of [...bookIds].map(book)) {
    rules
      .prepare("INSERT INTO dnd_rulebook VALUES (?,?,?,?)")
      .run(b.rulebookId, b.name, b.slug, b.editionId);
    db.prepare("INSERT INTO RulebookContent VALUES (?,?,?,?)").run(
      b.rulebookId,
      b.name,
      b.slug,
      b.editionId,
    );
  }
  // Even matching book records are insufficient when the edition belongs to 3.0.
  const oldBook = { ...book(60), editionId: 2 };
  rules
    .prepare("INSERT INTO dnd_rulebook VALUES (?,?,?,?)")
    .run(60, oldBook.name, oldBook.slug, 2);
  db.prepare("INSERT INTO RulebookContent VALUES (?,?,?,?)").run(
    60,
    oldBook.name,
    oldBook.slug,
    2,
  );
  const domains = new Map(
    [...rows, ...extra, ...latest].map((r) => [r.domainId, r]),
  );
  assert.equal(domains.size, 134);
  for (const r of domains.values()) {
    rules
      .prepare("INSERT INTO dnd_domain VALUES (?,?,?)")
      .run(r.domainId, r.name, r.slug);
    db.prepare("INSERT INTO SpellListEntry VALUES ('domain',?,?,?,106)").run(
      r.domainId,
      r.name,
      r.slug,
    );
  }
  const run = (apply = false) => importDomainSources(root, rules, db, apply);
  assert.throws(() => run(true), /Readonly/);
  rules.close();
  rules = new Database(rulesFile, { readonly: true });
  const grants = () => db.prepare("SELECT * FROM SpellListEntry").all();
  const before = grants();
  assert.equal(run().state, "unmigrated");
  assert.throws(() => run(true), /migration/);
  db.exec(
    fs.readFileSync(
      path.join(
        repoRoot(),
        "server/db/content/migrations/20261224000000_add_domain_sources/migration.sql",
      ),
      "utf8",
    ),
  );
  for (const [issue] of inputs) {
    fs.appendFileSync(local(issue), " ");
    assert.throws(() => run(true), /Changed domain input/);
    save();
  }
  group806.rows[1]!.domainId = 400;
  save();
  assert.throws(() => run(true), /Expected third-batch domain/);
  group806.rows[1]!.domainId = 501;
  group808.rows[4]!.rulebookId = 45;
  save();
  assert.throws(() => run(true), /Duplicate domain pair/);
  group808.rows[4]!.rulebookId = 59;
  definitions.books.push(oldBook);
  extra[17]!.rulebookId = 60;
  save();
  assert.throws(() => run(true), /Rulebook identity/);
  definitions.books.pop();
  extra[17]!.rulebookId = 41;
  save();
  assert.throws(() => run(true), /Duplicate domain pair/);
  extra[17]!.rulebookId = 40;
  extra[1]!.domainId = 200;
  save();
  assert.throws(() => run(true), /Expected new domain/);
  extra[1]!.domainId = 401;
  reprints.rows[0]!.domainId = 400;
  save();
  assert.throws(() => run(true), /Expected first-batch domain/);
  reprints.rows[0]!.domainId = 200;
  reprints.rows[0]!.rulebookId = 6;
  reprints.books.push(book(6));
  save();
  assert.throws(() => run(true), /Duplicate domain pair/);
  reprints.books.pop();
  reprints.rows[0]!.rulebookId = 44;
  rows[0]!.rulebookId = 106;
  save();
  assert.throws(() => run(true), assert.AssertionError);
  rows[0]!.rulebookId = 6;
  rows[0]!.domainId = 201;
  save();
  assert.throws(() => run(true), /overlap/);
  rows[0]!.domainId = 200;
  books[0]!.editionId = 2;
  save();
  assert.throws(() => run(true), /Rulebook identity/);
  books[0]!.editionId = 1;
  rows[0]!.slug = "stale";
  save();
  assert.throws(() => run(true), /Domain identity/);
  rows[0]!.slug = "owner-200";
  save();
  db.exec(
    "UPDATE SpellListEntry SET ownerSlug='stale' WHERE ownerLegacyId=200",
  );
  assert.throws(() => run(true), /Content owner/);
  db.exec(
    "UPDATE SpellListEntry SET ownerSlug='owner-200' WHERE ownerLegacyId=200",
  );
  db.exec("UPDATE RulebookContent SET editionId=2 WHERE legacyRulebookId=40");
  assert.throws(() => run(true), /Content book/);
  db.exec("UPDATE RulebookContent SET editionId=1 WHERE legacyRulebookId=40");
  assert.equal(run().state, "empty");
  db.exec(
    "CREATE TRIGGER fail BEFORE INSERT ON DomainSourceImport BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
  );
  assert.throws(() => run(true), /synthetic failure/);
  db.exec("DROP TRIGGER fail");
  assert.equal(run().state, "empty");
  const changes = () =>
    db.prepare("SELECT total_changes()").pluck().get() as number;
  const mappings = () =>
    db
      .prepare("SELECT * FROM DomainSourceMapping ORDER BY rulebookId,domainId")
      .all();
  const ordered = (input: typeof rows) =>
    input.sort(
      (a, b) => a.rulebookId - b.rulebookId || a.domainId - b.domainId,
    );
  const secondRows = ordered([...rows, ...extra, ...reprints.rows]);
  const expected = ordered([...secondRows, ...latest]);
  const secondRevision = [
    firstRevision,
    definitionRevision,
    reprintRevision,
  ].join("+");
  assert.equal(secondRows.length, 146);
  assert.equal(expected.length, 168);
  const initial = changes();
  assert.equal(run(true).changed, true);
  assert.equal(changes() - initial, 169);
  assert.deepEqual(mappings(), expected);
  assert.deepEqual(grants(), before);

  // Simulate the active predecessor, then try same-size drift and mixed states.
  db.exec("DELETE FROM DomainSourceMapping WHERE rulebookId NOT IN (6,86)");
  assert.throws(() => run(true), /mappings differ/);
  const marker = db.prepare(
    "UPDATE DomainSourceImport SET handoffRevision=?, pairCount=?",
  );
  marker.run(firstRevision, expected.length);
  assert.throws(() => run(true), /Unexpected first import/);
  marker.run(firstRevision, rows.length);
  assert.equal(run().state, "previous");
  db.exec("UPDATE DomainSourceMapping SET rulebookId=41 WHERE domainId=200");
  assert.throws(() => run(true), /First mappings differ/);
  db.exec("UPDATE DomainSourceMapping SET rulebookId=6 WHERE domainId=200");
  db.exec(
    "INSERT INTO DomainSourceMapping VALUES(40,400,'Synthetic','owner-400')",
  );
  assert.throws(() => run(true), /First mappings differ/);
  db.exec("DELETE FROM DomainSourceMapping WHERE domainId=400");
  db.exec(
    "CREATE TRIGGER surprise AFTER UPDATE ON DomainSourceImport BEGIN DELETE FROM SpellListEntry; END",
  );
  assert.throws(() => run(true), /side effects/);
  db.exec("DROP TRIGGER surprise");
  assert.deepEqual(mappings(), rows);
  assert.deepEqual(grants(), before);
  const start = changes();
  assert.equal(run().state, "previous");
  assert.equal(changes(), start);
  assert.deepEqual(run(true), {
    state: "installed",
    changed: true,
    id: 1,
    pairCount: expected.length,
    handoffRevision: inputs.map(([, revision]) => revision).join("+"),
  });
  assert.equal(changes() - start, 72);
  assert.deepEqual(mappings(), expected);

  // Only the exact 146-pair state may append the final 22 mappings.
  marker.run(secondRevision, secondRows.length);
  assert.throws(() => run(true), /Second mappings differ/);
  db.exec("DELETE FROM DomainSourceMapping WHERE domainId >= 500");
  marker.run(secondRevision, rows.length);
  assert.throws(() => run(true), /Unexpected second import/);
  marker.run(firstRevision, rows.length);
  assert.throws(() => run(true), /First mappings differ/);
  marker.run(
    [firstRevision, reprintRevision, definitionRevision].join("+"),
    146,
  );
  assert.throws(() => run(true), /Unexpected domain import/);
  marker.run(secondRevision, 146);
  db.exec(
    "UPDATE DomainSourceMapping SET rulebookId=42 WHERE domainId=400 AND rulebookId=40",
  );
  assert.throws(() => run(true), /Second mappings differ/);
  db.exec(
    "UPDATE DomainSourceMapping SET rulebookId=40 WHERE domainId=400 AND rulebookId=42",
  );
  db.exec(
    "CREATE TRIGGER failSecond BEFORE UPDATE ON DomainSourceImport BEGIN SELECT RAISE(ABORT,'second failure'); END",
  );
  assert.throws(() => run(true), /second failure/);
  db.exec("DROP TRIGGER failSecond");
  assert.deepEqual(mappings(), secondRows);
  const upgrade = changes();
  assert.equal(run().state, "second");
  assert.equal(changes(), upgrade);
  assert.equal(run(true).changed, true);
  assert.equal(changes() - upgrade, 23);
  assert.deepEqual(mappings(), expected);
  assert.deepEqual(db.prepare("SELECT * FROM ClassSourceMapping").all(), [
    { id: 42 },
  ]);
  const saved = changes();
  assert.equal(run(true).changed, false);
  assert.equal(run().state, "installed");
  assert.deepEqual(changes(), saved);
  assert.deepEqual(grants(), before);
  db.exec(
    "UPDATE DomainSourceMapping SET slug='drift' WHERE domainId=516 AND rulebookId=59",
  );
  assert.throws(() => run(true), /mappings differ/);
  db.exec(
    "UPDATE DomainSourceMapping SET slug='owner-516' WHERE domainId=516 AND rulebookId=59",
  );
  marker.run(secondRevision + "+" + issue806Revision, 168);
  assert.throws(() => run(true), /Unexpected domain import/);
  db.exec("UPDATE DomainSourceImport SET handoffRevision='other'");
  assert.throws(() => run(true), /Unexpected domain import/);
  db.prepare("UPDATE DomainSourceImport SET handoffRevision=?").run(
    domainRevision,
  );
  db.exec("DELETE FROM DomainSourceMapping WHERE domainId=200");
  assert.throws(() => run(true), /mappings differ/);
} finally {
  childProcess.execFileSync = original;
  rules.close();
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
}
