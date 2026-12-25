import request from "supertest";
import { app } from "#server/app";
import { contentPrisma } from "#server/lib/content-prisma-client";

it("shields complete duration phrases from legacy formatting only in detail", async () => {
  const spell = { legacySpellId: 101 };
  const duration = { id: "spell:101:mechanic:duration" };
  const original = await contentPrisma.spellContent.findUniqueOrThrow({
    where: spell,
    select: { durationRaw: true },
  });
  const facet = await contentPrisma.spellMechanicFacet.findUniqueOrThrow({
    where: duration,
  });
  const previous = process.env.SPELL_READ_SOURCE;
  delete process.env.SPELL_READ_SOURCE;
  try {
    for (const [raw, category, coverage, projected] of [
      [
        "Concentration, up to 1 round/level",
        "concentration",
        "complete",
        "duration_phrase",
      ],
      [
        "Instantaneous; see text",
        "instantaneous",
        "complete",
        "duration_phrase",
      ],
      ["Permanent until triggered", "permanent", "complete", "duration_phrase"],
      ["1 round/3 levels", "timed", "complete", "duration_phrase"],
      ["1 round/level or until discharged", "timed", "partial", "timed"],
      ["1 round/level (D)", "timed", "complete", "timed"],
      ["One day/level (D)", "special", "complete", "special"],
    ] as const) {
      const normalizedText = coverage === "complete" ? raw : null;
      await contentPrisma.spellContent.update({
        where: spell,
        data: { durationRaw: raw },
      });
      await contentPrisma.spellMechanicFacet.update({
        where: duration,
        data: {
          rawText: raw,
          category,
          normalizedText,
          displayCoverage: coverage,
          amount: category === "timed" ? 1 : null,
          unit: category === "timed" ? "round" : null,
          flagsJson: JSON.stringify({
            dismissible: raw.includes("(D)"),
            discharge: raw.includes("discharged"),
            concentration: category === "concentration",
            ...(raw === "1 round/level (D)" ? { perLevel: true } : {}),
          }),
        },
      });
      const result = await request(app).get("/api/spells/101").expect(200);
      expect(result.body.casting).toMatchObject({
        duration: raw,
        mechanics: {
          duration: {
            category: projected,
            normalizedText,
            displayCoverage: coverage,
          },
        },
      });
      const search = await request(app)
        .get("/api/spells/search")
        .query({
          q: "magic",
          rulebookIds: "4",
          durationKeys: category === "special" ? "timed" : category,
        })
        .expect(200);
      expect(
        search.body.items.some((item: { id: number }) => item.id === 101),
      ).toBe(category !== "special");
    }
  } finally {
    if (previous !== undefined) process.env.SPELL_READ_SOURCE = previous;
    await contentPrisma.spellMechanicFacet.update({
      where: duration,
      data: facet,
    });
    await contentPrisma.spellContent.update({ where: spell, data: original });
  }
});
