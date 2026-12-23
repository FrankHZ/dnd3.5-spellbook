import { generateKeyPairSync, verify } from "node:crypto";
import { writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import express from "express";
import request from "supertest";
import { beforeEach, afterEach, afterAll, it, expect, vi } from "vitest";
import { reportRouter } from "#server/routes/spell-reports.routes";
import { logger } from "#server/logger";
import { app } from "#server/app";

const path = join(
  tmpdir(),
  "spell-report-" + process.pid + "-" + Date.now() + ".pem",
);
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
writeFileSync(path, privateKey.export({ format: "pem", type: "pkcs8" }), {
  flag: "wx",
  mode: 0o600,
});
afterAll(() => unlinkSync(path));
const input = {
  spellId: 1,
  lang: "en",
  note: "wrong duration\r@someone\n![test](https://example.org)",
  frontend: "v1.5 abc1234",
  token: "test-token",
  sources: {
    name: "en (canonical)",
    body: "en (canonical)",
    summary: "not displayed",
  },
};
const valid = {
  success: true,
  hostname: "www.d20spellcodex.com",
  action: "spell_report",
};
const repository = {
  private: true,
  full_name: "sample/inbox",
  has_issues: true,
};
const remote = vi.fn<typeof fetch>();
const post = () => request(express().use(reportRouter())).post("/");
beforeEach(() => {
  vi.stubEnv("FEEDBACK_GITHUB_REPOSITORY", "sample/inbox");
  vi.stubEnv("FEEDBACK_GITHUB_APP_ID", "1234");
  vi.stubEnv("FEEDBACK_GITHUB_INSTALLATION_ID", "567");
  vi.stubEnv("FEEDBACK_GITHUB_PRIVATE_KEY_PATH", path);
  vi.stubEnv("TURNSTILE_SECRET_KEY", "verification-secret");
  remote.mockReset().mockRejectedValue(new Error("unexpected remote request"));
  vi.stubGlobal("fetch", remote);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function responses(repo = repository) {
  remote
    .mockResolvedValueOnce(Response.json(valid))
    .mockResolvedValueOnce(
      Response.json({ token: "installation-token" }, { status: 201 }),
    )
    .mockResolvedValueOnce(Response.json(repo));
}
it("verifies the challenge and creates a single private issue with only report fields", async () => {
  responses();
  remote.mockResolvedValueOnce(
    Response.json({ number: 17, url: "private-url" }, { status: 201 }),
  );
  const response = await request(app)
    .post("/api/spell-reports")
    .send({
      ...input,
      session: "do-not-copy",
      repo: "evil/other",
      spellName: "do-not-copy",
    });
  expect(response.status).toBe(201);
  expect(response.body).toEqual({ number: 17 });
  expect(remote.mock.calls.map(([url]) => url)).toEqual([
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    "https://api.github.com/app/installations/567/access_tokens",
    "https://api.github.com/repos/sample/inbox",
    "https://api.github.com/repos/sample/inbox/issues",
  ]);
  const [challenge, session, , issue] = remote.mock.calls.map(
    ([, options]) => options!,
  );
  expect(String(challenge!.body)).toBe(
    "secret=verification-secret&response=test-token",
  );
  const jwt = new Headers(session!.headers).get("authorization")!.slice(7);
  const [header, claims, sig] = jwt.split(".");
  expect(
    verify(
      "RSA-SHA256",
      Buffer.from(header + "." + claims),
      publicKey,
      Buffer.from(sig!, "base64url"),
    ),
  ).toBe(true);
  expect(JSON.parse(String(session!.body))).toEqual({
    repositories: ["inbox"],
    permissions: { issues: "write" },
  });
  expect(new Headers(issue!.headers).get("authorization")).toBe(
    "Bearer installation-token",
  );
  const payload = JSON.parse(String(issue!.body));
  expect(payload.title).toContain("[Spell #1]");
  expect(payload.body).toContain(
    "    wrong duration\n    @someone\n    ![test]",
  );
  expect(payload.body).toContain("https://www.d20spellcodex.com/spells/1");
  expect(payload.body).not.toMatch(/do-not-copy|token|secret|evil/);
});
it("rejects malformed and oversized input before sending anything", async () => {
  const local = express().use(reportRouter());
  for (const edit of [
    { note: " " },
    { note: "x".repeat(2001) },
    { spellId: 0 },
    { lang: "bad" },
    { token: "" },
    { frontend: "a\nb" },
    { sources: {} },
  ]) {
    await request(local)
      .post("/")
      .send({ ...input, ...edit })
      .expect(400);
  }
  await request(local)
    .post("/")
    .type("json")
    .send('{"note":"secret"')
    .expect(400, {});
  await request(local)
    .post("/")
    .send({ ...input, note: "x".repeat(30000) })
    .expect(400);
  expect(remote).not.toHaveBeenCalled();
});
it("fails closed without configuration", async () => {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  await post().send(input).expect(503, {});
  expect(remote).not.toHaveBeenCalled();
});
it.each([
  { success: false },
  { hostname: "other.example" },
  { action: "other" },
])("rejects an invalid challenge %o", async (override) => {
  remote.mockResolvedValueOnce(Response.json({ ...valid, ...override }));
  await post().send(input).expect(403, {});
  expect(remote).toHaveBeenCalledTimes(1);
});
it("checks spell existence before contacting GitHub", async () => {
  remote.mockResolvedValueOnce(Response.json(valid));
  await post()
    .send({ ...input, spellId: 2147483647 })
    .expect(404);
  expect(remote).toHaveBeenCalledTimes(1);
});
it.each([
  { private: false },
  { full_name: "different/inbox" },
  { has_issues: false },
])("does not post to an unsuitable repository %o", async (override) => {
  responses({ ...repository, ...override });
  await post().send(input).expect(502, {});
  expect(remote).toHaveBeenCalledTimes(3);
});
it("does not replay an ambiguous write or return upstream errors", async () => {
  responses();
  remote.mockRejectedValueOnce(new Error("private-provider-detail"));
  await post().send(input).expect(502, {});
  expect(remote).toHaveBeenCalledTimes(4);
});
it("bounds per-client attempts and resets the window", async () => {
  const local = express().use(reportRouter());
  const time = vi.spyOn(Date, "now").mockReturnValue(100);
  try {
    for (let i = 0; i < 10; i++)
      await request(local).post("/").send({}).expect(400);
    await request(local).post("/").send(input).expect(429);
    time.mockReturnValue(600101);
    await request(local).post("/").send({}).expect(400);
  } finally {
    time.mockRestore();
  }
  expect(remote).not.toHaveBeenCalled();
});

it("does not log raw input, invalid JSON, or provider exceptions", async () => {
  const log = vi.spyOn(logger, "error");
  try {
    remote.mockRejectedValueOnce(new Error("private-provider-detail"));
    await request(app)
      .post("/api/spell-reports")
      .send({ ...input, token: "log-test" })
      .expect(502, {});
    await request(app)
      .post("/api/spell-reports")
      .type("json")
      .send('{"note":"private"')
      .expect(400, {});
    expect(log).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});
it("does not process a second simultaneous submission of the same challenge", async () => {
  const local = express().use(reportRouter());
  const gate = Promise.withResolvers<Response>();
  remote.mockReturnValueOnce(gate.promise);
  const first = request(local)
    .post("/")
    .send(input)
    .then((res) => res.status);
  await vi.waitFor(() => expect(remote).toHaveBeenCalledTimes(1));
  await request(local).post("/").send(input).expect(409);
  gate.resolve(Response.json({ success: false }));
  expect(await first).toBe(403);
  expect(remote).toHaveBeenCalledTimes(1);
});
it("bounds global attempts across different client addresses", async () => {
  const local = express().use(reportRouter());
  for (let n = 1; n <= 120; n++) {
    await request(local)
      .post("/")
      .set("X-Real-IP", "192.0.2." + n)
      .send({})
      .expect(400);
  }
  await request(local)
    .post("/")
    .set("X-Real-IP", "192.0.2.121")
    .send(input)
    .expect(429);
  expect(remote).not.toHaveBeenCalled();
});
it("stops on installation authentication errors and timeouts", async () => {
  remote
    .mockResolvedValueOnce(Response.json(valid))
    .mockResolvedValueOnce(
      Response.json({ message: "private-error" }, { status: 401 }),
    );
  await post().send(input).expect(502, {});
  remote.mockRejectedValueOnce(
    new DOMException("provider detail", "TimeoutError"),
  );
  await post().send(input).expect(502, {});
  expect(remote).toHaveBeenCalledTimes(3);
});

it.each([201, 502])(
  "blocks a replay after a %i write across the rate window and expires the reservation",
  async (status) => {
    const local = express().use(reportRouter());
    const time = vi.spyOn(Date, "now").mockReturnValue(0);
    try {
      await request(local).post("/").send({}).expect(400);
      time.mockReturnValue(599_000);
      responses();
      if (status === 201)
        remote.mockResolvedValueOnce(
          Response.json({ number: 21 }, { status: 201 }),
        );
      else
        remote.mockRejectedValueOnce(
          new DOMException("unknown outcome", "TimeoutError"),
        );
      await request(local).post("/").send(input).expect(status);
      await request(local).post("/").send(input).expect(409, {});
      time.mockReturnValue(898_999);
      await request(local)
        .post("/")
        .send({ ...input, note: "edited" })
        .expect(409, {});
      expect(remote).toHaveBeenCalledTimes(4);

      responses();
      remote.mockResolvedValueOnce(
        Response.json({ number: 22 }, { status: 201 }),
      );
      await request(local)
        .post("/")
        .send({ ...input, token: "fresh" })
        .expect(201, { number: 22 });
      time.mockReturnValue(899_000);
      remote.mockResolvedValueOnce(Response.json({ success: false }));
      await request(local).post("/").send(input).expect(403);
      expect(remote).toHaveBeenCalledTimes(9);
      await request(local)
        .post("/")
        .send({ ...input, token: "fresh" })
        .expect(409);
    } finally {
      time.mockRestore();
    }
  },
);
it("limits GitHub submission attempts to 30 site-wide even when writes fail", async () => {
  const local = express().use(reportRouter());
  for (let n = 1; n <= 30; n++) {
    responses();
    remote.mockResolvedValueOnce(Response.json({}, { status: 503 }));
    await request(local)
      .post("/")
      .set("X-Real-IP", "192.0.2." + n)
      .send({ ...input, token: "challenge-" + n })
      .expect(502);
  }
  await request(local)
    .post("/")
    .set("X-Real-IP", "192.0.2.31")
    .send({ ...input, token: "new" })
    .expect(429);
  expect(remote).toHaveBeenCalledTimes(120);
});
