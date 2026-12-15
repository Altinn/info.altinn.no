import type {
  SubsidyFilterOption,
  SubsidyItem,
  SubsidyOverview,
} from "../../Models/Local/SubsidyOverview";
import { fetchUmbracoContentList } from "./client";

const MAX_ITEMS = 500;

type FilterPage = {
  id: string;
  name: string;
  properties?: {
    showInNavigation?: boolean;
  };
};

type SubsidyPage = {
  id: string;
  name: string;
  route?: {
    path?: string;
  };
  properties?: {
    showInNavigation?: boolean;
    mainIntro?: string;
    purposes?: FilterPage[] | null;
    industries?: FilterPage[] | null;
  };
};

function visible(item: FilterPage | SubsidyPage): boolean {
  return item.properties?.showInNavigation !== false;
}

function toFilterOption(item: FilterPage): SubsidyFilterOption {
  return { id: item.id, title: item.name };
}

function ids(items?: FilterPage[] | null): string[] {
  return Array.isArray(items) ? items.map((item) => item.id) : [];
}

type RoutedSubsidyPage = SubsidyPage & { route: { path: string } };

// A scheme without a route in this language has nowhere to link to, and the list is keyed by its URL.
function hasRoute(item: SubsidyPage): item is RoutedSubsidyPage {
  return Boolean(item.route?.path);
}

function toSubsidy(item: RoutedSubsidyPage): SubsidyItem {
  return {
    subsidyName: item.name,
    subsidyIntro: item.properties?.mainIntro ?? "",
    url: item.route.path,
    purposes: ids(item.properties?.purposes),
    industries: ids(item.properties?.industries),
  };
}

/** All visible support schemes with the purposes and industries they can be filtered by. Throws if Umbraco fails. */
export async function fetchSubsidyOverview(
  locale: string,
): Promise<SubsidyOverview> {
  const [purposePages, industryPages, subsidyPages] = await Promise.all([
    fetchUmbracoContentList(["contentType:purposePage"], MAX_ITEMS, locale),
    fetchUmbracoContentList(["contentType:industryPage"], MAX_ITEMS, locale),
    fetchUmbracoContentList(["contentType:subsidyPage"], MAX_ITEMS, locale),
  ]);

  return {
    purposeOptions: (purposePages as FilterPage[])
      .filter(visible)
      .map(toFilterOption),
    industryOptions: (industryPages as FilterPage[])
      .filter(visible)
      .map(toFilterOption),
    subsidies: (subsidyPages as SubsidyPage[])
      .filter(visible)
      .filter(hasRoute)
      .map(toSubsidy),
  };
}
