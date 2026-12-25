import type { SpellMechanicDetailFacet } from "@dnd/contracts";
import { describe, expect, it } from "vitest";

import english from "../../../public/locales/en/spell-mechanic-vocabulary.json";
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
    ["target", "Willing living creature touched", "接触到的自愿活物", "creature"],
    ["target", "Up to one creature/level", "每等级至多一个生物", "creature"],
    [
      "target",
      "One creature/level, no two of which are more than 30 ft. apart",
      "每等级一个生物，任意两个之间相距不超过 30 尺",
      "creature",
    ],
    [
      "area",
      "20-ft.-radius emanation centered on a point in space",
      "以空间中一点为中心、半径 20 尺的弥漫",
      "emanation",
    ],
    [
      "area",
      "Up to two 10-ft. cubes/level (S)",
      "每等级至多两个边长 10 尺的立方体（可塑形）",
      "text",
    ],
    ["area", "20-ft.-radius spread", "半径 20 尺的扩散", "spread"],
    ["area", "20-ft.-radius burst", "半径 20 尺的爆发", "burst"],
    [
      "effect",
      "Two or more summoned creatures, no two of which can be more than 30 ft. apart",
      "两个或更多召唤生物，任意两个之间相距不超过 30 尺",
      "creature",
    ],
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

  it("keeps both size limits and all alternatives together", () => {
    const raw = english["mechanics.values.phrases.effect.wall-or-sphere"]
      .replace("{{side}}", "10")
      .replace("{{radius}}", "5")
      .replace("{{levels}}", "2");
    const display = (value: string) =>
      getSpellMechanicDisplayValue({
        field: "effect",
        language: "zh",
        raw: value,
        facet: facet({ category: "area", normalizedText: value }),
        t,
      });
    expect(display(raw)).toBe(
      "直墙（每等级至多一个边长 10 尺的方格），或球体或半球体（半径每 2 等级至多 5 尺）",
    );
    const qualified = raw + " except underground";
    expect(display(qualified)).toBe(qualified);
  });

  it("keeps extra conditions and field mismatches in the raw text", () => {
    for (const [field, raw] of [
      ["target", "Willing living creature touched except allies"],
      ["effect", "One creature/level"],
      ["area", "20-ft.-radius spread (S)"],
    ] as const) {
      const options = { field, raw, language: "zh", t };
      expect(
        getSpellMechanicDisplayValue({
          ...options,
          facet: facet({ category: "creature", normalizedText: raw }),
        }),
      ).toBe(raw);
    }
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
