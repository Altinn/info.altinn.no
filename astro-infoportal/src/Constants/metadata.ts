import type { Locale } from "@i18n/index";

export function buildMetadata(umbracoPageData: any, locale: Locale, baseUrl: string) {
  const p = umbracoPageData?.properties ?? {};
  const name = umbracoPageData?.name ?? "";

  const metaTitle = (p.metaTitle as string) || name;
  const title = metaTitle ? `Altinn - ${metaTitle}` : "Altinn";

  return {
    htmlLanguage: locale,
    title,
    metaDescription: (p.metaDescription as string) || "",
    metaKeywords: (p.metaKeywords as string) || "",
    canonicalUrl: (p.canonicalUrl as string) || baseUrl + umbracoPageData?.route?.path,
    cmsPageId: buildCmsPageId(umbracoPageData, locale),
  };
}

// Siteimprove appends this to the backoffice's document edit URL to link to the page, so it has the same form as
// the end of that URL. `contentLocale` is the language of the content, which can differ from that of the page's URL.
export function buildCmsPageId(umbracoPageData: any, contentLocale: Locale) {
  return umbracoPageData?.id ? `${umbracoPageData.id}/${contentLocale}` : "";
}
