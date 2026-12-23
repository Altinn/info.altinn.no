import type { Locale } from "@i18n/index";

// The banner at the top of every page. Change it with a pull request: set `SITE_BANNER` to null to hide it.
// Pages stay in the Cloudflare cache for up to a day after a deploy until the cache is purged.
//
// - colorTheme: "company" (dark blue), "info" (light blue), "success" (green), "warning" (yellow) or "danger" (red).
// - badgeText: a short label before the message, such as "Nyhet". Leave it out for none.
// - message: HTML for each language. Links within the site start with the language prefix, such as /nn/ or /en/.
export const SITE_BANNER: SiteBanner | null = {
  colorTheme: "warning",
  message: {
    nb: '<p>Altinn-rollene fases ut nå. <a href="/nyheter/altinn-rollene-fases-ut-innen-nyttaar-soerg-for-at-relevante-fullmakter-blir-med-videre/" class="ds-link">Sørg for at rette personer har fullmakt</a>.</p>',
    nn: '<p>Altinn-rollene blir fasa ut no. <a href="/nn/nyheiter/altinn-rollene-blir-fasa-ut-innan-nyttaar-soerg-for-at-relevante-fullmakter-blir-med-vidare/" class="ds-link">Sørg for at rette personar har fullmakt</a>.</p>',
    en: '<p>The Altinn roles are ending. <a href="/en/news/altinn-roles-are-being-phased-out-by-the-new-year-make-sure-relevant-authorisations-are-carried-over/" class="ds-link">Make sure the right people have power of attorney</a>.</p>',
  },
};

export type BannerColor = "company" | "info" | "success" | "warning" | "danger";

export interface SiteBanner {
  colorTheme: BannerColor;
  badgeText?: Record<Locale, string>;
  message: Record<Locale, string>;
}

export function buildBanner(
  locale: Locale,
  banner: SiteBanner | null = SITE_BANNER,
) {
  if (!banner) return null;

  return {
    message: {
      items: [{ componentName: "RichText", html: banner.message[locale] }],
      componentName: "RichTextArea",
    },
    isActive: true,
    badgeText: banner.badgeText?.[locale] ?? "",
    variant: "strong",
    colorTheme: banner.colorTheme,
    componentName: "BannerBlock",
  };
}
