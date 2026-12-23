import { sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import {
  SPELL_REPORT_ACTION,
  type SpellReportRequest,
  type SpellDetailView,
} from "@dnd/contracts";

export function reportConfig() {
  const {
    FEEDBACK_GITHUB_APP_ID: app,
    FEEDBACK_GITHUB_INSTALLATION_ID: installation,
    FEEDBACK_GITHUB_REPOSITORY: repo,
    FEEDBACK_GITHUB_PRIVATE_KEY_PATH: keyPath,
    TURNSTILE_SECRET_KEY: secret,
  } = process.env;
  if (
    !app ||
    !/^\d+$/.test(app) ||
    !installation ||
    !/^\d+$/.test(installation) ||
    !repo ||
    !/^[\w-]+\/[\w-][\w.-]*$/.test(repo) ||
    !keyPath ||
    !isAbsolute(keyPath) ||
    !secret
  )
    return;
  return { app, installation, repo, keyPath, secret };
}

type Config = NonNullable<ReturnType<typeof reportConfig>>;

export async function verifyReport(token: string, secret: string) {
  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!response.ok) throw new Error("Verification unavailable");
  const result = await response.json();
  return (
    result.success === true &&
    result.hostname === "www.d20spellcodex.com" &&
    result.action === SPELL_REPORT_ACTION
  );
}

async function appJwt(config: Config) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (data: object) =>
    Buffer.from(JSON.stringify(data)).toString("base64url");
  const claims = encode({ iat: now - 60, exp: now + 300, iss: config.app });
  const message = encode({ alg: "RS256", typ: "JWT" }) + "." + claims;
  const key = await readFile(config.keyPath);
  return (
    message +
    "." +
    sign("RSA-SHA256", Buffer.from(message), key).toString("base64url")
  );
}

async function github(path: string, bearer: string, payload?: object) {
  const response = await fetch("https://api.github.com" + path, {
    method: payload ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + bearer,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "spellbook-feedback",
    },
    ...(payload && { body: JSON.stringify(payload) }),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (response.status !== (payload ? 201 : 200))
    throw new Error("Feedback unavailable");
  return response.json();
}

export async function createReport(
  config: Config,
  input: SpellReportRequest,
  spell: SpellDetailView,
) {
  const session = await github(
    "/app/installations/" + config.installation + "/access_tokens",
    await appJwt(config),
    {
      repositories: [config.repo.split("/")[1]],
      permissions: { issues: "write" },
    },
  );
  if (!session.token) throw new Error("No installation token");
  const path = "/repos/" + config.repo;
  const repo = await github(path, session.token);
  if (
    repo.private !== true ||
    repo.full_name !== config.repo ||
    repo.has_issues !== true
  )
    throw new Error("Expected private feedback repository");

  // Reader text is untrusted. Indent every line as literal Markdown, including
  // lines following CR-only breaks, so links, images and mentions stay inert.
  const note = input.note
    .trim()
    .split(/\r\n?|\n/)
    .map((line) => "    " + line)
    .join("\n");
  const names = [spell.name, spell.i18n?.name]
    .filter(Boolean)
    .join(" / ")
    .replace(/\s+/g, " ");
  const body = [
    "## Reader report",
    "",
    note,
    "",
    "## Spell",
    "",
    names,
    [spell.rulebook.name, spell.rulebook.abbr, spell.page]
      .filter(Boolean)
      .join(" · "),
    "https://www.d20spellcodex.com/spells/" + spell.id,
    "",
    "## Display context (client supplied)",
    "",
    "    Language: " + input.lang,
    "    Name: " + input.sources.name,
    "    Summary: " + input.sources.summary,
    "    Body: " + input.sources.body,
    "    Frontend: " + input.frontend,
  ].join("\n");
  const issue = await github(path + "/issues", session.token, {
    title: ("[Spell #" + spell.id + "] " + names).slice(0, 180),
    body,
  });
  if (!Number.isSafeInteger(issue.number) || issue.number < 1)
    throw new Error("Missing receipt");
  return { number: issue.number as number };
}
