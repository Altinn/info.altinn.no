import { describe, expect, it } from "vitest";
import { isAuthorizedPurge } from "./purgeAuthorization";

describe("isAuthorizedPurge", () => {
  it("accepts the expected bearer token", async () => {
    await expect(
      isAuthorizedPurge("Bearer s3cret-value", "s3cret-value"),
    ).resolves.toBe(true);
  });

  it("rejects a wrong, partial or missing token", async () => {
    await expect(
      isAuthorizedPurge("Bearer wrong", "s3cret-value"),
    ).resolves.toBe(false);
    await expect(
      isAuthorizedPurge("Bearer s3cret", "s3cret-value"),
    ).resolves.toBe(false);
    await expect(
      isAuthorizedPurge("s3cret-value", "s3cret-value"),
    ).resolves.toBe(false);
    await expect(isAuthorizedPurge(null, "s3cret-value")).resolves.toBe(false);
  });

  it("rejects every token when none is configured", async () => {
    await expect(isAuthorizedPurge("Bearer ", "")).resolves.toBe(false);
    await expect(isAuthorizedPurge("Bearer anything", undefined)).resolves.toBe(
      false,
    );
  });
});
