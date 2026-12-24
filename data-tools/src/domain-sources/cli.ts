import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import Database from "better-sqlite3";
import { localDataDir, repoRoot } from "../shared/env";
import { importDomainSources } from "./import";

const { values, tokens } = parseArgs({
  options: {
    "rules-db": { type: "string" },
    "content-db": { type: "string" },
    apply: { type: "boolean" },
    help: { type: "boolean" },
  },
  tokens: true,
});
if (values.help) {
  console.log(
    "domain-sources:import --rules-db <file> --content-db <file> [--apply]\nReadonly by default. Resolve paths from checkout root. Apply requires a migrated target and separate write authorization.",
  );
} else {
  assert.equal(tokens.length, Object.keys(values).length, "Duplicate option");
  function resolveDb(value?: string) {
    assert(value, "Both database paths required");
    const file = fs.realpathSync(path.resolve(repoRoot(), value));
    assert(!/^app-state/i.test(path.basename(file)), "Forbidden DB role");
    return file;
  }
  const source = resolveDb(values["rules-db"]);
  const target = resolveDb(values["content-db"]);
  assert.notEqual(source.toLowerCase(), target.toLowerCase());
  const rules = new Database(source, { readonly: true, fileMustExist: true });
  let content: Database.Database | undefined;
  try {
    content = new Database(target, {
      readonly: !values.apply,
      fileMustExist: true,
    });
    console.log(
      JSON.stringify(
        importDomainSources(localDataDir(), rules, content, values.apply),
      ),
    );
  } finally {
    content?.close();
    rules.close();
  }
}
