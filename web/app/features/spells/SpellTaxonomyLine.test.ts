import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SpellTaxonomyLine } from "./SpellTaxonomyLine";

describe("SpellTaxonomyLine", () => {
  it("formats school and English descriptors in classic rulebook notation", () => {
    const html = renderToStaticMarkup(
      createElement(SpellTaxonomyLine, {
        schoolText: "Evocation",
        descriptors: ["Fire", "Light"],
        lang: "en",
      }),
    );

    expect(html).toContain("Evocation");
    expect(html).toContain("[Fire, Light]");
  });

  it("uses Chinese list punctuation for Chinese descriptors and omits brackets when empty", () => {
    const withDescriptors = renderToStaticMarkup(
      createElement(SpellTaxonomyLine, {
        schoolText: "咒法系 (召唤)",
        descriptors: ["火焰", "光亮"],
        lang: "zh",
      }),
    );
    const withoutDescriptors = renderToStaticMarkup(
      createElement(SpellTaxonomyLine, {
        schoolText: "预言系",
        descriptors: [],
        lang: "zh",
      }),
    );

    expect(withDescriptors).toContain("咒法系 (召唤)");
    expect(withDescriptors).toContain("[火焰、光亮]");
    expect(withoutDescriptors).toContain("预言系");
    expect(withoutDescriptors).not.toContain("[");
  });
});
