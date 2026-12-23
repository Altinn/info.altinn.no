import type { Locale } from "@i18n/index";

// Pages the header and footer link to on every page. They live here rather than on the Umbraco start page so the
// header and footer need nothing from Umbraco. When an editor moves or renames one of these pages, change it here.
export interface SiteLinks {
  startAndRunCompany: string;
  help: string;
  schemaOverview: string;
  aboutAltinn: string;
  operationalMessages: string;
  privacy: string;
  accessibility: string;
}

const SITE_LINKS: Record<Locale, SiteLinks> = {
  nb: {
    startAndRunCompany: "/starte-og-drive/",
    help: "/hjelp/",
    schemaOverview: "/skjemaoversikt/",
    aboutAltinn: "/om-altinn/",
    operationalMessages: "/om-altinn/driftsmeldinger/",
    privacy: "/om-altinn/personvern/",
    accessibility: "/om-altinn/tilgjengelighet/",
  },
  nn: {
    startAndRunCompany: "/nn/starte-og-drive/",
    help: "/nn/hjelp/",
    schemaOverview: "/nn/skjemaoversikt/",
    aboutAltinn: "/nn/om-altinn/",
    operationalMessages: "/nn/om-altinn/driftsmeldingar/",
    privacy: "/nn/om-altinn/personvern/",
    accessibility: "/nn/om-altinn/tilgjengelegheit-paa-altinnno/",
  },
  en: {
    startAndRunCompany: "/en/start-and-run-business/",
    help: "/en/help/",
    schemaOverview: "/en/forms-overview/",
    aboutAltinn: "/en/about-altinn/",
    operationalMessages: "/en/about-altinn/service-announcements/",
    privacy: "/en/about-altinn/privacy/",
    accessibility: "/en/about-altinn/accessibility/",
  },
};

export function getSiteLinks(locale: Locale): SiteLinks {
  return SITE_LINKS[locale] ?? SITE_LINKS.nb;
}
