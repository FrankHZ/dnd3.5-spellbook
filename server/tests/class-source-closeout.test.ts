import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import Database from "better-sqlite3";
import request from "supertest";
import type { PublicationStatsResponse } from "@dnd/contracts";
import { app } from "#server/app";

const root = path.resolve(__dirname, "../..");
const content = process.env.CONTENT_DATABASE_URL!.slice(5);
const rules = process.env.RULES_DATABASE_URL!.slice(5);
const inputs = path.join(path.dirname(content), "closeout-inputs");
assert(path.basename(path.dirname(content)).startsWith("spellbook-api-test-"));
assert.equal(path.dirname(content), path.dirname(rules));

function stage(action: "prepare" | "mapping" | "ardent") {
  const args = action === "prepare"
    ? ["import-test-fixture.ts", inputs, content, "prepare-closeout"]
    : ["import-cli.ts", "--rules-db", action === "mapping" ? path.join(inputs, "rules.sqlite") : rules,
      "--content-db", content, "--apply", ...(action === "ardent" ? ["--ardent"] : [])];
  const script = path.join(root, "data-tools/src/class-sources", args.shift()!);
  const hook = action === "prepare" ? [] : ["--require", path.join(inputs, "git-fixture.cjs")];
  const result = spawnSync(process.execPath, [...hook, "--import", "tsx", script, ...args], {
    cwd: root, encoding: "utf8", env: { ...process.env, DATA_REPO_PATH: inputs },
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

async function get(url: string) {
  const res = await request(app).get(url);
  expect(res.status, url).toBe(200);
  return res.body;
}
const available = async () => (await get("/api/classes")).items.map((row: { id: number }) => row.id);
const stats = async () => (await get("/api/rulebooks/publication-stats?lang=zh") as PublicationStatsResponse).items;

async function checkReaders(hasArdent: boolean) {
  const expected = Array.from({ length: 8 }, (_, i) => 2000 + i);
  if (hasArdent) expected.unshift(21);
  const previous = process.env.SPELL_READ_SOURCE;
  try {
    for (const source of ["rules", "content"]) {
      process.env.SPELL_READ_SOURCE = source;
      const detail = await get("/api/spells/2378");
      expect(detail.classLevels.map((row: { id: number }) => row.id)).toEqual(expected);
      for (const classId of [21, 2000]) {
        const ids = classId === 21 && !hasArdent ? [] : [2378];
        const filter = `classIds=${classId}&rulebookIds=6`;
        const browse = await get(`/api/spells/by-level?level=4&${filter}`);
        const search = await get(`/api/spells/search?q=Pulse&mode=name&${filter}`);
        expect(browse.groups.flatMap((g: { items: { id: number }[] }) => g.items.map((s) => s.id))).toEqual(ids);
        expect(search.items.map((s: { id: number }) => s.id)).toEqual(ids);
      }
    }
  } finally {
    if (previous === undefined) delete process.env.SPELL_READ_SOURCE;
    else process.env.SPELL_READ_SOURCE = previous;
  }
}

it("includes mapped 3.0 sources without expanding the picker or changing spell availability", async () => {
  fs.mkdirSync(inputs);
  stage("prepare");
  const db = new Database(rules);
  try {
    for (const id of [22, 54, 75, 98, 109, 500, 501, 502, 503])
      db.prepare("INSERT OR IGNORE INTO dnd_rulebook(id,dnd_edition_id,name,abbr,description,official_url,slug) VALUES(?,1,?,'SYN','','',?)")
        .run(id, `Book ${id}`, `book-${id}`);
    db.exec("INSERT INTO dnd_dndedition VALUES(2,'Legacy','DnD 3.0','legacy',0)");
    for (const id of [19, 33, 37, 47, 94, 96, 999])
      db.prepare("INSERT INTO dnd_rulebook(id,dnd_edition_id,name,abbr,description,official_url,slug) VALUES(?,2,?,'SYN','','',?)")
        .run(id, `Book ${id}`, `book-${id}`);
    const legacySpell = db.prepare(`INSERT INTO dnd_spell(added,rulebook_id,name,school_id,description,slug,description_html)
      VALUES ('2020-01-01',96,'Legacy fixture',1,'','legacy-fixture','')`).run().lastInsertRowid;
    for (const id of [68, 69, 725, 164]) {
      db.prepare("INSERT INTO dnd_characterclass VALUES(?,?,?,?,'','')").run(id, `Class ${id}`, `class-${id}`, Number(id > 69));
      // 725 has only 3.5 spells, 164 only 3.0 spells. Neither book grants its own class.
      if (id !== 164) db.prepare("INSERT INTO idx_spell_class_level VALUES(100,?,3,6,1,'')").run(id);
      if (id !== 725) db.prepare("INSERT INTO idx_spell_class_level VALUES(?,?,3,96,2,'')").run(legacySpell, id);
    }
    for (const [id, name] of [[861, "Jester"], [864, "Sha'ir"]] as const) {
      db.prepare("INSERT INTO dnd_characterclass VALUES(?,?,?,0,'','')").run(id, name, `class-${id}`);
      db.prepare("INSERT INTO idx_spell_class_level VALUES(1,?,3,6,1,'')").run(id);
    }
  } finally { db.close(); }

  const before = await available();
  expect(before).toEqual(expect.arrayContaining([21, 68, 69, 861, 864]));
  expect(before).not.toContain(725);
  const classes = async (books: string) => get(`/api/classes?includePrestige=true&rulebookIds=${books}`);
  const scopes = ["", "6,54", "96", "6,47,54,96"];
  const initial = await Promise.all(scopes.map(classes));
  const addedIds = (i: number) => initial[i].items.map((row: { id: number }) => row.id)
    .filter((id: number) => [68, 69, 725, 164].includes(id)).sort((a: number, b: number) => a - b);
  expect(addedIds(0)).toEqual([68, 69, 725]);
  expect(addedIds(1)).toEqual([68, 69, 725]);
  expect(addedIds(2)).toEqual([68, 69, 164]);
  expect(addedIds(3)).toEqual([68, 69, 164, 725]);
  expect(initial[3].rulebookIds).toEqual([6, 47, 54, 96]);
  const old = await stats();
  const legacy = [19, 33, 37, 47, 94, 96];
  expect(old.some((b) => legacy.includes(b.rulebookId))).toBe(false);
  expect(old.reduce((sum, b) => sum + b.classSources.uncertainCandidateCount, 0)).toBe(4);
  expect(stage("mapping").changed).toBe(true);
  expect(await available()).toEqual(before);
  expect(await Promise.all(scopes.map(classes))).toEqual(initial);
  const items = await stats();
  expect(items.filter((b) => legacy.includes(b.rulebookId)).map((b) => b.rulebookId)).toEqual(legacy);
  expect(items.some((b) => b.rulebookId === 999)).toBe(false);
  expect((await get("/api/rulebooks")).items.every((b: { edition: { system: string } }) =>
    b.edition.system === "DnD 3.5")).toBe(true);
  expect(items.every((b) => !b.classSources.inventoryComplete)).toBe(true);
  const supported = items.flatMap((b) => b.classSources.supported);
  expect(supported).toHaveLength(86);
  expect(new Set(supported.map((row) => row.classId)).size).toBe(82);
  expect(items.reduce((n, b) => n + b.classSources.excludedCandidateCount, 0)).toBe(11);
  expect(items.every((b) => b.classSources.uncertainCandidateCount === 0)).toBe(true);
  for (const [book, classId, variantId] of [
    [98,37,26], [22,462,669], [109,861,975], [109,864,978],
    [19,461,515], [33,778,887], [33,779,888], [33,781,890], [33,784,893],
    [33,785,894], [37,124,163], [37,132,171], [47,725,819], [54,164,203],
    [94,466,523], [96,68,85], [96,69,87],
  ])
    expect(items.find((b) => b.rulebookId === book)?.classSources.supported)
      .toContainEqual(expect.objectContaining({ classId, variantId, relation: "class-entry" }));
  for (const token of ["evidenceJson", "investigation", "acceptance", "sourceIds", "decisionRevision", "review", "directory", "basis", "class-sources/", inputs])
    expect(JSON.stringify(items)).not.toContain(token);

  await checkReaders(true);
  expect(stage("ardent").changed).toBe(true);
  expect(await available()).toEqual(before.filter((id: number) => id !== 21));
  expect(await stats()).toEqual(items);
  await checkReaders(false);
  expect(stage("ardent").changed).toBe(false);
  expect(stage("mapping").changed).toBe(false);
});
