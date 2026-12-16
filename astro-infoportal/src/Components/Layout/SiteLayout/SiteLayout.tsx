import {
  CookieBanner,
  DsAlert,
  Layout,
  RootProvider,
  SkyraSurvey,
  useConsent,
} from "@altinn/altinn-components";
import { useEffect, useRef, useState } from "react";
import * as Components from "../../../App.Components";
import "@altinn/altinn-components/dist/global.css";
import "@digdir/designsystemet-theme";
import "@digdir/designsystemet-css";
import {
  CONSENT_REOPEN_HASH,
  deleteLegacyConsentCookie,
  loadSiteimprove,
  trackFormLinkClicks,
} from "@utils/consent";
import { deleteLegacyBannerDismissals } from "@utils/legacyBannerDismissal";
import useSidebarConfig from "../../Shared/PageSidebar/useSidebarConfig";
import useFooterConfig from "../Footer/useFooterConfig";
import { useLanguagePreference } from "../Header/hooks/useLanguagePreference";
import useHeaderConfig from "../Header/useHeaderConfig";
import type { SiteLayoutProps } from "./SiteLayout.types";
import { useBannerHeight } from "./useBannerHeight";
import { useHashScroll } from "./useHashScroll";
import "./SiteLayout.scss";
import { SkipLink } from "@digdir/designsystemet-react";
import BannerBlock from "../../../Components/Blocks/BannerBlock/BannerBlock";
import { UiLanguageProvider } from "../../Shared/UiLanguage/UiLanguage";

const SiteLayout = ({
  child,
  headerViewModel,
  footerViewModel,
  pageSidebarViewModel,
  skipLinkText,
  missingTranslationText,
  locale,
  contentLocale,
}: SiteLayoutProps) => {
  const Comp = child ? (Components as any)[child.componentName] : null;

  // Issue #713 (WCAG 3.1.2). A page with no variant in the requested language
  // renders bokmål content, and <html lang> follows that content (issue #555),
  // so the English chrome around it would be read with Norwegian phonetics.
  // Tag the chrome with the language it is actually written in, and hand the
  // content region back the language it fell back to. Both stay undefined —
  // rendering no attribute at all — whenever the page really is translated.
  const hasLocaleFallback =
    !!locale && !!contentLocale && locale !== contentLocale;
  const uiLang = hasLocaleFallback ? locale : undefined;
  const contentLang = hasLocaleFallback ? contentLocale : undefined;

  // Scroll to a #section target on cold loads once layout has settled.
  useHashScroll();

  // Issue #576: keep --altinn-banner-height in sync so the actor-selector drawer
  // offsets below the banner instead of hiding the global-menu row.
  useBannerHeight();

  const { consent, isAnswered, acceptAll, rejectAll, clear } = useConsent();
  const [hydrated, setHydrated] = useState(false);
  // Set by open() so the focus effect only fires on an explicit reopen
  // (footer / personvern / programmatic), not when the banner first appears.
  const focusOnOpenRef = useRef(false);

  const openCookieBanner = () => {
    clear();
    focusOnOpenRef.current = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (window.location.hash === `#${CONSENT_REOPEN_HASH}`) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }
  };

  // Config from hooks
  const { headerProps, color } = useHeaderConfig(
    headerViewModel || ({} as any),
    locale,
  );

  // Client-side locale auto-select from the profile (never SSR — cached per URL).
  useLanguagePreference(headerViewModel?.menuLanguageList);
  const footerProps = useFooterConfig(
    footerViewModel || ({} as any),
    openCookieBanner,
  );
  // The sidebar is built from the same Umbraco tree as the page content, but
  // the library renders it outside <main>, so its labels carry the content
  // language themselves (issue #713).
  const sidebarConfig = useSidebarConfig(pageSidebarViewModel, {
    lang: contentLang,
  });

  // Pages that have their own width constraints and should not be constrained by layout
  const exludedPages = [
    "StartPage",
    "SchemaOverviewPage",
    "SectionPage",
    "ThemePage",
    "SubsidyOverviewPage",
    "ProviderPage",
  ];
  const shouldConstrainWidth =
    child && !exludedPages.includes(child.componentName);
  const hasSidebar = !!sidebarConfig;

  const contentColor: "company" = "company";
  // /preview is shown in an iframe in the Umbraco backoffice. Editors want to
  // see the page itself there, so the cookie banner and the site-wide notice
  // banner are left out.
  const isPreview = !!headerViewModel?.isPreview;
  const shouldShowCookieBanner = !isPreview && hydrated && !isAnswered;

  // Client-only: the page is edge-cached per URL, so visibility must never be
  // decided at SSR. Show only when a (re)decision is needed.
  useEffect(() => {
    deleteLegacyConsentCookie();
    deleteLegacyBannerDismissals();
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!consent.statistics) return;
    loadSiteimprove();
    return trackFormLinkClicks();
  }, [consent.statistics]);

  // Reopen on direct hash visits. Footer clicks are wired through FooterLink's
  // own onClick support from altinn-components.
  useEffect(() => {
    if (window.location.hash === `#${CONSENT_REOPEN_HASH}`) openCookieBanner();
  }, []);

  // After an explicit reopen, move focus to the banner so keyboard and
  // screen-reader users land on it (announced via aria-labelledby).
  useEffect(() => {
    if (shouldShowCookieBanner && focusOnOpenRef.current) {
      focusOnOpenRef.current = false;
      const banner = document.querySelector<HTMLElement>(".consent-banner");
      banner?.setAttribute("tabindex", "-1");
      banner?.focus();
    }
  }, [shouldShowCookieBanner]);

  const acceptCookieConsent = () => {
    acceptAll();
  };
  const rejectCookieConsent = () => {
    rejectAll();
  };

  return (
    <RootProvider languageCode={locale}>
      {/* uiLang also reaches the interface strings rendered inside the bokmål
          content region, which cannot inherit it from the wrapper below. */}
      <UiLanguageProvider lang={uiLang}>
        {/* Carries the chrome's own language when the content fell back;
            wraps the whole tree so the banner/layout sibling rules in
            BannerBlock.scss keep matching. */}
        <div lang={uiLang}>
          {shouldShowCookieBanner && (
            <CookieBanner
              className="consent-banner"
              onAccept={acceptCookieConsent}
              onReject={rejectCookieConsent}
            />
          )}
          <SkipLink className="site-layout__skip-link" href="#main-content">
            {skipLinkText}
          </SkipLink>
          {/* Headless: loads the SRI-pinned Skyra SDK and follows the statistics
              consent decision. Renders nothing, so SSR output is unchanged and
              the edge-cached HTML stays identical for every visitor. */}
          <SkyraSurvey consent={consent.statistics} />
          {!isPreview && headerViewModel?.banner && (
            <BannerBlock {...headerViewModel.banner} />
          )}
          <Layout
            color={color}
            header={headerViewModel ? headerProps : undefined}
            footer={footerProps}
            content={{ color: contentColor }}
            {...(sidebarConfig ? { sidebar: sidebarConfig } : {})}
            theme="default"
          >
            {missingTranslationText && (
              <div
                className={`layout-content-constrained${
                  hasSidebar ? " layout-content-constrained--sidebar" : ""
                } site-layout__missing-translation`}
              >
                {/* DsAlert, not the altinn-components Alert: that one always renders
                    a heading element, and an empty heading both trips the
                    :empty safety net below and swallows the info icon, which
                    .ds-alert hangs off the first-child heading. Headingless is the
                    shape Designsystemet documents for a one-line notice. */}
                <DsAlert data-color="info">{missingTranslationText}</DsAlert>
              </div>
            )}
            {shouldConstrainWidth ? (
              <div
                lang={contentLang}
                className={`layout-content-constrained${
                  hasSidebar ? " layout-content-constrained--sidebar" : ""
                }`}
              >
                <Comp {...child} />
              </div>
            ) : (
              child && (
                <div lang={contentLang}>
                  <Comp {...child} />
                </div>
              )
            )}
          </Layout>
        </div>
      </UiLanguageProvider>
    </RootProvider>
  );
};

export default SiteLayout;
