import request from "supertest";
import { app } from "#server/app";
import { contentPrisma } from "#server/lib/content-prisma-client";

it("adds only the exact whole translation to normalized detail", async () => {
  const previous = process.env.SPELL_READ_SOURCE;
  delete process.env.SPELL_READ_SOURCE;
  const spell = { legacySpellId: 101 };
  const where = { id: "spell:101:mechanic:casting_time" };
  const original = await contentPrisma.spellContent.findUniqueOrThrow({
    where: spell,
    select: { castingTimeRaw: true },
  });
  const facet = await contentPrisma.spellMechanicFacet.findUniqueOrThrow({ where });
  const detail = async () => (await request(app).get("/api/spells/101").expect(200)).body;
  const search = async () =>
    (
      await request(app)
        .get("/api/spells/search")
        .query({ q: "magic", rulebookIds: "4", castingTimeKeys: "standard_action" })
        .expect(200)
    ).body.items;
  const rawText = "Before sunrise";
  try {
    await contentPrisma.spellContent.update({ where: spell, data: { castingTimeRaw: rawText } });
    await contentPrisma.spellMechanicFacet.update({
      where,
      data: {
        rawText,
        displayCoverage: "review",
        normalizedText: null,
        reviewStatus: "review",
        flagsJson: '{"fixture":true}',
      },
    });
    const old = await detail();
    const filtered = await search();
    expect(old.casting.castingTime).toBe(rawText);
    expect(old.casting.mechanics.castingTime.translationZh).toBeUndefined();
    await contentPrisma.$executeRaw`CREATE TABLE SpellMechanicTranslation (
      spellId TEXT NOT NULL, mechanicType TEXT NOT NULL, rawText TEXT NOT NULL, zh TEXT NOT NULL,
      PRIMARY KEY (spellId, mechanicType)
    ) WITHOUT ROWID`;
    await contentPrisma.$executeRaw`INSERT INTO SpellMechanicTranslation VALUES
      ('spell:1','casting_time',${rawText},'其他法术'),
      ('spell:101','area',${rawText},'其他字段'),
      ('spell:101','range','Medium','完整词条')`;
    expect(await detail()).toEqual(old);
    await contentPrisma.$executeRaw`INSERT INTO SpellMechanicTranslation VALUES
      ('spell:101','casting_time',${rawText},'日出前')`;
    const translated = await detail();
    const current = translated.casting.mechanics.castingTime;
    expect(current.translationZh).toEqual({ rawText, text: "日出前" });
    // The rest is the exact response consumed by legacy clients.
    delete current.translationZh;
    expect(translated).toEqual(old);
    expect(await search()).toEqual(filtered);

    await contentPrisma.spellMechanicFacet.update({
      where,
      data: { displayCoverage: "partial", reviewStatus: "accepted" },
    });
    expect((await detail()).casting.mechanics.castingTime.translationZh.text).toBe("日出前");
    await contentPrisma.spellContent.update({ where: spell, data: { castingTimeRaw: rawText + " " } });
    expect((await detail()).casting.mechanics.castingTime.translationZh).toBeUndefined();
    await contentPrisma.spellContent.update({ where: spell, data: { castingTimeRaw: rawText } });
    await contentPrisma.spellMechanicFacet.update({ where, data: { rawText: rawText.toLowerCase() } });
    expect((await detail()).casting.mechanics.castingTime.translationZh).toBeUndefined();
  } finally {
    if (previous !== undefined) process.env.SPELL_READ_SOURCE = previous;
    await contentPrisma.$executeRaw`DROP TABLE IF EXISTS SpellMechanicTranslation`;
    await contentPrisma.spellMechanicFacet.update({ where, data: facet });
    await contentPrisma.spellContent.update({ where: spell, data: original });
  }
});
