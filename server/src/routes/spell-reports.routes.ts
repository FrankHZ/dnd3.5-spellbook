import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { json, Router, type Request } from "express";
import { SPELL_REPORT_LIMIT, type SpellReportRequest } from "@dnd/contracts";
import { spellsService } from "#server/services/spells/spells.service";
import {
  createReport,
  reportConfig,
  verifyReport,
} from "#server/services/spell-report.service";

function metadata(value: unknown) {
  return (
    typeof value === "string" && /^[a-zA-Z0-9 ().;_+=:/-]{1,160}$/.test(value)
  );
}

function valid(
  input: Partial<SpellReportRequest> | null,
): input is SpellReportRequest {
  return (
    !!input &&
    typeof input.spellId === "number" &&
    Number.isSafeInteger(input.spellId) &&
    input.spellId > 0 &&
    input.spellId <= 2147483647 &&
    (input.lang === "zh" || input.lang === "en") &&
    typeof input.note === "string" &&
    !!input.note.trim() &&
    input.note.length <= SPELL_REPORT_LIMIT &&
    typeof input.token === "string" &&
    !!input.token.trim() &&
    input.token.length <= 2048 &&
    metadata(input.frontend) &&
    metadata(input.sources?.name) &&
    metadata(input.sources?.body) &&
    metadata(input.sources?.summary)
  );
}

// Only the local Nginx overwrites X-Real-IP. Never use arbitrary forwarded chains.
function client(req: Request) {
  const peer = req.socket.remoteAddress ?? "";
  const ip = req.get("x-real-ip");
  return ip &&
    isIP(ip) &&
    ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer)
    ? ip
    : peer;
}

// A single API process, bounded counters, no report text or persistent IP log.
export function reportRouter() {
  const router = Router();
  // Siteverify can accept a replay during network convergence. Reserve before
  // the first await, across rate windows and even if the issue write times out.
  // A token lives at most five minutes from issuance, before our first sighting.
  const challenges = new Map<string, number>();
  const clients = new Map<string, number>();
  const windowMs = 10 * 60_000;
  let until = 0,
    attempts = 0,
    submissions = 0;
  const parse = json({ limit: "24kb", inflate: false });
  router.post(
    "/",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      const now = Date.now();
      if (now >= until) {
        clients.clear();
        until = now + windowMs;
        attempts = submissions = 0;
      }
      const ip = client(req);
      const count = clients.get(ip) ?? 0;
      if (attempts >= 120 || count >= 10 || submissions >= 30) {
        res
          .set("Retry-After", String(Math.ceil((until - now) / 1000)))
          .status(429)
          .json({});
        return;
      }
      attempts++;
      clients.set(ip, count + 1);
      // Keep parser failures and request bodies out of the general error logger.
      parse(req, res, (error?: unknown) => {
        if (error) res.status(400).json({});
        else next();
      });
    },
    async (req, res) => {
      const input = req.body;
      if (!valid(input)) return res.status(400).json({});
      const config = reportConfig();
      if (!config) return res.status(503).json({});
      const now = Date.now();
      for (const [key, expires] of challenges) {
        if (expires <= now) challenges.delete(key);
      }
      const digest = createHash("sha256").update(input.token).digest("hex");
      if (challenges.has(digest)) return res.status(409).json({});
      challenges.set(digest, now + 300_000);
      try {
        if (!(await verifyReport(input.token, config.secret)))
          return res.status(403).json({});
        const spell = await spellsService.getSpellDetail({
          id: input.spellId,
          i18n: {
            lang: input.lang,
            variant: input.lang === "zh" ? "effective" : undefined,
          },
        });
        if (!spell) return res.status(404).json({});
        if (submissions >= 30) return res.status(429).json({});
        submissions++;
        const receipt = await createReport(config, input, spell);
        return res.status(201).json(receipt);
      } catch {
        // The remote write may have succeeded. Never replay or expose provider errors.
        return res.status(502).json({});
      }
    },
  );
  return router;
}
