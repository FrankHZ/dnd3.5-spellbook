import type { SpellMechanicDetailFacet } from "@dnd/contracts";
import { describe, expect, it } from "vitest";

import vocabulary from "../../../public/locales/zh/spell-mechanic-vocabulary.json";

import {
  getSpellMechanicDisplayValue,
  type SpellMechanicDisplayTranslator,
} from "./spell-mechanics";

const messages: Record<string, string> = vocabulary;

const t: SpellMechanicDisplayTranslator = (key, options) => {
  const template = messages[key] ?? String(options.defaultValue ?? key);
  return Object.entries(options).reduce(
    (value, [name, replacement]) =>
      value.replaceAll(`{{${name}}}`, String(replacement)),
    template,
  );
};

function facet(
  values: Partial<SpellMechanicDetailFacet> = {},
): SpellMechanicDetailFacet {
  return {
    category: "standard_action",
    amount: 1,
    unit: "action",
    flags: {},
    normalizedText: "1 standard action",
    displayCoverage: "complete",
    ...values,
  };
}

describe("spell mechanic display", () => {
  it.each([
    ["target", "You", "你", "text"],
    ["target", "One creature", "一个生物", "creature"],
    ["target", "Creature touched", "接触到的生物", "creature"],
    ["target", "One living creature", "一个活物", "creature"],
    ["target", "Living creature touched", "接触到的活物", "creature"],
    ["target", "Weapon touched", "接触到的武器", "text"],
    ["target", "Caster", "施法者", "text"],
    ["effect", "Ray", "射线", "ray"],
    ["effect", "Magical sensor", "魔法感应器", "text"],
    ["effect", "One summoned creature", "一个召唤生物", "creature"],
    ["area", "Cone", "锥形", "text"],
    ["area", "Cone-shaped burst", "锥形爆发", "burst"],
    ["area", "Cone-shaped emanation", "锥形弥漫", "emanation"],
    ["range", "Melee attack", "近战攻击", "special"],
    ["range", "Personal or touch", "自身或接触", "personal_or_touch"],
    ["range", "Personal and touch", "自身和接触", "personal_and_touch"],
    ["range", "Personal or touch", "自身或接触", "personal"],
    ["range", "Personal and touch", "自身和接触", "personal"],
    ["range", "Personal", "自身", "personal"],
    ["savingThrow", "See text", "见正文", "special"],
  ] as const)(
    "renders %s: %s only with complete metadata",
    (field, raw, expected, category) => {
      const options = { field, raw, t, language: "zh" };
      const value = facet({
        category,
        normalizedText: raw,
        amount: null,
        unit: null,
      });
      expect(getSpellMechanicDisplayValue({ ...options, facet: value })).toBe(
        expected,
      );
      expect(
        getSpellMechanicDisplayValue({
          ...options,
          facet: value,
          language: "en",
        }),
      ).toBe(raw);
      expect(
        getSpellMechanicDisplayValue({ ...options, facet: undefined }),
      ).toBe(raw);
      for (const displayCoverage of ["partial", "review"] as const) {
        expect(
          getSpellMechanicDisplayValue({
            ...options,
            facet: { ...value, displayCoverage },
          }),
        ).toBe(raw);
      }
    },
  );

  it.each([
    ["Concentration, up to 1 round/level (D)", "专注，最长1轮/等级（可解除）"],
    ["Concentration + 1 round/level", "专注，另加1轮/等级"],
    [
      "Concentration (maximum of 1 round/level) plus 1 round",
      "专注（最长1轮/等级），另加1轮",
    ],
    [
      "Concentration, up to 1 round/level + 1 round",
      "专注（最长1轮/等级），另加1轮",
    ],
    ["1 round/2 levels", "每2个等级1轮"],
    ["1 round/3 levels", "每3个等级1轮"],
    ["1d4+1 rounds", "1d4+1轮"],
    [
      "1 hour/level (D) or until discharged",
      "1小时/等级（可解除），或直至耗散",
    ],
    ["1 hour/level (D) or until expended", "1小时/等级（可解除），或直至耗尽"],
    ["1 round/level, or until discharged", "1轮/等级，或直至耗散"],
    [
      "Permanent until triggered, then 1 round/level",
      "永久（直至触发），之后持续1轮/等级",
    ],
    ["1 round/level (D); see text", "1轮/等级（可解除），见正文"],
    ["One day/level (D)", "1天/等级（可解除）"],
  ])("keeps all clauses of %s in the duration value", (text, expected) => {
    const raw = text.toUpperCase();
    const options = { field: "duration", raw, t, language: "zh" } as const;
    const value = facet({ category: "duration_phrase", normalizedText: text });
    expect(getSpellMechanicDisplayValue({ ...options, facet: value })).toBe(
      expected,
    );
    expect(
      getSpellMechanicDisplayValue({
        ...options,
        facet: value,
        language: "en",
      }),
    ).toBe(text);
    expect(getSpellMechanicDisplayValue({ ...options, facet: undefined })).toBe(
      raw,
    );
    for (const displayCoverage of ["partial", "review"] as const) {
      expect(
        getSpellMechanicDisplayValue({
          ...options,
          facet: { ...value, displayCoverage },
        }),
      ).toBe(raw);
    }
  });

  it.each([
    ["range", "close", "Close (25 ft + 5 ft / level)"],
    ["range", "medium", "Medium or touch"],
    ["duration", "concentration", "Concentration, up to 4 turns"],
    ["duration", "timed", "1 round/4 levels"],
    ["duration", "permanent", "Permanent until triggered twice"],
  ] as const)("keeps unknown %s wording under %s", (field, category, raw) => {
    expect(
      getSpellMechanicDisplayValue({
        field,
        raw,
        t,
        language: "zh",
        facet: facet({
          category,
          normalizedText: raw,
          amount: 1,
          unit: "round",
        }),
      }),
    ).toBe(raw);
  });

  it("keeps unfamiliar compound ranges even when classified as personal", () => {
    const raw = "Personal or another range";
    expect(
      getSpellMechanicDisplayValue({
        field: "range",
        raw,
        language: "zh",
        t,
        facet: facet({ category: "personal", normalizedText: raw }),
      }),
    ).toBe(raw);
  });

  it("formats complete structured mechanics for Chinese display", () => {
    expect(
      getSpellMechanicDisplayValue({
        field: "castingTime",
        raw: "1 standard action",
        facet: facet(),
        language: "zh",
        t,
      }),
    ).toBe("1个标准动作");

    expect(
      getSpellMechanicDisplayValue({
        field: "range",
        raw: "Medium (100 ft. + 10 ft./level)",
        facet: facet({
          category: "medium",
          amount: null,
          unit: null,
          normalizedText: "Medium (100 ft. + 10 ft./level)",
        }),
        language: "zh-CN",
        t,
      }),
    ).toBe("中距（100 尺 + 10 尺/等级）");

    expect(
      getSpellMechanicDisplayValue({
        field: "duration",
        raw: "1 round/level (D)",
        facet: facet({
          category: "timed",
          amount: 1,
          unit: "round",
          flags: { perLevel: true, dismissible: true },
          normalizedText: "1 round/level (D)",
        }),
        language: "zh",
        t,
      }),
    ).toBe("1轮/等级（可解除）");
  });

  it("formats save and resistance qualifiers without relying on English text", () => {
    expect(
      getSpellMechanicDisplayValue({
        field: "savingThrow",
        raw: "Will negates (harmless)",
        facet: facet({
          category: "will",
          amount: null,
          unit: null,
          flags: { negates: true, harmless: true },
          normalizedText: "Will negates (harmless)",
        }),
        language: "zh",
        t,
      }),
    ).toBe("意志，通过则无效（无害）");

    expect(
      getSpellMechanicDisplayValue({
        field: "spellResistance",
        raw: "No",
        facet: facet({
          category: "no",
          amount: null,
          unit: null,
          normalizedText: "No",
        }),
        language: "zh",
        t,
      }),
    ).toBe("不可用");
  });

  it("uses normalized English only for complete facets", () => {
    expect(
      getSpellMechanicDisplayValue({
        field: "castingTime",
        raw: "1 Standard Action",
        facet: facet(),
        language: "en",
        t,
      }),
    ).toBe("1 standard action");

    expect(
      getSpellMechanicDisplayValue({
        field: "castingTime",
        raw: "1 standard action, or longer",
        facet: facet({
          normalizedText: null,
          displayCoverage: "partial",
        }),
        language: "zh",
        t,
      }),
    ).toBe("1 standard action, or longer");
  });

  it("falls back to raw text for unsupported complete categories", () => {
    expect(
      getSpellMechanicDisplayValue({
        field: "target",
        raw: "One creature per level",
        facet: facet({
          category: "creature",
          amount: null,
          unit: null,
          normalizedText: "One creature per level",
        }),
        language: "zh",
        t,
      }),
    ).toBe("One creature per level");
  });
});
