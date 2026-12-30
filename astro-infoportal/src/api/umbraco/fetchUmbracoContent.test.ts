import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchUmbracoContent } from "./client";

const ITEM = "/umbraco/delivery/api/v2/content/item";

describe("fetchUmbracoContent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stubFetch = () => {
    const fetchMock = vi.fn(async () => Response.json({ id: "1" }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it.each([
    ["/", `${ITEM}/`],
    ["/skjemaoversikt/", `${ITEM}/skjemaoversikt/`],
    ["/hjelp/søk", `${ITEM}/hjelp/s%C3%B8k/`],
    ["/hjelp/a..b/", `${ITEM}/hjelp/a..b/`],
    ["/skjemaoversikt%2F", `${ITEM}/skjemaoversikt%2F/`],
    ["/starte-og-drive%2Fstarte/", `${ITEM}/starte-og-drive%2Fstarte/`],
    [
      "f04e3bbc-cf8f-4c18-80a7-34d67785c7b9",
      `${ITEM}/f04e3bbc-cf8f-4c18-80a7-34d67785c7b9/`,
    ],
  ])("asks for the content at %s", async (path, expected) => {
    const fetchMock = stubFetch();

    await fetchUmbracoContent(path, "nb");

    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(new URL(url).pathname).toBe(expected);
  });

  it.each([
    "../x",
    "../../../../../../../umbraco/x",
    "/a/../../x",
    "..\\..\\x",
    "%2e%2e/x",
    "..%2fx",
    "..%5Cx",
    "a%2f..%2f..%2fx",
    "a%2f%2f..%2f..%2fx",
    "a//..%2f..%2fx",
    "%2e%2e%2fx",
    "a%5cb%2f..%2f..%2fx",
  ])("does not ask Umbraco for %s", async (path) => {
    const fetchMock = stubFetch();

    await expect(fetchUmbracoContent(path, "nb")).rejects.toThrow(
      "Not a content path",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
