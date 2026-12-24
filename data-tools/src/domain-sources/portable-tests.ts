import assert from "node:assert/strict";
import childProcess from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { repoRoot } from "../shared/env";
import { domainRevision, importDomainSources } from "./import";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "domain-import-"));
const file = "domain-sources/issue-783/candidate.json";
const local = path.join(root, file);
const books = [6, 86].map((rulebookId) => ({
  rulebookId,
  name: "Synthetic " + rulebookId,
  slug: "book-" + rulebookId,
  editionId: 1,
}));
const rows = Array.from({ length: 97 }, (_, i) => ({
  rulebookId: i < 22 ? 6 : 86,
  domainId: 200 + i,
  name: "Synthetic",
  slug: "owner-" + i,
}));
const input = { schemaVersion: 1, status: "candidate", books, rows };
const rulesFile = path.join(root, "rules.sqlite");
let rules = new Database(rulesFile);
const db = new Database(path.join(root, "content.sqlite"));
const original = childProcess.execFileSync;
try {
  fs.mkdirSync(path.dirname(local), { recursive: true });
  const save = () => fs.writeFileSync(local, JSON.stringify(input));
  save();
  childProcess.execFileSync = ((cmd: string, args: string[]) => {
    assert.equal(cmd, "git");
    assert.deepEqual(args, ["-C", root, "show", domainRevision + ":" + file]);
    return Buffer.from(JSON.stringify(input));
  }) as typeof original;

  rules.exec(
    "CREATE TABLE dnd_rulebook(id,name,slug,dnd_edition_id); CREATE TABLE dnd_domain(id,name,slug)",
  );
  db.exec(`CREATE TABLE SpellContent(id);
    INSERT INTO SpellContent VALUES(1);
    CREATE TABLE SpellListEntry(listType,ownerLegacyId,ownerName,ownerSlug,rulebookId);`);
  for (const b of books)
    rules
      .prepare("INSERT INTO dnd_rulebook VALUES (?,?,?,?)")
      .run(b.rulebookId, b.name, b.slug, b.editionId);
  for (const r of rows) {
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
  fs.appendFileSync(local, " ");
  assert.throws(() => run(true), /Changed domain input/);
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
  rows[0]!.slug = "owner-0";
  save();
  db.exec(
    "UPDATE SpellListEntry SET ownerSlug='stale' WHERE ownerLegacyId=200",
  );
  assert.throws(() => run(true), /Content owner/);
  db.exec(
    "UPDATE SpellListEntry SET ownerSlug='owner-0' WHERE ownerLegacyId=200",
  );
  assert.equal(run().state, "empty");
  db.exec(
    "CREATE TRIGGER fail BEFORE INSERT ON DomainSourceImport BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
  );
  assert.throws(() => run(true), /synthetic failure/);
  db.exec("DROP TRIGGER fail");
  assert.equal(run().state, "empty");
  assert.equal(run(true).changed, true);
  const changes = () => db.prepare("SELECT total_changes()").get();
  const saved = changes();
  assert.equal(run(true).changed, false);
  assert.equal(run().state, "installed");
  assert.deepEqual(changes(), saved);
  assert.deepEqual(grants(), before);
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
