import { describe, expect, it } from "vitest";
import {
  isWellFormedPreviewSecret,
  previewSecretMatches,
} from "./previewSecret";

const updateDate = "2026-12-01T10:15:30.123Z";
const updatedAt = String(new Date(updateDate).getTime());

describe("isWellFormedPreviewSecret", () => {
  it.each([
    null,
    "",
    " ",
    "x",
    "NaN",
    "Infinity",
    "-1",
    "1e12",
    "0x1",
    "1.5",
    "1".repeat(16),
  ])("rejects %j", (secret) => {
    expect(isWellFormedPreviewSecret(secret)).toBe(false);
  });

  it("accepts a timestamp in milliseconds", () => {
    expect(isWellFormedPreviewSecret(updatedAt)).toBe(true);
  });
});

describe("previewSecretMatches", () => {
  it("accepts the update time", () => {
    expect(previewSecretMatches(updatedAt, updateDate)).toBe(true);
  });

  it("accepts a difference of up to 100 ms", () => {
    expect(
      previewSecretMatches(String(Number(updatedAt) + 100), updateDate),
    ).toBe(true);
    expect(
      previewSecretMatches(String(Number(updatedAt) - 100), updateDate),
    ).toBe(true);
  });

  it("rejects a difference of more than 100 ms", () => {
    expect(
      previewSecretMatches(String(Number(updatedAt) + 101), updateDate),
    ).toBe(false);
  });

  it.each([null, "", "x", "NaN"])(
    "rejects the malformed secret %j",
    (secret) => {
      expect(previewSecretMatches(secret, updateDate)).toBe(false);
    },
  );

  it.each([undefined, "", "not a date"])(
    "rejects content with the update date %j",
    (date) => {
      expect(previewSecretMatches(updatedAt, date)).toBe(false);
    },
  );
});
