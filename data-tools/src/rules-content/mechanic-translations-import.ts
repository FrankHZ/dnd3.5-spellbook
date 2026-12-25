import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readFileSync, readSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { localDataDir } from "../shared/env";
import { checkTranslations, projection, readOffline, requireOffline } from "./mechanic-translations";
import { MECHANIC_TYPES, type MechanicType } from "./mechanics";

const revision = "49ee41ffa13b17a1499fd66b39bbe280daa252b9";
// #833 binds every occurrence to its decision, including deferrals.
const acceptedDigest = "929e0c882ef2709cb31bd398923c002c47bb13440d7e9b6cdc02a5e038aa734b";
const schema = `CREATE TABLE SpellMechanicTranslation (
  spellId TEXT NOT NULL, mechanicType TEXT NOT NULL, rawText TEXT NOT NULL, zh TEXT NOT NULL,
  PRIMARY KEY (spellId, mechanicType)
) WITHOUT ROWID`;

function acceptedInput() {
  const root = localDataDir();
  const git = (...args: string[]) => execFileSync("git", ["--no-replace-objects", "-C", root, ...args]);
  assert(git("rev-parse", "HEAD").toString().trim() === revision, "Wrong data revision");
  return new Map(MECHANIC_TYPES.map((field) => {
    const file = `mechanic-translations/${field}.jsonl`;
    const blob = git("cat-file", "blob", `${revision}:${file}`);
    assert(readFileSync(path.join(root, file)).equals(blob), `Changed accepted input: ${field}`);
    return [field, blob.toString("utf8")];
  }));
}

type Inputs = ReadonlyMap<MechanicType, string>;

function plan(db: DatabaseSync, inputs: Inputs, digest: string) {
  const candidates = MECHANIC_TYPES.map((field) => checkTranslations(db, field, inputs.get(field)!));
  // UTF-8 byte order matches Unicode code point order, independent of locale.
  const bindings = candidates.flatMap(({ field, associations }) =>
    associations.map(({ spellId, bookId, editionId, displayCoverage, rawText, zh, reason }) =>
      [spellId, bookId, editionId, field, displayCoverage, rawText, zh, reason] as const),
  ).sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])) ||
    Buffer.compare(Buffer.from(a[3]), Buffer.from(b[3])));
  assert(createHash("sha256").update(JSON.stringify(bindings)).digest("hex") === digest,
    "Changed translation decisions or associations");
  const objects = db.prepare(`SELECT sql FROM sqlite_schema
    WHERE tbl_name = 'SpellMechanicTranslation' COLLATE NOCASE`).all();
  const table = objects[0];
  assert(!table || (objects.length === 1 && table.sql === schema), "Unexpected translation schema");
  const rows = candidates.map((candidate) => ({ field: candidate.field, ...projection(db, candidate) }));
  const translated = rows.reduce((n, row) => n + row.expected.length, 0);
  if (table) {
    assert(rows.every((row) => !row.changed) &&
      db.prepare("SELECT count(*) AS n FROM SpellMechanicTranslation").get()?.n === translated,
      "Incomplete or extra translation rows");
  }
  const summary = { changed: !table, translated, deferred: bindings.length - translated };
  return { candidates, rows, summary };
}

function integrity(db: DatabaseSync) {
  const results = db.prepare("PRAGMA integrity_check").all();
  assert(results.length === 1 && results[0]?.integrity_check === "ok", "Content integrity check failed");
}

function apply(db: DatabaseSync, inputs: Inputs, digest: string, checkTarget: () => void) {
  db.exec("BEGIN EXCLUSIVE");
  try {
    checkTarget();
    const { candidates, rows, summary } = plan(db, inputs, digest);
    if (summary.changed) {
      db.exec(schema);
      const insert = db.prepare(`INSERT INTO SpellMechanicTranslation
        (spellId, mechanicType, rawText, zh) VALUES (?, ?, ?, ?)`);
      for (const { field, expected } of rows) {
        for (const row of expected) insert.run(row.spellId, field, row.rawText, row.zh);
      }
      for (const candidate of candidates) {
        assert(!projection(db, candidate).changed, "Incomplete translation projection");
      }
    }
    integrity(db);
    db.exec("COMMIT");
    return summary;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

export function rehearseTranslations(db: DatabaseSync, inputs: Inputs, digest: string) {
  assert(db.location() === null, "Rehearsal requires an in-memory database");
  return apply(db, inputs, digest, () => {});
}

export function runImport(args: string[]) {
  const [flag, file, action, guard, hash] = args;
  assert(flag === "--content-db" && file && path.isAbsolute(file) &&
    (args.length === 2 || (args.length === 5 && action === "--apply" &&
      guard === "--expect-sha256" && hash && /^[a-f0-9]{64}$/i.test(hash))),
    "Usage: --content-db <absolute content.sqlite> [--apply --expect-sha256 <current SHA-256>]");
  const target = realpathSync(file);
  assert(path.basename(target) === "content.sqlite" && !path.relative(file, target),
    "Require a direct content.sqlite target");
  requireOffline(target);
  // Keep this descriptor open until SQLite closes. Closing a second handle
  // during the transaction could release the process's POSIX file locks.
  const fd = openSync(target, "r");
  try {
    const stat = fstatSync(fd, { bigint: true });
    assert(stat.isFile() && stat.nlink === 1n, "Require a standalone content file");
    // Immutable SQLite connections can mask WAL mode. Check the file header first.
    const buffer = Buffer.alloc(1024 * 1024);
    assert(readSync(fd, buffer, 0, 20, 0) === 20 && buffer[18] === 1 && buffer[19] === 1,
      "Require an offline rollback-journal database");
    function checkTarget() {
      requireOffline(target);
      const current = statSync(target, { bigint: true });
      assert(current.dev === stat.dev && current.ino === stat.ino && current.nlink === 1n,
        "Content target changed");
      if (!hash) return;
      const digest = createHash("sha256");
      let offset = 0;
      for (;;) {
        const size = readSync(fd, buffer, 0, buffer.length, offset);
        if (!size) break;
        digest.update(buffer.subarray(0, size));
        offset += size;
      }
      assert(digest.digest("hex") === hash.toLowerCase(), "Content fingerprint mismatch");
    }
    checkTarget();
    const inputs = acceptedInput();
    const check = readOffline(target, (db) => {
      const { summary } = plan(db, inputs, acceptedDigest);
      integrity(db);
      return summary;
    });
    if (!action || !check.changed) return check;

    requireOffline(target);
    const db = new DatabaseSync(pathToFileURL(target).href + "?mode=rw");
    try {
      return apply(db, inputs, acceptedDigest, checkTarget);
    } finally {
      db.close();
      requireOffline(target);
    }
  } finally {
    closeSync(fd);
  }
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(runImport(process.argv.slice(2))));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
