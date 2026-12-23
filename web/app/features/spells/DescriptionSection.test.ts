import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import DescriptionSection from "./DescriptionSection";

describe("DescriptionSection", () => {
  it("renders prose wrapper and places sourceKey after the description content", () => {
    const html = renderToStaticMarkup(
      createElement(DescriptionSection, {
        description: {
          text: "A fiery explosion.",
          sourceKey: "F.htm#fireball@PH",
          usedFallback: false,
        },
      }),
    );

    const contentIndex = html.indexOf("A fiery explosion.");
    const sourceKeyIndex = html.indexOf("F.htm#fireball@PH");

    expect(html).toContain("app-spell-prose");
    expect(contentIndex).toBeGreaterThan(-1);
    expect(sourceKeyIndex).toBeGreaterThan(contentIndex);
  });
});
