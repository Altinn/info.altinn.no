import { describe, expect, it } from "vitest";
import { isEmailAddress } from "./emailAddress";

describe("isEmailAddress", () => {
  it.each(["test@example.com", "fornavn.etternavn+altinn@sub.example.no"])(
    "accepts %s",
    (value) => {
      expect(isEmailAddress(value)).toBe(true);
    },
  );

  it.each([
    "test",
    "test@example",
    "x<a@b.no>",
    "a,b@x.no",
    "a@x.no,b@x.no",
    "a@x.no;b@x.no",
    '"a"@x.no',
    "a b@x.no",
    "a@x.no\r\nBcc: b@x.no",
    "a@b..no",
    ".a@x.no",
    "a.@x.no",
    "a..b@x.no",
    "a@.x.no",
  ])("rejects %j", (value) => {
    expect(isEmailAddress(value)).toBe(false);
  });
});
