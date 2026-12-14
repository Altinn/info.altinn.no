import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SchemaPageTransformer } from "./SchemaPageTransformer";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const SCHEMA_PATH = "/skjemaoversikt/kommunene/serveringsbevilling/";
const PLAIN_SCHEMA_PATH = "/skjemaoversikt/brreg/samordnet-registermelding/";

const node = (
  contentType: string,
  name: string,
  path: string,
  properties = {},
) => ({
  contentType,
  name,
  route: { path },
  properties,
});

const children: Record<string, unknown[]> = {
  [SCHEMA_PATH]: [
    node("schemaCountyPage", "Agder", `${SCHEMA_PATH}agder/`),
    node("schemaCountyPage", "Akershus", `${SCHEMA_PATH}akershus/`),
  ],
  [`${SCHEMA_PATH}agder/`]: [
    node("schemaMunicipalityPage", "Arendal", `${SCHEMA_PATH}agder/arendal/`),
  ],
  [`${SCHEMA_PATH}akershus/`]: [
    node("schemaMunicipalityPage", "Bærum", `${SCHEMA_PATH}akershus/baerum/`, {
      externalUrl: "https://www.baerum.kommune.no/",
    }),
  ],
};

const stubFetch = () =>
  vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(new Request(input, init).url);
    if (!url.pathname.startsWith("/umbraco")) return json({ orgs: {} });
    const fetchParam = url.searchParams.get("fetch") ?? "";
    if (fetchParam.startsWith("children:")) {
      const items = children[fetchParam.replace("children:", "")] ?? [];
      return json({ items, total: items.length });
    }
    return json({ items: [], total: 0 });
  });

const transform = (path: string) =>
  new SchemaPageTransformer().Transform(
    {
      id: "schema-1",
      name: "Serveringsbevilling",
      route: { path },
      properties: {},
    },
    { locale: "nb", contentLocale: "nb" },
  );

describe("SchemaPageTransformer municipality search", () => {
  beforeEach(() => vi.stubGlobal("fetch", stubFetch()));
  afterEach(() => vi.unstubAllGlobals());

  it("puts the municipalities under each county in the page props", async () => {
    const result = await transform(SCHEMA_PATH);

    expect(result.areThereMunicipalities).toBe(true);
    expect(result.municipalityItems).toEqual([
      { name: "Arendal", url: `${SCHEMA_PATH}agder/arendal/`, parent: "Agder" },
      {
        name: "Bærum",
        url: "https://www.baerum.kommune.no/",
        parent: "Akershus",
      },
    ]);
  });

  it("leaves the municipality search out of a schema without municipalities or counties", async () => {
    const result = await transform(PLAIN_SCHEMA_PATH);

    expect(result.municipalityItems).toBeUndefined();
    expect(result.areThereMunicipalities).toBe(false);
  });
});
