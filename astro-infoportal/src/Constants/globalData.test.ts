import { type Locale, t } from "@i18n/index";
import en from "@i18n/locales/en.json";
import nn from "@i18n/locales/nn.json";
import { describe, expect, it } from "vitest";
import { buildMissingTranslationText, getGlobalData } from "./globalData";
import { getSiteLinks } from "./siteLinks";

const LOCALES: Locale[] = ["nb", "nn", "en"];

// The banner is reachable again only through the footer link, and both used to
// hang off a CMS node that exists on the NB start page alone — so nn/en lost
// the banner *and* the way back to it. While the shared banner is not
// editor-controlled, neither may depend on Umbraco.
describe("consent footer link", () => {
  it.each(LOCALES)("is present with no CMS content (%s)", (locale) => {
    expect(getGlobalData(locale).footerViewModel.cookieConsent).toEqual({
      text: t("footer.cookieConsent", locale),
      url: "#informasjonskapsler",
    });
  });

  it("ignores editor-supplied text from Umbraco", () => {
    const startPage = {
      properties: {
        consentBanner: [{ properties: { footerLinkText: "Redaktørtekst" } }],
      },
    };
    const vm = getGlobalData("nb", "/sok/", undefined, {}, startPage);
    expect(vm.footerViewModel.cookieConsent.text).toBe(
      t("footer.cookieConsent", "nb"),
    );
  });
});

describe("buildMissingTranslationText", () => {
  it("returns null when the page is available in the requested language", () => {
    expect(buildMissingTranslationText("nb", "nb")).toBeNull();
    expect(buildMissingTranslationText("nn", "nn")).toBeNull();
    expect(buildMissingTranslationText("en", "en")).toBeNull();
  });

  it("explains the fallback on an english page", () => {
    expect(buildMissingTranslationText("en", "nb")).toBe(
      en["common.missingTranslation"],
    );
  });

  // Issue #648: nynorsk readers read bokmål, so the notice stays off there even
  // though nn/common.missingTranslation is still translated and ready.
  it("stays silent on a nynorsk page that fell back to bokmål", () => {
    expect(buildMissingTranslationText("nn", "nb")).toBeNull();
    expect(nn["common.missingTranslation"]).not.toBe("");
  });
});

describe("header and footer links", () => {
  it.each(LOCALES)("are all present with no CMS content (%s)", (locale) => {
    const { headerViewModel: header, footerViewModel: footer } =
      getGlobalData(locale);
    const site = getSiteLinks(locale);
    const urls = {
      headerStartAndRunCompany: header.startAndRunCompany.url,
      headerHelp: header.helpPage.url,
      headerSchemaOverview: header.schemaOverviewPage.url,
      footerStartAndRunCompany: footer.startAndRunCompany.url,
      footerHelp: footer.helpPage.url,
      footerAboutAltinn: footer.aboutAltinnReference.url,
      footerOperationalMessages: footer.operationalMessagesReference.url,
      footerPrivacy: footer.privacyReference.url,
      footerAccessibility: footer.accessibilityLocation.url,
    };
    expect(urls).toEqual({
      headerStartAndRunCompany: site.startAndRunCompany,
      headerHelp: site.help,
      headerSchemaOverview: site.schemaOverview,
      footerStartAndRunCompany: site.startAndRunCompany,
      footerHelp: site.help,
      footerAboutAltinn: site.aboutAltinn,
      footerOperationalMessages: site.operationalMessages,
      footerPrivacy: site.privacy,
      footerAccessibility: site.accessibility,
    });
    expect(footer.address1).toBe(t("footer.address1", locale));
    expect(footer.address2).toBe(t("footer.address2", locale));
  });

  // The paths of the pages in Umbraco as prod serves them. A typo here is a broken link on every page.
  it("links to the bokmål pages that exist", () => {
    expect(getSiteLinks("nb")).toEqual({
      startAndRunCompany: "/starte-og-drive/",
      help: "/hjelp/",
      schemaOverview: "/skjemaoversikt/",
      aboutAltinn: "/om-altinn/",
      operationalMessages: "/om-altinn/driftsmeldinger/",
      privacy: "/om-altinn/personvern/",
      accessibility: "/om-altinn/tilgjengelighet/",
    });
  });

  it.each(["nn", "en"] as const)(
    "keeps the %s links in that language",
    (locale) => {
      for (const url of Object.values(getSiteLinks(locale))) {
        expect(url.startsWith(`/${locale}/`)).toBe(true);
      }
    },
  );

  it("ignores the links and address on the Umbraco start page", () => {
    const startPage = {
      properties: {
        helpPage: [{ route: { path: "/redaktor-hjelp/" } }],
        address1: "Redaktøradresse",
      },
    };
    const { headerViewModel, footerViewModel } = getGlobalData(
      "nb",
      "/sok/",
      undefined,
      {},
      startPage,
    );
    expect(headerViewModel.helpPage.url).toBe("/hjelp/");
    expect(footerViewModel.address1).toBe(t("footer.address1", "nb"));
  });

  it("points the footer search on help pages at the help page of the locale", () => {
    const vm = getGlobalData(
      "en",
      "/en/search/",
      undefined,
      {},
      undefined,
      "helpQuestionPage",
    );
    expect(vm.footerViewModel.searchUrlBody).toBe("/en/help/");
  });
});
