import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  linkSync,
  symlinkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import frontendWorker from "../web/worker.mjs";
import { fileURLToPath } from "node:url";
import {
  assertNoUnrestrictedSsh,
  assertPortInfosMatch,
  assertRunnerAuthorized,
  buildAuthorizePayload,
  buildRestorePayload,
} from "./lightsail-firewall.mjs";



test("locale routing rejects SPA fallback and preserves asset responses", async () => {
  const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  assert.equal(config.main, "web/worker.mjs");
  assert.equal(config.assets.binding, "ASSETS");
  assert.deepEqual(config.assets.run_worker_first, ["/locales/*"]);
  assert.equal(config.assets.not_found_handling, "single-page-application");
  for (const method of ["GET", "HEAD"]) {
    for (const path of ["/locales/en-US/about.json", "/locales/en/missing.json"]) {
      const request = new Request(`https://example.test${path}`, { method });
      const result = await frontendWorker.fetch(request, {
        ASSETS: { fetch: async () => new Response("<html>app</html>", {
          headers: { "content-type": "text/html; charset=utf-8" },
        }) },
      });
      assert.equal(result.status, 404);
      assert.equal(await result.text(), method === "HEAD" ? "" : "Not Found");
    }
  }
  for (const path of ["/locales/en/about.json", "/locales/zh/about.json", "/about"]) {
    const response = new Response("{}", { headers: { "content-type": "application/json" } });
    const request = new Request(`https://example.test${path}`);
    assert.equal(await frontendWorker.fetch(request, {
      ASSETS: { fetch: async (actual) => { assert.equal(actual, request); return response; } },
    }), response);
  }
  for (const [path, status] of [["/locales/en/about.json", 500], ["/about", 200]]) {
    const response = new Response("<html>response</html>", {
      status,
      headers: { "content-type": "text/html" },
    });
    assert.equal(await frontendWorker.fetch(new Request(`https://example.test${path}`), {
      ASSETS: { fetch: async () => response },
    }), response);
  }
});
const repoRoot = fileURLToPath(new URL("../", import.meta.url));

function toBashPath(path) {
  return path.replaceAll("\\", "/");
}

function toMsysPath(path) {
  const bashPath = toBashPath(path);
  const driveMatch = /^([A-Za-z]):\/(.*)$/u.exec(bashPath);
  if (!driveMatch) {
    return bashPath;
  }
  return `/${driveMatch[1].toLowerCase()}/${driveMatch[2]}`;
}

function findBash() {
  if (process.platform !== "win32") {
    return "bash";
  }

  const candidates = [
    "C:\\Program Files\\Git\\bin\\bash.exe",
    "C:\\Program Files\\Git\\usr\\bin\\bash.exe",
  ];
  const match = candidates.find(existsSync);
  if (!match) {
    throw new Error("Git for Windows Bash is required for deployment script tests");
  }
  return match;
}

function writeExecutable(path, contents) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents, "utf8");
  chmodSync(path, 0o755);
}

function createHarness() {
  const root = mkdtempSync(join(tmpdir(), "spellbook-deploy-test-"));
  const bin = join(root, "bin");
  const home = join(root, "home");
  const state = join(root, "state");
  const log = join(root, "events.log");
  mkdirSync(bin, { recursive: true });
  mkdirSync(home, { recursive: true });
  mkdirSync(state, { recursive: true });
  writeFileSync(log, "", "utf8");

  const stub = (name, contents) =>
    writeExecutable(join(bin, name), `#!/usr/bin/env bash\n${contents}`);

  stub(
    "sudo",
    `printf 'sudo %s\\n' "$*" >> "$FAKE_LOG"\nexec "$@"\n`,
  );
  stub("chown", `exit 0\n`);
  stub("chmod", `exit 0\n`);
  stub(
    "install",
    `positionals=()\nwhile [ "$#" -gt 0 ]; do\n  case "$1" in\n    -m|-o|-g) shift 2 ;;\n    *) positionals+=("$1"); shift ;;\n  esac\ndone\ncp "\${positionals[0]}" "\${positionals[1]}"\n`,
  );
  stub(
    "sqlite3",
    `printf 'sqlite3 %s\\n' "$*" >> "$FAKE_LOG"\ncase "$*" in\n  --version) printf '%s\\n' "3.40.1" ;;\n  *wal_checkpoint*) printf '%s\\n' "\${FAKE_CHECKPOINT_RESULT:-0|0|0}" ;;\n  *integrity_check*) printf '%s\\n' "\${FAKE_INTEGRITY_RESULT:-ok}" ;;\n  *"SELECT count"*) printf '%s\\n' "\${FAKE_SCHEMA_COUNT:-1}" ;;\n  *) exit 1 ;;\nesac\n`,
  );
  stub(
    "systemctl",
    `command_name="\${1:-}"\nprintf 'systemctl %s\\n' "$*" >> "$FAKE_LOG"\ncase "$command_name" in\n  restart)\n    count_file="$FAKE_STATE_DIR/restart-count"\n    count=0\n    [ ! -f "$count_file" ] || count="$(cat "$count_file")"\n    count=$((count + 1))\n    printf '%s' "$count" > "$count_file"\n    if [ "$count" -le "\${FAKE_SYSTEMCTL_RESTART_FAILS:-0}" ]; then exit 1; fi\n    ;;\n  reload)\n    count_file="$FAKE_STATE_DIR/reload-count"\n    count=0\n    [ ! -f "$count_file" ] || count="$(cat "$count_file")"\n    count=$((count + 1))\n    printf '%s' "$count" > "$count_file"\n    if [ "$count" -le "\${FAKE_SYSTEMCTL_RELOAD_FAILS:-0}" ]; then exit 1; fi\n    ;;\nesac\nexit 0\n`,
  );
  stub(
    "curl",
    `count_file="$FAKE_STATE_DIR/curl-count"\ncount=0\n[ ! -f "$count_file" ] || count="$(cat "$count_file")"\ncount=$((count + 1))\nprintf '%s' "$count" > "$count_file"\nprintf 'curl %s\\n' "$*" >> "$FAKE_LOG"\nif [ "$count" -le "\${FAKE_CURL_FAILS:-0}" ]; then exit 22; fi\nexit 0\n`,
  );
  stub("sleep", `exit 0\n`);
  stub(
    "nginx",
    `count_file="$FAKE_STATE_DIR/nginx-count"\ncount=0\n[ ! -f "$count_file" ] || count="$(cat "$count_file")"\ncount=$((count + 1))\nprintf '%s' "$count" > "$count_file"\nprintf 'nginx %s\\n' "$*" >> "$FAKE_LOG"\nif [ "$count" -le "\${FAKE_NGINX_FAILS:-0}" ]; then exit 1; fi\nexit 0\n`,
  );

  const env = {
    ...process.env,
    PATH: `${toMsysPath(bin)}:/usr/bin:/bin`,
    HOME: toMsysPath(home),
    FAKE_BIN: toMsysPath(bin),
    FAKE_LOG: toMsysPath(log),
    FAKE_STATE_DIR: toMsysPath(state),
  };

  return {
    root,
    bin,
    home,
    state,
    log,
    env,
    stub,
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

function runBash(args, env) {
  return spawnSync(
    findBash(),
    [
      "-c",
      'export PATH="$1:/usr/bin:/bin"; shift; exec bash "$@"',
      "deployment-script-test",
      env.FAKE_BIN,
      ...args,
    ],
    {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    },
  );
}

function runScript(relativePath, env) {
  return runBash([toBashPath(join(repoRoot, relativePath))], env);
}

const baselineLightsailPorts = {
  portStates: [
    {
      fromPort: 80,
      toPort: 80,
      protocol: "tcp",
      state: "open",
      cidrs: ["0.0.0.0/0"],
      ipv6Cidrs: ["::/0"],
      cidrListAliases: [],
    },
    {
      fromPort: 443,
      toPort: 443,
      protocol: "tcp",
      state: "open",
      cidrs: ["0.0.0.0/0"],
      ipv6Cidrs: ["::/0"],
      cidrListAliases: [],
    },
    {
      fromPort: 22,
      toPort: 22,
      protocol: "tcp",
      state: "open",
      cidrs: ["198.51.100.70/32"],
      ipv6Cidrs: [],
      cidrListAliases: ["lightsail-connect"],
    },
  ],
};

test("lightsail firewall helper authorizes only the runner SSH CIDR", () => {
  const payload = buildAuthorizePayload(
    baselineLightsailPorts,
    "dnd3.5-spellbook",
    22,
    "203.0.113.10/32",
  );

  assert.deepEqual(payload, {
    instanceName: "dnd3.5-spellbook",
    portInfos: [
      {
        fromPort: 22,
        toPort: 22,
        protocol: "tcp",
        cidrs: ["198.51.100.70/32", "203.0.113.10/32"],
        ipv6Cidrs: [],
        cidrListAliases: ["lightsail-connect"],
      },
      {
        fromPort: 80,
        toPort: 80,
        protocol: "tcp",
        cidrs: ["0.0.0.0/0"],
        ipv6Cidrs: ["::/0"],
        cidrListAliases: [],
      },
      {
        fromPort: 443,
        toPort: 443,
        protocol: "tcp",
        cidrs: ["0.0.0.0/0"],
        ipv6Cidrs: ["::/0"],
        cidrListAliases: [],
      },
    ],
  });
  assertRunnerAuthorized(
    { portStates: payload.portInfos.map((port) => ({ ...port, state: "open" })) },
    payload,
    22,
    "203.0.113.10/32",
  );
});

test("lightsail firewall helper rejects unrestricted SSH before mutation", () => {
  assert.throws(
    () =>
      buildAuthorizePayload(
        {
          portStates: [
            {
              fromPort: 22,
              toPort: 22,
              protocol: "tcp",
              state: "open",
              cidrs: ["0.0.0.0/0"],
              ipv6Cidrs: [],
              cidrListAliases: [],
            },
          ],
        },
        "dnd3.5-spellbook",
        22,
        "203.0.113.10/32",
      ),
    /SSH is unrestricted/u,
  );
  assert.throws(
    () =>
      buildAuthorizePayload(
        {
          portStates: [
            {
              fromPort: 0,
              toPort: 65535,
              protocol: "all",
              state: "open",
              cidrs: ["0.0.0.0/0"],
              ipv6Cidrs: [],
              cidrListAliases: [],
            },
          ],
        },
        "dnd3.5-spellbook",
        22,
        "203.0.113.10/32",
      ),
    /SSH is unrestricted/u,
  );
  assert.throws(
    () =>
      assertNoUnrestrictedSsh(
        {
          portStates: [
            {
              fromPort: 0,
              toPort: 65535,
              protocol: "all",
              state: "open",
              cidrs: [],
              ipv6Cidrs: ["::/0"],
              cidrListAliases: [],
            },
          ],
        },
        22,
      ),
    /SSH is unrestricted/u,
  );
});

test("lightsail firewall helper treats protocol all as SSH-capable", () => {
  const payload = buildAuthorizePayload(
    {
      portStates: [
        {
          fromPort: 0,
          toPort: 65535,
          protocol: "all",
          state: "open",
          cidrs: ["198.51.100.70/32"],
          ipv6Cidrs: [],
          cidrListAliases: [],
        },
      ],
    },
    "dnd3.5-spellbook",
    22,
    "203.0.113.10/32",
  );

  assert.deepEqual(payload.portInfos, [
    {
      fromPort: 0,
      toPort: 65535,
      protocol: "all",
      cidrs: ["198.51.100.70/32", "203.0.113.10/32"],
      ipv6Cidrs: [],
      cidrListAliases: [],
    },
  ]);
  assertRunnerAuthorized(
    { portStates: payload.portInfos.map((port) => ({ ...port, state: "open" })) },
    payload,
    22,
    "203.0.113.10/32",
  );
});

test("lightsail firewall helper restores the snapshot and detects drift", () => {
  const authorized = buildAuthorizePayload(
    baselineLightsailPorts,
    "dnd3.5-spellbook",
    22,
    "203.0.113.10/32",
  );
  const restored = buildRestorePayload(baselineLightsailPorts, "dnd3.5-spellbook");

  assertPortInfosMatch(baselineLightsailPorts, restored);
  assert.throws(
    () =>
      assertPortInfosMatch(
        { portStates: authorized.portInfos.map((port) => ({ ...port, state: "open" })) },
        restored,
      ),
    /Lightsail port state mismatch/u,
  );
});

function readEvents(harness) {
  return readFileSync(harness.log, "utf8")
    .split(/\r?\n/u)
    .filter(Boolean);
}

function indexOfEvent(events, predicate, start = 0) {
  const relative = events.slice(start).findIndex(predicate);
  return relative === -1 ? -1 : start + relative;
}

test("update-db rejects failed SQLite integrity before stopping the API", () => {
  const harness = createHarness();
  try {
    const incoming = join(harness.root, "incoming");
    const target = join(harness.root, "target");
    mkdirSync(incoming);
    mkdirSync(target);
    writeFileSync(join(incoming, "spellbook.db"), "incoming", "utf8");
    writeFileSync(join(target, "spellbook.db"), "active", "utf8");

    const result = runScript("docs/deployment-scripts/update-db.sh", {
      ...harness.env,
      SPELLBOOK_INCOMING_DATA_DIR: toMsysPath(incoming),
      SPELLBOOK_TARGET_DIR: toMsysPath(target),
      SPELLBOOK_SMOKE_RETRIES: "1",
      SPELLBOOK_SMOKE_DELAY_SECONDS: "0",
      FAKE_INTEGRITY_RESULT: "corrupt",
    });

    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stderr, /failed SQLite integrity validation/u);
    assert.equal(readFileSync(join(target, "spellbook.db"), "utf8"), "active");
    assert.doesNotMatch(readFileSync(harness.log, "utf8"), /systemctl stop/u);
  } finally {
    harness.cleanup();
  }
});

test("update-db checkpoints after stop and restores prior DB after smoke failure", () => {
  const harness = createHarness();
  try {
    const incoming = join(harness.root, "incoming");
    const target = join(harness.root, "target");
    const targetDb = join(target, "spellbook.db");
    mkdirSync(incoming);
    mkdirSync(target);
    writeFileSync(join(incoming, "spellbook.db"), "incoming", "utf8");
    writeFileSync(targetDb, "active", "utf8");
    writeFileSync(`${targetDb}-wal`, "wal", "utf8");
    writeFileSync(`${targetDb}-shm`, "shm", "utf8");

    const result = runScript("docs/deployment-scripts/update-db.sh", {
      ...harness.env,
      SPELLBOOK_INCOMING_DATA_DIR: toMsysPath(incoming),
      SPELLBOOK_TARGET_DIR: toMsysPath(target),
      SPELLBOOK_SMOKE_RETRIES: "1",
      SPELLBOOK_SMOKE_DELAY_SECONDS: "0",
      FAKE_CURL_FAILS: "1",
    });

    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.equal(readFileSync(targetDb, "utf8"), "active");
    assert.equal(readFileSync(join(incoming, "spellbook.db"), "utf8"), "incoming");
    assert.equal(existsSync(`${targetDb}-wal`), false);
    assert.equal(existsSync(`${targetDb}-shm`), false);
    assert.equal(
      readdirSync(target).filter((name) => name.includes(".bak.")).length,
      1,
    );

    const events = readEvents(harness);
    const stageValidation = indexOfEvent(
      events,
      (line) => line.includes("sqlite3 -readonly") && line.includes(".incoming."),
    );
    const firstStop = indexOfEvent(events, (line) => line.startsWith("systemctl stop"));
    const checkpoint = indexOfEvent(events, (line) => line.includes("wal_checkpoint"));
    const backup = indexOfEvent(
      events,
      (line) => line.includes("sudo cp -a") && line.includes(".bak."),
    );
    const swap = indexOfEvent(
      events,
      (line) => line.includes("sudo mv -f") && line.includes(".incoming."),
    );
    const firstRestart = indexOfEvent(
      events,
      (line) => line.startsWith("systemctl restart"),
    );
    const firstCurl = indexOfEvent(events, (line) => line.startsWith("curl "));
    const rollbackStop = indexOfEvent(
      events,
      (line) => line.startsWith("systemctl stop"),
      firstStop + 1,
    );
    const restore = indexOfEvent(
      events,
      (line) =>
        line.includes("sudo cp -a") &&
        line.includes(".bak.") &&
        line.endsWith("spellbook.db"),
      backup + 1,
    );
    const rollbackRestart = indexOfEvent(
      events,
      (line) => line.startsWith("systemctl restart"),
      firstRestart + 1,
    );

    assert.ok(stageValidation >= 0 && stageValidation < firstStop);
    assert.ok(firstStop < checkpoint && checkpoint < backup && backup < swap);
    assert.ok(swap < firstRestart && firstRestart < firstCurl);
    assert.ok(firstCurl < rollbackStop && rollbackStop < restore);
    assert.ok(restore < rollbackRestart);
  } finally {
    harness.cleanup();
  }
});

test("deploy-backend rejects a remote HEAD mismatch before build or activation", () => {
  const harness = createHarness();
  try {
    const repo = join(harness.home, "dnd3.5-spellbook");
    mkdirSync(repo, { recursive: true });
    const expected = "a".repeat(40);
    const mismatch = "b".repeat(40);
    harness.stub(
      "git",
      `printf 'git %s\\n' "$*" >> "$FAKE_LOG"\ncase "$*" in\n  "fetch --prune origin"|"reset --hard $FAKE_EXPECTED"|"clean -fd") exit 0 ;;\n  "rev-parse $FAKE_EXPECTED^{commit}") printf '%s\\n' "$FAKE_EXPECTED" ;;\n  "rev-parse HEAD") printf '%s\\n' "$FAKE_MISMATCH" ;;\n  *) exit 1 ;;\nesac\n`,
    );
    harness.stub("npm", `printf 'npm %s\\n' "$*" >> "$FAKE_LOG"\nexit 0\n`);

    const deployEnv = {
      ...harness.env,
      SPELLBOOK_REPO_DIR: toMsysPath(repo),
      FAKE_EXPECTED: expected,
      FAKE_MISMATCH: mismatch,
    };
    const result = runBash(
      [
        toBashPath(join(repoRoot, "docs/deployment-scripts/deploy-backend.sh")),
        expected,
        "123",
        "1",
      ],
      deployEnv,
    );

    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stderr, /Remote HEAD mismatch/u);
    assert.doesNotMatch(readFileSync(harness.log, "utf8"), /^npm /mu);
    assert.doesNotMatch(readFileSync(harness.log, "utf8"), /systemctl/u);
  } finally {
    harness.cleanup();
  }
});

test("deploy-backend requires sqlite3 before Git fetch or activation", () => {
  const harness = createHarness();
  try {
    const repo = join(harness.home, "dnd3.5-spellbook");
    mkdirSync(repo, { recursive: true });
    const expected = "d".repeat(40);
    harness.stub("sqlite3", `exit 127\n`);
    harness.stub("git", `printf 'git %s\\n' "$*" >> "$FAKE_LOG"\nexit 0\n`);
    harness.stub("npm", `printf 'npm %s\\n' "$*" >> "$FAKE_LOG"\nexit 0\n`);

    const result = runBash(
      [
        toBashPath(join(repoRoot, "docs/deployment-scripts/deploy-backend.sh")),
        expected,
        "123",
        "1",
      ],
      {
        ...harness.env,
        SPELLBOOK_REPO_DIR: toMsysPath(repo),
      },
    );

    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stderr, /sqlite3 is required/u);
    const log = readFileSync(harness.log, "utf8");
    assert.doesNotMatch(log, /^git /mu);
    assert.doesNotMatch(log, /^npm /mu);
    assert.doesNotMatch(log, /systemctl/u);
  } finally {
    harness.cleanup();
  }
});

function prepareUpdate(t) {
  const harness = createHarness();
  t.after(() => harness.cleanup());
  const incoming = join(harness.home, "data");
  const target = join(harness.root, "data");
  for (const path of [incoming, target]) mkdirSync(path);
  const env = {
    ...harness.env,
    SPELLBOOK_TARGET_DIR: toMsysPath(target),
    SPELLBOOK_INCOMING_DATA_DIR: "",
  };
  const run = (extra) => runScript("docs/deployment-scripts/update-db.sh", { ...env, ...extra });
  const retain = (...args) => runBash(
    [toBashPath(join(repoRoot, "docs/deployment-scripts/deployment-db.sh")), ...args], env,
  );
  return { harness, incoming, target, run, retain };
}

test("update consumes identical and legacy uploads once and leaves app-state and manual files alone", (t) => {
  const { incoming, target, run, harness } = prepareUpdate(t);
  for (const name of ["app-state.sqlite", "spellbook.db"]) {
    for (const path of [target, incoming]) writeFileSync(join(path, name), name);
  }
  writeFileSync(join(incoming, "app.db"), "new");
  writeFileSync(join(incoming, "content.sqlite.manual"), "manual");
  writeFileSync(join(target, "content.sqlite"), "old");
  const first = run();
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.deepEqual(readdirSync(incoming).sort(), ["app-state.sqlite", "content.sqlite.manual"], first.stderr);
  assert.equal(readFileSync(join(target, "content.sqlite"), "utf8"), "new");
  writeFileSync(join(incoming, "content.sqlite"), "new");
  const repeat = run();
  assert.equal(repeat.status, 0, repeat.stderr);
  assert.match(repeat.stdout, /No changed DBs/u);
  assert.deepEqual(readdirSync(incoming).sort(), ["app-state.sqlite", "content.sqlite.manual"]);
  assert.equal(readEvents(harness).filter((line) => line.startsWith("systemctl stop")).length, 1);
});

test("a same-byte replacement before cleanup and a rename race both survive success", (t) => {
  const { harness, incoming, run, target } = prepareUpdate(t);
  writeFileSync(join(incoming, "spellbook.db"), "rules");
  writeFileSync(join(incoming, "content.sqlite"), "content");
  harness.stub("curl", `cp -p "$HOME/data/spellbook.db" "$HOME/data/new"
mv -f "$HOME/data/new" "$HOME/data/spellbook.db"
`);
  harness.stub("mv", `if [[ "$1" == -T && "$3" == */data/content.sqlite ]]; then
  echo changed > "$3.new"
  /usr/bin/mv -f "$3.new" "$3"
fi
exec /usr/bin/mv "$@"
`);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal((result.stderr.match(/WARNING: upload/gu) ?? []).length, 2, result.stderr);
  assert.equal(readFileSync(join(incoming, "spellbook.db"), "utf8"), "rules");
  assert.equal(readFileSync(join(incoming, "content.sqlite"), "utf8").trim(), "changed");
  assert.equal(readFileSync(join(target, "content.sqlite"), "utf8"), "content");
});

test("an ambiguous inbox fails, and cleanup errors cannot roll back a successful swap", (t) => {
  const { harness, incoming, run, target } = prepareUpdate(t);
  for (const name of ["content.sqlite", "app.db"]) writeFileSync(join(incoming, name), name);
  assert.match(run().stderr, /Ambiguous content/u);
  assert.deepEqual(readdirSync(incoming).sort(), ["app.db", "content.sqlite"]);
  rmSync(join(incoming, "app.db"));
  harness.stub("rm", `if [[ "$*" == *".spellbook-hold."* ]]; then exit 1; fi
exec /usr/bin/rm "$@"
`);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /WARNING: inspect retained file/u);
  const hold = readdirSync(incoming).find((name) => name.startsWith(".spellbook-hold."));
  assert.ok(hold);
  for (const dir of [join(incoming, hold), target]) {
    assert.equal(readFileSync(join(dir, "content.sqlite"), "utf8"), "content.sqlite");
  }
  assert.equal(readEvents(harness).filter((line) => line.startsWith("systemctl stop")).length, 1);
});

test("overlap, traversal, links, sidecars and concurrent deployment fail closed", (t) => {
  const { harness, incoming, target, run } = prepareUpdate(t);
  const upload = join(incoming, "content.sqlite");
  writeFileSync(upload, "content");
  for (const path of [toMsysPath(target), toMsysPath(incoming) + "/../data", "/", "."]) {
    assert.notEqual(run({ SPELLBOOK_INCOMING_DATA_DIR: path }).status, 0);
  }
  if (process.platform !== "win32") {
    const alias = join(harness.root, "alias");
    symlinkSync(harness.home, alias);
    assert.notEqual(run({ SPELLBOOK_INCOMING_DATA_DIR: join(alias, "data") }).status, 0);
  }
  writeFileSync(`${upload}-wal`, "wal");
  assert.match(run().stderr, /sidecars/u);
  rmSync(`${upload}-wal`);
  linkSync(upload, join(incoming, "manual"));
  assert.match(run().stderr, /unsafe upload/u);
  mkdirSync(join(harness.home, ".spellbook-deploy.lock"));
  assert.match(run().stderr, /lock unavailable/u);
  assert.equal(readFileSync(upload, "utf8"), "content");
  assert.doesNotMatch(readFileSync(harness.log, "utf8"), /systemctl stop/u);
});

test("retention requires individual accepted identities and protects paired and same-second runs", (t) => {
  const { target, retain } = prepareUpdate(t);
  const rules = "spellbook.db.bak.";
  const content = "content.sqlite.bak.";
  const stamp = (day) => `2026010${day}T120000Z`;
  const args = [stamp(3), stamp(2), stamp(2)];
  const old = rules + stamp(1);
  const pending = content + stamp(1) + ".31";
  const protectedFiles = [
    rules + stamp(2), content + stamp(2), rules + stamp(3),
    rules + stamp(4) + ".45", content + stamp(4) + ".45",
    rules + stamp(5) + ".123", rules + stamp(5) + ".456", rules + stamp(6),
    content + stamp(7), content + stamp(8),
  ];
  const ignored = [
    "app-state.sqlite.bak." + stamp(1), "content.sqlite", "spellbook.db",
    old + "-manual", old + ".01", content + "20260230T120000Z", old + ".3-wal",
    old + ".3", old + ".4-shm", old + ".4", old + ".77",
  ];
  for (const name of [old, pending, ...protectedFiles, ...ignored]) writeFileSync(join(target, name), name);
  linkSync(join(target, old + ".77"), join(target, "manual"));
  if (process.platform !== "win32") symlinkSync(join(target, old), join(target, old + ".9"));
  const preview = retain("preview", ...args);
  assert.equal(preview.status, 0, preview.stderr);
  const tokens = [...preview.stdout.matchAll(/^Review (.+)$/gmu)].map((m) => m[1]);
  assert.deepEqual(tokens.map((token) => token.split("@")[0]).sort(), [pending, old], preview.stdout);
  for (const name of protectedFiles) assert.ok(preview.stdout.includes("Keep " + name), preview.stdout);
  const accepted = tokens.find((token) => token.startsWith(old));
  assert.ok(existsSync(join(target, old)));
  writeFileSync(join(target, pending), "changed");
  assert.notEqual(retain("apply-accepted", ...args, ...tokens).status, 0);
  assert.ok(existsSync(join(target, old)));
  const apply = retain("apply-accepted", ...args, accepted);
  assert.equal(apply.status, 0, apply.stdout + apply.stderr);
  assert.equal(existsSync(join(target, old)), false);
  for (const name of [pending, ...protectedFiles, ...ignored]) assert.ok(existsSync(join(target, name)), name);
});

test("content-only history requires an explicit unchanged rules counterpart", (t) => {
  const { target, retain } = prepareUpdate(t);
  for (const name of ["content.sqlite", "spellbook.db"]) writeFileSync(join(target, name), name);
  const stamps = ["20260101T000000Z.3", "20260102T000000Z.5", "20260103T000000Z.6"];
  for (const stamp of stamps) writeFileSync(join(target, "content.sqlite.bak." + stamp), stamp);
  assert.notEqual(retain("preview", stamps[2], stamps[1], stamps[1]).status, 0);
  const args = [stamps[2], "active", stamps[1]];
  const result = retain("preview", ...args);
  assert.equal(result.status, 0, result.stderr);
  const token = result.stdout.match(/^Review (.+)$/mu)[1];
  assert.ok(token.startsWith("content.sqlite.bak." + stamps[0] + "@"));
  assert.notEqual(retain("apply-accepted", ...args, token, "../other").status, 0);
  assert.ok(existsSync(join(target, "content.sqlite.bak." + stamps[0])));
});

function prepareBackend(harness) {
  const repo = join(harness.home, "dnd3.5-spellbook");
  const incoming = join(harness.root, "incoming");
  const target = join(harness.root, "runtime");
  const targetData = join(target, "data");
  const targetDb = join(targetData, "spellbook.db");
  const envFile = join(harness.root, "spellbook.env");
  const expected = "c".repeat(40);
  mkdirSync(repo, { recursive: true });
  mkdirSync(incoming);
  mkdirSync(targetData, { recursive: true });
  writeFileSync(join(incoming, "spellbook.db"), "incoming", "utf8");
  writeFileSync(targetDb, "active", "utf8");

  harness.stub(
    "git",
    `printf 'git %s\\n' "$*" >> "$FAKE_LOG"\ncase "$*" in\n  "fetch --prune origin"|"reset --hard $FAKE_EXPECTED"|"clean -fd") exit 0 ;;\n  "rev-parse $FAKE_EXPECTED^{commit}"|"rev-parse HEAD") printf '%s\\n' "$FAKE_EXPECTED" ;;\n  "rev-parse --short=7 HEAD") printf '%s\\n' "${expected.slice(0, 7)}" ;;\n  "branch -r --contains $FAKE_EXPECTED --sort=refname --format=%(refname:short)") printf '%s\\n%s\\n' "origin/HEAD" "origin/main" ;;\n  *) exit 1 ;;\nesac\n`,
  );
  harness.stub("npm", `printf 'npm %s\\ncache %s\\n' "$*" "$npm_config_cache" >> "$FAKE_LOG"
test "$npm_config_cache" = "$NPM_CONFIG_CACHE" && test -d "$npm_config_cache" || exit 2
echo disposable > "$npm_config_cache/download"
exit "\${FAKE_BUILD_EXIT:-0}"
`);
  harness.stub("node", `printf 'node %s\\n' "$*" >> "$FAKE_LOG"\nprintf 'v1.2.1\\n'\n`);
  harness.stub("rsync", `printf 'rsync %s\\n' "$*" >> "$FAKE_LOG"\nexit 0\n`);

  const run = (extra = {}) => runBash(
    [toBashPath(join(repoRoot, "docs/deployment-scripts/deploy-backend.sh")), expected, "456", "2"],
    {
      ...harness.env,
      SPELLBOOK_REPO_DIR: toMsysPath(repo),
      SPELLBOOK_TARGET_DIR: toMsysPath(target),
      SPELLBOOK_INCOMING_DATA_DIR: toMsysPath(incoming),
      SPELLBOOK_ENV_FILE: toBashPath(envFile),
      SPELLBOOK_SMOKE_RETRIES: "1",
      SPELLBOOK_SMOKE_DELAY_SECONDS: "0",
      FAKE_EXPECTED: expected,
      ...extra,
    },
  );
  return { run, expected, targetDb, incoming, envFile };
}

test("backend isolates npm downloads on failure and consumes only successful uploads", (t) => {
  const harness = createHarness();
  t.after(() => harness.cleanup());
  const { run, incoming, targetDb } = prepareBackend(harness);
  const shared = join(harness.home, ".npm");
  mkdirSync(shared);
  writeFileSync(join(shared, "keep"), "other");
  const env = { npm_config_cache: toBashPath(shared) };
  const failed = run({ ...env, FAKE_BUILD_EXIT: "2" });
  assert.equal(failed.status, 2, failed.stderr);
  assert.equal(existsSync(join(incoming, "spellbook.db")), true);
  assert.equal(readFileSync(targetDb, "utf8"), "active");
  const success = run(env);
  assert.equal(success.status, 0, success.stdout + success.stderr);
  assert.equal(readFileSync(targetDb, "utf8"), "incoming");
  assert.equal(existsSync(join(incoming, "spellbook.db")), false, success.stderr);
  assert.deepEqual(readdirSync(shared), ["keep"]);
  const caches = readEvents(harness).filter((event) => event.startsWith("cache "));
  assert.equal(caches.length, 6);
  assert.equal(new Set(caches).size, 2);
  for (const cache of caches) assert.match(cache, /\/home\/\.spellbook-npm\.[a-zA-Z0-9]+$/u);
  assert.deepEqual(readdirSync(harness.home).filter((name) => name.startsWith(".spellbook-")), []);
});

test("deploy-backend restores the prior DB when verified runtime smoke fails", () => {
  const harness = createHarness();
  try {
    const { run, expected, targetDb, incoming, envFile } = prepareBackend(harness);
    const result = run({ FAKE_CURL_FAILS: "1" });

    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.equal(readFileSync(targetDb, "utf8"), "active");
    assert.equal(readFileSync(join(incoming, "spellbook.db"), "utf8"), "incoming");
    assert.match(
      readFileSync(envFile, "utf8"),
      new RegExp(`SPELLBOOK_BACKEND_COMMIT_SHA="${expected}"`, "u"),
    );
    assert.match(readFileSync(envFile, "utf8"), /SPELLBOOK_BACKEND_REF="main"/u);

    const events = readEvents(harness);
    const verifiedHead = indexOfEvent(
      events,
      (line) => line === "git rev-parse HEAD",
    );
    const build = indexOfEvent(events, (line) => line === "npm run -w server build");
    const stageValidation = indexOfEvent(
      events,
      (line) => line.includes("sqlite3 -readonly") && line.includes(".incoming."),
    );
    const stop = indexOfEvent(events, (line) => line.startsWith("systemctl stop"));
    const sync = indexOfEvent(events, (line) => line.startsWith("rsync "));
    const swap = indexOfEvent(
      events,
      (line) => line.includes("sudo mv -f") && line.includes(".incoming."),
    );
    const failedSmoke = indexOfEvent(events, (line) => line.startsWith("curl "));
    const restore = indexOfEvent(
      events,
      (line) =>
        line.includes("sudo cp -a") &&
        line.includes(".bak.") &&
        line.endsWith("spellbook.db"),
      failedSmoke + 1,
    );

    assert.ok(verifiedHead < build && build < stageValidation);
    assert.ok(stageValidation < stop && stop < sync && sync < swap);
    assert.ok(swap < failedSmoke && failedSmoke < restore);
  } finally {
    harness.cleanup();
  }
});

function prepareNginxHarness() {
  const harness = createHarness();
  const available = join(harness.root, "sites-available");
  const enabled = join(harness.root, "sites-enabled");
  mkdirSync(available);
  mkdirSync(enabled);
  writeFileSync(join(available, "spellbook"), "old-site\n", "utf8");
  writeFileSync(join(enabled, "spellbook"), "enabled\n", "utf8");
  writeFileSync(join(enabled, "default"), "old-default\n", "utf8");
  return { harness, available, enabled };
}

for (const mode of ["api-only", "single-origin"]) {
  test("apply-nginx-site isolates report logging and proxy trust in " + mode, () => {
    const { harness, available, enabled } = prepareNginxHarness();
    const site = join(available, "spellbook");
    const apply = (proxy) => runScript("docs/deployment-scripts/apply-nginx-site.sh", {
      ...harness.env,
      SPELLBOOK_NGINX_SITES_AVAILABLE_DIR: toBashPath(available),
      SPELLBOOK_NGINX_SITES_ENABLED_DIR: toBashPath(enabled),
      SPELLBOOK_NGINX_MODE: mode,
      SPELLBOOK_NGINX_REPORT_PROXY: proxy,
      SPELLBOOK_NGINX_ENABLE_SSL: "true",
      SPELLBOOK_NGINX_SSL_CERTIFICATE: "/example/fullchain.pem",
      SPELLBOOK_NGINX_SSL_CERTIFICATE_KEY: "/example/key.pem",
    });
    try {
      rmSync(site);
      rmSync(join(enabled, "spellbook"));
      const first = apply("cloudflare");
      assert.equal(first.status, 0, first.stdout + first.stderr);
      assert.ok(existsSync(join(enabled, "spellbook")));
      const config = readFileSync(site, "utf8");
      const reports = [...config.matchAll(/location ~\* (\^\/api\/spell-reports\S+) \{([^}]+)\}/gu)];
      assert.equal(reports.length, mode === "api-only" ? 2 : 1);
      assert.equal(config.match(/access_log off;/gu)?.length, reports.length);
      for (const [, pattern, body] of reports) {
        const route = new RegExp(pattern, "i");
        for (const path of ["/api/spell-reports", "/API/Spell-Reports/", "/api/spell-reports//"]) {
          assert.ok(route.test(path));
        }
        for (const path of ["/api/spell-reportsx", "/api/spell-reports/more", "/health"]) {
          assert.ok(!route.test(path));
        }
        assert.match(body, /access_log off;/u);
      }
      if (mode === "api-only") {
        assert.match(reports[0][2], /return 301 https:\/\/\$host\$request_uri;/u);
        assert.ok(config.includes("location ^~ /.well-known/acme-challenge/"));
      } else {
        assert.ok(config.includes("try_files $uri $uri/ /index.html;"));
      }
      const report = reports.at(-1)[2];
      const api = config.match(/location \/api\/ \{([^}]+)\}/u)[1];
      assert.ok(report.endsWith(api.trimStart()));
      assert.ok(api.includes("proxy_set_header X-Real-IP $remote_addr;"));
      assert.ok(config.includes("location = /health {"));
      const trust = [...config.matchAll(/set_real_ip_from (\S+);/gu)].map((m) => m[1]);
      assert.deepEqual(trust, [
        "173.245.48.0/20",
        "103.21.244.0/22",
        "103.22.200.0/22",
        "103.31.4.0/22",
        "141.101.64.0/18",
        "108.162.192.0/18",
        "190.93.240.0/20",
        "188.114.96.0/20",
        "197.234.240.0/22",
        "198.41.128.0/17",
        "162.158.0.0/15",
        "104.16.0.0/13",
        "104.24.0.0/14",
        "172.64.0.0/13",
        "131.0.72.0/22",
        "2400:cb00::/32",
        "2606:4700::/32",
        "2803:f800::/32",
        "2405:b500::/32",
        "2405:8100::/32",
        "2a06:98c0::/29",
        "2c0f:f248::/32",
      ]);
      assert.ok(trust.every((cidr) => report.includes("set_real_ip_from " + cidr + ";")));
      assert.ok(report.includes("real_ip_header CF-Connecting-IP;"));
      assert.equal(config.match(/real_ip_header/gu)?.length, 1);

      for (const proxy of ["cloudflare", undefined, "", "unknown"]) {
        const result = apply(proxy);
        assert.equal(result.status, proxy === "cloudflare" ? 0 : 1, result.stdout + result.stderr);
        assert.equal(readFileSync(site, "utf8"), config);
      }
      const direct = apply("direct");
      assert.equal(direct.status, 0, direct.stdout + direct.stderr);
      assert.equal(readFileSync(site, "utf8"), config.replace(/^    (?:set_real_ip_from|real_ip_header) .+\n/gmu, ""));
    } finally {
      harness.cleanup();
    }
  });
}

test("apply-nginx-site restores the prior site when candidate validation fails", () => {
  const { harness, available, enabled } = prepareNginxHarness();
  try {
    const result = runScript("docs/deployment-scripts/apply-nginx-site.sh", {
      ...harness.env,
      SPELLBOOK_NGINX_REPORT_PROXY: "cloudflare",
      SPELLBOOK_NGINX_SITES_AVAILABLE_DIR: toBashPath(available),
      SPELLBOOK_NGINX_SITES_ENABLED_DIR: toBashPath(enabled),
      FAKE_NGINX_FAILS: "1",
    });

    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.equal(readFileSync(join(available, "spellbook"), "utf8"), "old-site\n");
    assert.equal(readFileSync(join(enabled, "default"), "utf8"), "old-default\n");
    assert.equal(
      readEvents(harness).filter((line) => line.startsWith("systemctl reload nginx"))
        .length,
      1,
    );
  } finally {
    harness.cleanup();
  }
});

test("apply-nginx-site restores and reloads the prior site when candidate reload fails", () => {
  const { harness, available, enabled } = prepareNginxHarness();
  try {
    const result = runScript("docs/deployment-scripts/apply-nginx-site.sh", {
      ...harness.env,
      SPELLBOOK_NGINX_REPORT_PROXY: "cloudflare",
      SPELLBOOK_NGINX_SITES_AVAILABLE_DIR: toBashPath(available),
      SPELLBOOK_NGINX_SITES_ENABLED_DIR: toBashPath(enabled),
      FAKE_SYSTEMCTL_RELOAD_FAILS: "1",
    });

    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.equal(readFileSync(join(available, "spellbook"), "utf8"), "old-site\n");
    assert.equal(readFileSync(join(enabled, "default"), "utf8"), "old-default\n");

    const events = readEvents(harness);
    const firstReload = indexOfEvent(
      events,
      (line) => line.startsWith("systemctl reload nginx"),
    );
    const restore = indexOfEvent(
      events,
      (line) =>
        line.includes("sudo cp -a") &&
        line.includes(".bak.") &&
        line.endsWith("/spellbook"),
      firstReload + 1,
    );
    const secondReload = indexOfEvent(
      events,
      (line) => line.startsWith("systemctl reload nginx"),
      firstReload + 1,
    );
    assert.ok(firstReload >= 0 && firstReload < restore && restore < secondReload);
  } finally {
    harness.cleanup();
  }
});

test("workflow uploads the reviewed helper and helper derives metadata from verified HEAD", () => {
  const workflow = readFileSync(join(repoRoot, ".github/workflows/deploy.yml"), "utf8");
  const helper = readFileSync(
    join(repoRoot, "docs/deployment-scripts/deploy-backend.sh"),
    "utf8",
  );
  const scripts = join(repoRoot, "docs/deployment-scripts");
  const updateHelper = readFileSync(join(scripts, "update-db.sh"), "utf8");
  const shared = readFileSync(join(scripts, "deployment-db.sh"), "utf8");
  const sync = readFileSync(join(scripts, "sync-remote-scripts.ps1"), "utf8");
  const validateJob = workflow.slice(
    workflow.indexOf("  validate:"),
    workflow.indexOf("  deploy:"),
  );
  const deployHeader = workflow.slice(
    workflow.indexOf("  deploy:"),
    workflow.indexOf("      - name: Configure SSH"),
  );
  const restoreStep = workflow.slice(workflow.indexOf("      - name: Restore Lightsail"));
  const movableActionRefs = [...workflow.matchAll(/uses:\s*[^@\s]+@([^\s]+)/gu)]
    .map((match) => match[1])
    .filter((ref) => !/^[a-f0-9]{40}$/u.test(ref));

  assert.match(
    workflow,
    /scp[\s\S]*docs\/deployment-scripts\/deploy-backend\.sh[\s\S]*docs\/deployment-scripts\/deployment-db\.sh[\s\S]*:\$remote_dir\//u,
  );
  assert.match(
    workflow,
    /"\$REMOTE_DEPLOY_SCRIPT" "\$GITHUB_SHA" "\$GITHUB_RUN_ID" "\$GITHUB_RUN_ATTEMPT"/u,
  );
  assert.deepEqual(movableActionRefs, []);
  assert.match(workflow, /actions\/checkout v7[\s\S]*actions\/checkout@[a-f0-9]{40}/u);
  assert.match(workflow, /actions\/setup-node v7[\s\S]*actions\/setup-node@[a-f0-9]{40}/u);
  assert.match(
    workflow,
    /aws-actions\/configure-aws-credentials v6[\s\S]*aws-actions\/configure-aws-credentials@[a-f0-9]{40}/u,
  );
  assert.match(workflow, /environment: production/u);
  assert.match(workflow, /Deploy workflow must run from refs\/heads\/main/u);
  assert.doesNotMatch(validateJob, /DEPLOY_SSH_|AWS_DEPLOY_ROLE_ARN/u);
  assert.doesNotMatch(
    deployHeader,
    /DEPLOY_SSH_PRIVATE_KEY:|DEPLOY_SSH_KNOWN_HOSTS:/u,
  );
  assert.match(workflow, /aws lightsail get-instance-port-states/u);
  assert.match(workflow, /aws lightsail put-instance-public-ports/u);
  assert.match(workflow, /lightsail-firewall\.mjs authorize/u);
  assert.match(workflow, /lightsail-firewall\.mjs verify-authorized/u);
  assert.match(restoreStep, /if: \$\{\{ always\(\) \}\}/u);
  assert.doesNotMatch(restoreStep, /continue-on-error:\s*true/u);
  assert.match(restoreStep, /lightsail-firewall\.mjs restore/u);
  assert.match(restoreStep, /lightsail-firewall\.mjs verify-restored/u);
  assert.match(workflow, /DEPLOY_SSH_KNOWN_HOSTS:\?/u);
  assert.match(workflow, /StrictHostKeyChecking=yes/u);
  assert.doesNotMatch(workflow, /ssh-keyscan/u);
  assert.doesNotMatch(workflow, /~\/deploy-backend\.sh/u);
  assert.match(helper, /git reset --hard "\$EXPECTED_COMMIT"/u);
  assert.match(helper, /if \[ "\$VERIFIED_COMMIT" != "\$EXPECTED_COMMIT" \]/u);
  assert.match(helper, /GIT_REMOTE="\$\{SPELLBOOK_DEPLOY_GIT_REMOTE:-origin\}"/u);
  assert.match(helper, /LOGICAL_REF="\$\{SPELLBOOK_DEPLOY_LOGICAL_REF:-main\}"/u);
  assert.match(helper, /select_verified_ref/u);
  assert.match(
    helper,
    /upsert_env_var "SPELLBOOK_BACKEND_COMMIT_SHA" "\$VERIFIED_COMMIT"/u,
  );
  assert.doesNotMatch(helper, /SPELLBOOK_BACKEND_COMMIT_SHA:-/u);
  for (const dbHelper of [helper, updateHelper]) {
    assert.match(dbHelper, /source .*deployment-db\.sh/u);
  }
  assert.match(shared, /SpellSearchIndexState SpellSearchDocument/u);
  assert.doesNotMatch(shared, /SpellSearchIndexState SpellSearchIndex(?:\s|$)/u);
  assert.match(sync, /Source = .*'deployment-db\.sh'\s+Target = .*:~\/deployment-db\.sh/u);
  assert.match(workflow, /REMOTE_DEPLOY_SCRIPT=\$remote_dir\/deploy-backend\.sh/u);
});
