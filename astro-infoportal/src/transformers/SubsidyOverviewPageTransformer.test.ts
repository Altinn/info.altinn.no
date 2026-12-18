import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SubsidyOverviewPageTransformer } from "./SubsidyOverviewPageTransformer";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const purposes = [
  { id: "p1", name: "Eksport", properties: {} },
  { id: "p2", name: "Skjult formål", properties: { showInNavigation: false } },
];
const industries = [{ id: "i1", name: "Fiske", properties: {} }];
const subsidies = [
  {
    id: "s1",
    name: "Anbudsgaranti",
    route: { path: "/starte-og-drive/stotteordninger/anbudsgaranti/" },
    properties: {
      mainIntro: "Garanti for anbud.",
      purposes: [purposes[0]],
      industries: [industries[0]],
    },
  },
  {
    id: "s2",
    name: "Skjult ordning",
    route: { path: "/starte-og-drive/stotteordninger/skjult/" },
    properties: { showInNavigation: false },
  },
  { id: "s3", name: "Uten rute", properties: {} },
];

const listFor = (filter: string | null) => {
  if (filter === "contentType:purposePage") return purposes;
  if (filter === "contentType:industryPage") return industries;
  if (filter === "contentType:subsidyPage") return subsidies;
  return [];
};

const stubFetch = (failOn?: string) =>
  vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(new Request(input, init).url);
    const filter = url.searchParams.get("filter");
    if (failOn && filter === failOn) return json({}, 503);
    if (url.searchParams.get("fetch")?.startsWith("ancestors:")) {
      return json({ items: [] });
    }
    const items = listFor(filter);
    return json({ items, total: items.length });
  });

const page = {
  id: "overview-1",
  name: "Støtteordninger",
  route: { path: "/starte-og-drive/stotteordninger/" },
  properties: { mainIntro: "Finn støtteordninger." },
};

const transform = () =>
  new SubsidyOverviewPageTransformer().Transform(page, {
    locale: "nb",
    contentLocale: "nb",
  });

describe("SubsidyOverviewPageTransformer", () => {
  afterEach(() => vi.unstubAllGlobals());

  describe("when Umbraco answers", () => {
    beforeEach(() => vi.stubGlobal("fetch", stubFetch()));

    it("puts the visible support schemes that have a route in the page props", async () => {
      const result = await transform();

      expect(result.subsidyOverview?.subsidies).toEqual([
        {
          subsidyName: "Anbudsgaranti",
          subsidyIntro: "Garanti for anbud.",
          url: "/starte-og-drive/stotteordninger/anbudsgaranti/",
          purposes: ["p1"],
          industries: ["i1"],
        },
      ]);
    });

    it("puts the visible purposes and industries in the page props as filter options", async () => {
      const result = await transform();

      expect(result.subsidyOverview?.purposeOptions).toEqual([
        { id: "p1", title: "Eksport" },
      ]);
      expect(result.subsidyOverview?.industryOptions).toEqual([
        { id: "i1", title: "Fiske" },
      ]);
    });
  });

  // An empty list would be cached and snapshotted like a good page; an error is neither.
  it("fails when Umbraco cannot list the support schemes", async () => {
    vi.stubGlobal("fetch", stubFetch("contentType:subsidyPage"));

    await expect(transform()).rejects.toThrow();
  });
});
