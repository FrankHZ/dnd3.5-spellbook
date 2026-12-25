import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {repoRoot} from "../shared/env";
import type {normalizeRulesContent} from "./normalize";

export const first = "78f3395990fa823cc389586ce711089a724d00cc";
export const second = "7eb3dde389f61e92acfb9b760e3f67fcb04bae45";

function committed(revision: string, file: string) {
  return execFileSync("git", ["--no-replace-objects", "-C", repoRoot(), "show", `${revision}:${file}`],
    {encoding: "utf8"});
}

export function requireLiveGenerator(parser: string) {
  for (const file of ["mechanics.ts", "normalize.ts"]) {
    const relative = `data-tools/src/rules-content/${file}`;
    const current = fs.readFileSync(path.join(repoRoot(), relative), "utf8").replaceAll("\r\n", "\n");
    assert(current === committed(parser, relative), "Projection differs from the accepted generator");
  }
}

// All three projections report v9. Load the complete first generator from
// its fixed objects, independently of the installed parser and contracts.
export function loadFirstGenerator(): typeof normalizeRulesContent {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mechanic-generator-"));
  try {
    for (const file of ["mechanics.ts", "normalize.ts"]) {
      fs.writeFileSync(path.join(temp, file), committed(first, `data-tools/src/rules-content/${file}`));
    }
    // The live reader must also match both releases. Check the actual
    // runtime phrase maps, since contracts/dist may be stale after checkout.
    const reader = "data-tools/src/rules-content/cli.ts";
    const source = committed(second, reader);
    assert(source === committed(first, reader) &&
      fs.readFileSync(path.join(repoRoot(), reader), "utf8").replaceAll("\r\n", "\n") === source,
    "Unexpected rules reader");
    const dto = path.join(temp, "spell.ts");
    fs.writeFileSync(dto, committed(second, "contracts/src/dto/spell.ts"));
    const expected = require(dto);
    const actual = require("@dnd/contracts");
    for (const key of ["SPELL_SAVING_THROW_PHRASES", "SPELL_RESISTANCE_PHRASES"])
      assert.deepEqual(actual[key], expected[key], "Unexpected mechanic contract");
    return require(path.join(temp, "normalize.ts")).normalizeRulesContent;
  } finally {
    fs.rmSync(temp, {recursive: true, force: true});
  }
}
