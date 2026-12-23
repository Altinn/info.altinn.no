import type { PlatformEndpoints } from "@api/altinn/environments";
import { resolveEnvironment } from "@api/altinn/environments";
import {
  buildMenuLanguageList,
  type CultureRoutes,
} from "@constants/languages";
import { SearchContext } from "@constants/searchContext";
import { CONSENT_REOPEN_HASH } from "@utils/consent";
import { getSiteLinks } from "@constants/siteLinks";
import { buildBanner } from "@constants/banner";
import { type Locale, t } from "@i18n/index";

// Old-portal behaviour, restored: a page with no variant in the requested
// language renders its NB content (see `contentLocale` in [...slug].astro), and
// the reader is told so rather than being left to wonder why the page turned
// Norwegian. Returns null on any page that really is translated — the notice
// must never appear when nothing fell back.
//
// English only, by editorial decision (issue #648): nynorsk readers read bokmål,
// so the notice is noise there, and språklova requires many of these pages to
// exist in both målformer — a notice sitting on one for years reads as an
// excuse rather than help. The nn translation is kept in the locale files so the
// decision can be reversed without re-translating.
//
// This is page-level, matching the old portal. Individual fields that fall back
// on an otherwise-translated page (e.g. an untranslated driftsmelding on the
// localised front page, issue #672) are deliberately not covered: the page is
// translated, so a whole-page notice would misrepresent it.
export function buildMissingTranslationText(
  locale: Locale,
  contentLocale: Locale,
): string | null {
  if (locale !== "en" || locale === contentLocale) return null;
  return t("common.missingTranslation", locale);
}

export function getGlobalData(
  locale: Locale = "nb",
  searchPageUrl = "/sok/",
  endpoints: PlatformEndpoints = resolveEnvironment(null),
  cultures: CultureRoutes = {},
  currentPageContentType?: string,
  currentPath?: string,
  contentLocale: Locale = locale,
) {
  const afBase = endpoints.afBaseUrl.replace(/\/$/, "");
  const amUiBase = endpoints.amUiBaseUrl.replace(/\/$/, "");
  const platformBase = endpoints.platformBaseUrl.replace(/\/$/, "");
  const links = getSiteLinks(locale);

  return {
    headerViewModel: {
      banner: buildBanner(locale),
      startAndRunCompany: {
        text: t("header.startAndRunCompany", locale),
        url: links.startAndRunCompany,
      },
      helpPage: { text: t("header.help", locale), url: links.help },
      loginPage: { text: t("header.login", locale), url: `${afBase}/` },
      schemaOverviewPage: {
        text: t("header.allSchemas", locale),
        url: links.schemaOverview,
      },
      inboxPage: { text: t("header.inbox", locale), url: `${afBase}/` },
      accessManagementPage: {
        text: t("header.accessManagement", locale),
        url: `${amUiBase}/accessmanagement/ui`,
      },
      profilePage: {
        text: t("header.profile", locale),
        url: `${afBase}/profile`,
      },
      partiesPage: {
        text: t("header.parties", locale),
        url: `${afBase}/profile/parties`,
      },
      notificationsPage: {
        text: t("header.notifications", locale),
        url: `${afBase}/profile/notifications`,
      },
      savedSearchesPage: {
        text: t("header.savedSearches", locale),
        url: `${afBase}/profile/saved-searches`,
      },
      logOutPage: {
        text: t("header.logout", locale),
        url: `${platformBase}/authentication/api/v1/logout`,
      },
      startPage: { text: "", url: "/" },
      loggedInAsText: t("header.loggedInAs", locale),
      backButtonText: t("header.back", locale),
      chooseLanguageText: t("header.chooseLanguage", locale),
      menuLanguageList: buildMenuLanguageList(locale, cultures, currentPath),
      shortcutText: t("header.shortcuts", locale),
      menuText: t("header.menu", locale),
      searchTextPlaceholder: t("header.searchPlaceholder", locale),
      searchMenuText: t("header.searchAltinnNo", locale),
      searchPageUrl,
      suggestionsTitle: t("header.suggestions", locale),
      useSearchSuggestions: false,
      dateOfBirthText: t("header.dateOfBirth", locale),
      orgNrText: t("header.orgNr", locale),
      hostBaseUrl: endpoints.hostBaseUrl,
      isPreview: (currentPath === "/preview")
    },
    footerViewModel: {
      startAndRunCompany: {
        text: t("footer.startAndRunCompany", locale),
        url: links.startAndRunCompany,
      },
      helpPage: { text: t("footer.helpAndContact", locale), url: links.help },
      address1: t("footer.address1", locale),
      address2: t("footer.address2", locale),
      aboutAltinnReference: {
        text: t("footer.aboutAltinn", locale),
        url: links.aboutAltinn,
      },
      operationalMessagesReference: {
        text: t("footer.operationalMessages", locale),
        url: links.operationalMessages,
      },
      privacyReference: { text: t("footer.privacy", locale), url: links.privacy },
      accessibilityLocation: {
        text: t("footer.accessibility", locale),
        url: links.accessibility,
      },
      // Always present. The shared banner is not editor-controlled in v1, so
      // the label comes from our own i18n — altinn-components ships the banner
      // copy but no footer label. A missing CMS node must never remove the
      // only way back to the banner.
      cookieConsent: {
        text: t("footer.cookieConsent", locale),
        url: `#${CONSENT_REOPEN_HASH}`,
      },
      searchContext:
        currentPageContentType === "schemaOverviewPage"
          ? SearchContext.Schema
          : "",
      searchPageUrl,
      searchUrlBody: isHelpPageType(currentPageContentType)
        ? links.help
        : searchPageUrl,
    },
    skipLinkText: t("common.skipToContent", locale),
    missingTranslationText: buildMissingTranslationText(locale, contentLocale),
    locale,
    contentLocale,
  };
}

const HELP_PAGE_CONTENT_TYPES = new Set([
  "helpLandingPage",
  "helpDrilldownPage",
  "helpStartPage",
  "helpQuestionPage",
  "helpProcessArticlePage",
  "helpSearchPage",
]);

function isHelpPageType(contentType: string | undefined): boolean {
  return contentType ? HELP_PAGE_CONTENT_TYPES.has(contentType) : false;
}
