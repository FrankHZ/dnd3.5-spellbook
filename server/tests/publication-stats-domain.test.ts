import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import request from "supertest";
import type { PublicationStats } from "@dnd/contracts";
import { app } from "#server/app";

it("publishes bounded domain definitions independently of classes and grants", async () => {
  const db = new Database(
    process.env.CONTENT_DATABASE_URL!.replace(/^file:/, ""),
  );
  const load = async (url: string) =>
    (await request(app).get(url).expect(200)).body;
  const stats = async (): Promise<PublicationStats[]> =>
    (await load("/api/rulebooks/publication-stats")).items;
  const browse = () =>
    Promise.all(
      ["/api/domains", "/api/spells/by-level?domainIds=1&level=all"].map(load),
    );
  const migrate = (name: string) =>
    db.exec(
      fs.readFileSync(
        path.resolve(
          __dirname,
          "../db/content/migrations",
          name,
          "migration.sql",
        ),
        "utf8",
      ),
    );
  try {
    const before = await browse();
    const empty = await stats();
    expect(empty.every((row) => !("domainSources" in row))).toBe(true);
    const [a, b] = empty.map((row) => row.rulebookId);
    expect(b).toBeDefined();
    migrate("20261224000000_add_domain_sources");
    const add = db.prepare("INSERT INTO DomainSourceMapping VALUES (?,?,?,?)");
    add.run(a, 1, "Synthetic", "one");
    add.run(a, 2, "Synthetic", "two");
    add.run(b, 1, "Synthetic", "one");
    expect(() => add.run(a, 1, "Duplicate", "another")).toThrow();
    expect(await stats()).toEqual(empty);
    db.exec("INSERT INTO DomainSourceImport VALUES(1,'private-marker',3)");
    const first = await stats();
    const one = { domainId: 1, name: "Synthetic", slug: "one" };
    const two = { domainId: 2, name: "Synthetic", slug: "two" };
    expect(first).toEqual(
      empty.map((row) => {
        if (row.rulebookId !== a && row.rulebookId !== b) return row;
        return {
          ...row,
          domainSources: {
            coverage: "bounded-candidates",
            inventoryComplete: false,
            supported: row.rulebookId === a ? [one, two] : [one],
          },
        };
      }),
    );
    migrate("20261008200000_add_class_source_mapping");
    db.exec(
      "INSERT INTO ClassSourceImport VALUES(1,'accepted-test','synthetic','bounded')",
    );
    db.prepare(
      "INSERT INTO ClassSourceMapping VALUES(1,1,?,'Example','example',0,'spells','supported','class-entry','private-evidence')",
    ).run(a);
    const both = await stats();
    expect(both.map((r) => r.domainSources)).toEqual(
      first.map((r) => r.domainSources),
    );
    expect(both[0]!.classSources.supported).toHaveLength(1);
    expect(JSON.stringify(both)).not.toContain("private-");
    expect(await browse()).toEqual(before);
    db.exec("DELETE FROM DomainSourceMapping WHERE domainId=2");
    expect(await stats()).toEqual(
      both.map(({ domainSources, ...rest }) => rest),
    );
    db.exec("DROP TABLE DomainSourceImport");
    expect(await stats()).toEqual(
      both.map(({ domainSources, ...rest }) => rest),
    );
  } finally {
    db.close();
  }
});
