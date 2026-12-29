import { describe, expect, it } from "vitest";
import { retiredPageRedirectPath } from "./retiredPageRedirect";

describe("retiredPageRedirectPath", () => {
  it.each([
    ["nb", "/hjelp/skriv-til-oss/altinn/"],
    ["nn", "/nn/hjelp/skriv-til-oss/altinn/"],
    ["en", "/en/help/write-to-us/altinn/"],
  ] as const)(
    "sends the old %s contact form page to the Altinn contact form",
    (locale, target) => {
      expect(retiredPageRedirectPath("contactFormPage", locale)).toBe(target);
    },
  );

  it("leaves other pages alone", () => {
    expect(retiredPageRedirectPath("helpPage", "nb")).toBeNull();
    expect(retiredPageRedirectPath(undefined, "nb")).toBeNull();
  });
});
