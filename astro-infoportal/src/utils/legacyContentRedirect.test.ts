import { describe, expect, it } from "vitest";
import { legacyContentRedirectPath } from "./legacyContentRedirect";

describe("legacyContentRedirectPath", () => {
  it("drops the prefix and everything from the first comma", () => {
    expect(
      legacyContentRedirectPath(
        "/EPiServer/CMS/Content/starte-og-drive/skatt/,,1234",
      ),
    ).toBe("/starte-og-drive/skatt/");
  });

  it("keeps the path when there is no comma", () => {
    expect(
      legacyContentRedirectPath("/EPiServer/CMS/Content/starte-og-drive/"),
    ).toBe("/starte-og-drive/");
  });

  it("goes to the start page when only the prefix is left", () => {
    expect(legacyContentRedirectPath("/EPiServer/CMS/Content")).toBe("/");
    expect(legacyContentRedirectPath("/EPiServer/CMS/Content/,,1234")).toBe(
      "/",
    );
  });

  it.each([
    ["/EPiServer/CMS/Content.example.com/x,", "/.example.com/x"],
    ["/EPiServer/CMS/Content@example.com/x,", "/@example.com/x"],
    ["/EPiServer/CMS/Content//example.com/x,", "/example.com/x"],
    ["/EPiServer/CMS/Content/\\example.com/x,", "/example.com/x"],
  ])("keeps %s on this site", (pathname, expected) => {
    expect(legacyContentRedirectPath(pathname)).toBe(expected);
  });

  it("returns null for other paths", () => {
    expect(legacyContentRedirectPath("/starte-og-drive/")).toBeNull();
  });
});
