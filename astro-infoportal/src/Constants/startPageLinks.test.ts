import {describe, expect, it} from "vitest";
import {buildBanner} from "./startPageLinks";

const makeBanner = (overrides: Record<string, unknown> = {}) => [
  {
    properties: {
      isActive: true,
      badgeText: "Nyhet",
      colorTheme: "lyseblå",
      message: {
        items: [{html: "<p>Altinn er fornyet. <a href='/x'>Les mer</a></p>"}],
      },
      ...overrides,
    },
  },
];

describe("buildBanner", () => {
  it("returns null when there is no banner value", () => {
    expect(buildBanner(null)).toBeNull();
    expect(buildBanner(undefined)).toBeNull();
    expect(buildBanner([])).toBeNull();
  });

  it("returns null when the message has no items", () => {
    expect(buildBanner(makeBanner({message: {items: []}}))).toBeNull();
  });

  it("maps a valid banner to the BannerBlock view model", () => {
    const result = buildBanner(makeBanner());
    expect(result).toMatchObject({
      isActive: true,
      badgeText: "Nyhet",
      variant: "strong",
      componentName: "BannerBlock",
      message: {componentName: "RichTextArea"},
    });
    expect(result?.message.items).toHaveLength(1);
  });

  it.each([
    ["Blå", "company"],
    ["Lyseblå", "info"],
    ["Grønn", "success"],
    ["Gul", "warning"],
    ["Rød", "danger"],
    [" rød ", "danger"],
  ])("maps the editor's color %j to %j", (label, color) => {
    expect(
      buildBanner(makeBanner({colorTheme: label}))?.colorTheme,
    ).toBe(color);
  });

  it.each([undefined, null, "", "Lilla"])(
    "falls back to the company color for %j",
    (label) => {
      expect(
        buildBanner(makeBanner({colorTheme: label}))?.colorTheme,
      ).toBe("company");
    },
  );

  it("coerces isActive to a boolean and defaults badgeText to empty string", () => {
    const result = buildBanner(
      makeBanner({isActive: undefined, badgeText: undefined}),
    );
    expect(result?.isActive).toBe(false);
    expect(result?.badgeText).toBe("");
  });
});
