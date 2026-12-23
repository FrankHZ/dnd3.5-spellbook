import { describe, expect, it } from "vitest";
import {
  reportContext,
  getSpellReportSources,
  type ReportableSpell,
} from "./spell-report";

const spell: ReportableSpell = {
  id: 876,
  i18n: {
    name: "天翔之心",
    variant: "chm",
    summary: {
      lang: "zh",
      variant: "chm",
      shortDescription: "Private body must not be copied",
    },
  },
};

describe("spell report context", () => {
  it("excludes spell text, collections and browser state", () => {
    const value = { ...spell, favorites: [666], session: "secret" };
    expect(reportContext(value, "en")).toEqual({
      spellId: spell.id,
      lang: "en",
      frontend: expect.any(String),
      sources: {
        name: "en (canonical)",
        summary: "not displayed",
        body: "en (canonical)",
      },
    });
  });
  it("distinguishes effective name, CHM summary and English body provenance", () => {
    const mixed: ReportableSpell = {
      ...spell,
      i18n: {
        ...spell.i18n,
        variant: "effective",
        description: { text: "SECRET" },
        nameProvenance: {
          schemaVersion: 1,
          acceptedRevision: "r1",
          language: "zh",
          origin: { kind: "chm", sourceKey: "old" },
        },
        bodyProvenance: {
          schemaVersion: 1,
          acceptedRevision: "r1",
          language: "en",
          origin: { kind: "english", sourceKey: null },
        },
      },
    };
    expect(getSpellReportSources(mixed, "zh")).toEqual({
      name: "effective; language=zh; origin=chm",
      summary: "zh/chm",
      body: "effective; language=en; origin=english",
    });
    expect(JSON.stringify(reportContext(mixed, "zh"))).not.toContain("SECRET");
  });

  it("reports actual CHM bodies and canonical fallback without inferring effective", () => {
    const detail = { ...spell, description: { text: "English", html: "" } };
    expect(getSpellReportSources(detail, "zh").body).toBe("en (canonical)");
    expect(
      getSpellReportSources(
        { ...detail, i18n: { ...spell.i18n, description: { text: "中文" } } },
        "zh",
      ).body,
    ).toBe("chm");
    expect(
      getSpellReportSources({ ...spell, i18n: { name: "未知" } }, "zh").name,
    ).toBe("unknown");
  });
});
