import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchUmbracoContentById } from "./client";

const ID = "f04e3bbc-cf8f-4c18-80a7-34d67785c7b9";

describe("fetchUmbracoContentById", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stubFetch = () => {
    const fetchMock = vi.fn(async () => Response.json({ id: ID }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it("asks for the content with the id", async () => {
    const fetchMock = stubFetch();

    expect(await fetchUmbracoContentById(ID, "nb")).toEqual({ id: ID });

    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(new URL(url).pathname).toBe(
      `/umbraco/delivery/api/v2/content/item/${ID}`,
    );
  });

  it.each(["..", "../x", "a/../../x", "..\\x"])(
    "does not ask Umbraco for %s",
    async (id) => {
      const fetchMock = stubFetch();

      expect(await fetchUmbracoContentById(id, "nb")).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});
