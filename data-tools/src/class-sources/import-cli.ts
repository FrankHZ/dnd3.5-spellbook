import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { localDataDir, repoRoot } from "../shared/env";
import { importClassSources, loadIndexedClassSources } from "./import";
import { patchArdent } from "./ardent";

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(
    "class-sources:import --rules-db <file> --content-db <file> [--ardent] [--apply]\nDefault: readonly #619 + #632 + #781 + #823 mapping check. --ardent separately checks the fixed rules/index/content correction. --apply installs the selected change only from an exact predecessor; exact new state writes nothing. Relative DB paths resolve from checkout root; DATA_REPO_PATH selects private Git inputs. --apply requires separate operator write authorization.",
  );
} else {
  let rules: Database.Database | undefined,
    content: Database.Database | undefined;
  try {
    const apply = args.includes("--apply");
    const ardent = args.includes("--ardent");
    const values: Record<string, string> = {};
    for (let i = 0; i < args.length; i++) {
      const key = args[i]!;
      if (key === "--apply" || key === "--ardent") {
        if (args.indexOf(key) !== i) throw new Error(`Duplicate ${key}`);
        continue;
      }
      if (
        !["--rules-db", "--content-db"].includes(key) ||
        values[key] ||
        !args[i + 1] ||
        args[i + 1]!.startsWith("--")
      )
        throw new Error("Unknown, duplicate or missing argument; see --help");
      values[key] = args[++i]!;
    }
    if (!values["--rules-db"] || !values["--content-db"])
      throw new Error("Both DB paths required");
    const rulesPath = fs.realpathSync(
      path.resolve(repoRoot(), values["--rules-db"]),
    );
    const contentPath = fs.realpathSync(
      path.resolve(repoRoot(), values["--content-db"]),
    );
    const rulesFile = fs.statSync(rulesPath, { bigint: true });
    const contentFile = fs.statSync(contentPath, { bigint: true });
    if (
      (rulesFile.dev === contentFile.dev && rulesFile.ino === contentFile.ino) ||
      [rulesPath, contentPath].some((file) => /^app-state/i.test(path.basename(file)))
    )
      throw new Error(
        "Require distinct rules and content DBs; app-state forbidden",
      );
    if (ardent) {
      console.log(JSON.stringify(patchArdent(localDataDir(), rulesPath, contentPath, apply), null, 2));
    } else {
      rules = new Database(rulesPath, { readonly: true, fileMustExist: true });
      const handoff = loadIndexedClassSources(localDataDir(), rules);
      content = new Database(contentPath, {
        readonly: !apply,
        fileMustExist: true,
      });
      // Role check before any write, including accidentally supplied app-state DBs.
      if (
        !content
          .prepare(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='SpellContent'",
          )
          .get()
      )
        throw new Error("Target is not normalized content");
      console.log(
        JSON.stringify(
          {
            handoffRevision: handoff.revision,
            ...importClassSources(content, handoff, apply),
          },
          null,
          2,
        ),
      );
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    content?.close();
    rules?.close();
  }
}
