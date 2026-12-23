import { type Locale, t } from "@i18n/index";

// The banner at the top of every page. Its text is `banner.message` in src/i18n/locales/*.json.
// Here you turn it on or off (null hides it) and choose its color.
// Pages stay in the Cloudflare cache for up to a day after a deploy until the cache is purged.
//
// colorTheme: "company" (dark blue), "info" (light blue), "success" (green), "warning" (yellow) or "danger" (red).
export const SITE_BANNER: SiteBanner | null = {
  colorTheme: "warning",
};

export type BannerColor = "company" | "info" | "success" | "warning" | "danger";

export interface SiteBanner {
  colorTheme: BannerColor;
}

export function buildBanner(
  locale: Locale,
  banner: SiteBanner | null = SITE_BANNER,
) {
  if (!banner) return null;

  return {
    message: {
      items: [{ componentName: "RichText", html: t("banner.message", locale) }],
      componentName: "RichTextArea",
    },
    isActive: true,
    variant: "strong",
    colorTheme: banner.colorTheme,
    componentName: "BannerBlock",
  };
}
