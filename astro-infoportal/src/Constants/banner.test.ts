import { describe, expect, it } from "vitest";
import { buildBanner, SITE_BANNER, type SiteBanner } from "./banner";

const banner: SiteBanner = {
  colorTheme: "info",
  badgeText: { nb: "Nyhet", nn: "Nytt", en: "New" },
  message: { nb: "<p>Bokmål</p>", nn: "<p>Nynorsk</p>", en: "<p>English</p>" },
};

describe("buildBanner", () => {
  it("returns null when there is no banner", () => {
    expect(buildBanner("nb", null)).toBeNull();
  });

  it("maps the banner to the BannerBlock view model in the page's language", () => {
    expect(buildBanner("nn", banner)).toEqual({
      message: {
        items: [{ componentName: "RichText", html: "<p>Nynorsk</p>" }],
        componentName: "RichTextArea",
      },
      isActive: true,
      badgeText: "Nytt",
      variant: "strong",
      colorTheme: "info",
      componentName: "BannerBlock",
    });
  });

  it("shows no badge when none is set", () => {
    const { badgeText: _, ...withoutBadge } = banner;
    expect(buildBanner("en", withoutBadge)?.badgeText).toBe("");
  });
});

describe("SITE_BANNER", () => {
  it.each(["nb", "nn", "en"] as const)("has a message in %s", (locale) => {
    if (!SITE_BANNER) return;
    expect(SITE_BANNER.message[locale].trim()).not.toBe("");
  });

  it.each(["nn", "en"] as const)(
    "links to %s pages from the %s message",
    (locale) => {
      if (!SITE_BANNER) return;
      const hrefs = [
        ...SITE_BANNER.message[locale].matchAll(/href="(\/[^"]*)"/g),
      ].map((m) => m[1]);
      for (const href of hrefs)
        expect(href.startsWith(`/${locale}/`)).toBe(true);
    },
  );
});
