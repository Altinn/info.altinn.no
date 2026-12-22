import { describe, expect, it } from "vitest";
import { buildCmsPageId, buildMetadata } from "./metadata";

const id = "11111111-2222-3333-4444-555555555555";

describe("buildCmsPageId", () => {
  it("has the form of the end of the backoffice's edit URL", () => {
    expect(buildCmsPageId({ id }, "en")).toBe(`${id}/en`);
  });

  it("is empty when there is no page from Umbraco", () => {
    expect(buildCmsPageId(null, "nb")).toBe("");
    expect(buildCmsPageId({ properties: {} }, "nb")).toBe("");
  });
});

describe("buildMetadata", () => {
  it("includes the CMS page id in the language of the content", () => {
    const page = { id, name: "Skjema", route: { path: "/skjema/" } };

    expect(buildMetadata(page, "nb", "https://info.altinn.no").cmsPageId).toBe(
      `${id}/nb`,
    );
  });
});
