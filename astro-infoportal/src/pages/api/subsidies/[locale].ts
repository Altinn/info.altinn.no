import { jsonResponse } from "@api/altinn/client";
import { fetchSubsidyOverview } from "@api/umbraco/subsidyOverview";
import type { Locale } from "@i18n/index";
import type { APIRoute } from "astro";

// Only pages cached before the support schemes moved into the page props still call this. Remove it a day after
// the deploy, when those pages have expired at the edge and in browsers.

const SUPPORTED_LOCALES = new Set(["nb", "nn", "en"]);

function normalizeLocale(locale?: string): Locale {
  return SUPPORTED_LOCALES.has(locale ?? "") ? (locale as Locale) : "nb";
}

export const GET: APIRoute = async ({ params }) => {
  try {
    const { subsidies, purposeOptions, industryOptions } =
      await fetchSubsidyOverview(normalizeLocale(params.locale));
    const toFilter = ({ id, title }: { id: string; title: string }) => ({
      filterId: id,
      filterName: title,
    });

    return jsonResponse({
      purposeList: purposeOptions.map(toFilter),
      industryList: industryOptions.map(toFilter),
      subsidiesList: subsidies,
    });
  } catch (error) {
    console.error("Failed to load subsidy overview data:", error);
    return jsonResponse(
      { purposeList: [], industryList: [], subsidiesList: [] },
      500,
    );
  }
};
