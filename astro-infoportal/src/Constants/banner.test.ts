import en from "@i18n/locales/en.json";
import nn from "@i18n/locales/nn.json";
import { describe, expect, it } from "vitest";
import { buildBanner } from "./banner";

describe("buildBanner", () => {
  it("returns null when the banner is off", () => {
    expect(buildBanner("nb", null)).toBeNull();
  });

  it("takes the message from the page's language", () => {
    expect(buildBanner("nn", { colorTheme: "info" })).toEqual({
      message: {
        items: [{ componentName: "RichText", html: nn["banner.message"] }],
        componentName: "RichTextArea",
      },
      isActive: true,
      variant: "strong",
      colorTheme: "info",
      componentName: "BannerBlock",
    });
  });
});

describe("banner.message", () => {
  it.each([
    ["nn", nn],
    ["en", en],
  ])("links to %s pages in that language", (locale, translations) => {
    const hrefs = [
      ...translations["banner.message"].matchAll(/href="(\/[^"]*)"/g),
    ].map((match) => match[1]);
    for (const href of hrefs) expect(href.startsWith(`/${locale}/`)).toBe(true);
  });
});
