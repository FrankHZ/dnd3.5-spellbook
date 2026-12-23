import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SpellCasting } from "@dnd/contracts";
import { describe, expect, it, vi } from "vitest";

import { MechanicsSection } from "./MechanicSection";

let mockLang = "en";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      language: mockLang,
      resolvedLanguage: mockLang,
    },
  }),
}));

describe("MechanicsSection", () => {
  it("omits empty optional target, effect, and area rows while keeping populated ones", () => {
    mockLang = "en";
    const casting: SpellCasting = {
      castingTime: "1 standard action",
      range: "Long (400 ft. + 40 ft./level)",
      target: null,
      effect: "",
      area: "20-ft.-radius spread",
      duration: "Instantaneous",
      savingThrow: "Reflex half",
      spellResistance: "Yes",
    };

    const html = renderToStaticMarkup(
      createElement(MechanicsSection, { casting }),
    );

    expect(html).toContain("mechanics.casting-time");
    expect(html).toContain("mechanics.range");
    expect(html).not.toContain("mechanics.target");
    expect(html).not.toContain("mechanics.effect");
    expect(html).toContain("mechanics.area");
    expect(html).toContain("20-ft.-radius spread");
    expect(html).toContain("mechanics.duration");
    expect(html).toContain("mechanics.saving-throw");
    expect(html).toContain("mechanics.spell-resistance");
  });

  it("uses a tighter label column in Chinese mode", () => {
    mockLang = "zh";
    const casting: SpellCasting = {
      castingTime: "1 standard action",
      range: "Close",
      target: "One creature",
      effect: null,
      area: null,
      duration: "1 round/level",
      savingThrow: "None",
      spellResistance: "No",
    };

    const html = renderToStaticMarkup(
      createElement(MechanicsSection, { casting }),
    );

    expect(html).toContain("grid-cols-[4.5rem_minmax(0,1fr)]");
    expect(html).toContain("mechanics.target");
    expect(html).not.toContain("mechanics.effect");
    expect(html).not.toContain("mechanics.area");
  });
});
