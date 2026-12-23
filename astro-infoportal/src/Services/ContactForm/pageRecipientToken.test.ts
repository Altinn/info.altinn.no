import { describe, expect, it, vi } from "vitest";
import { pageRecipientToken } from "./pageRecipientToken";
import { readRecipientToken } from "./recipientToken";

const keys = btoa(String.fromCharCode(...new Uint8Array(32).fill(3)));

describe("pageRecipientToken", () => {
  it("makes a token that the endpoint reads back as the support address", async () => {
    const token = await pageRecipientToken("support@example.com", keys);

    expect((await readRecipientToken(token, keys))?.recipient).toBe(
      "support@example.com",
    );
  });

  it("gives no token without a support address", async () => {
    expect(await pageRecipientToken("", keys)).toBe("");
    expect(await pageRecipientToken(undefined, keys)).toBe("");
  });

  it("gives no token without keys", async () => {
    expect(await pageRecipientToken("support@example.com", undefined)).toBe("");
    expect(await pageRecipientToken("support@example.com", "")).toBe("");
  });

  it("gives no token, and logs, when the address is not one email address", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await pageRecipientToken("a@example.com,b@example.com", keys)).toBe(
      "",
    );
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
