import { afterEach, describe, expect, it, vi } from "vitest";
import { pageRecipientToken } from "./pageRecipientToken";
import { readRecipientToken } from "./recipientToken";

const keys = btoa(String.fromCharCode(...new Uint8Array(32).fill(3)));

describe("pageRecipientToken", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("makes a token that the endpoint reads back as the support address", async () => {
    const token = await pageRecipientToken("support@example.com", keys, true);

    expect((await readRecipientToken(token, keys))?.recipient).toBe(
      "support@example.com",
    );
  });

  it.each([
    ["no support address", "", keys],
    ["an address that is not one address", "a@x.no,b@x.no", keys],
    ["no keys", "support@example.com", undefined],
  ])(
    "gives no token, and logs nothing, with %s while the form goes through Umbraco",
    async (_, address, configuredKeys) => {
      const warn = vi.spyOn(console, "warn");
      const error = vi.spyOn(console, "error");

      expect(await pageRecipientToken(address, configuredKeys, false)).toBe("");
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    },
  );

  it("gives no token while the form goes through Umbraco when the first key can't be used, which the key import logs", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(
      await pageRecipientToken("support@example.com", "not-a-key", false),
    ).toBe("");
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("is not a base64 AES key"),
    );
  });

  it.each([
    ["no support address", ""],
    ["an address that is not one address", "a@x.no; b@x.no"],
  ])(
    "renders the page without a token, and logs, with %s while the form goes through Cloudflare",
    async (_, address) => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(await pageRecipientToken(address, keys, true)).toBe("");
      expect(error).toHaveBeenCalledOnce();
    },
  );

  it("fails the page, so it is not cached, when Umbraco gave no contact form while the form goes through Cloudflare", async () => {
    await expect(pageRecipientToken(undefined, keys, true)).rejects.toThrow(
      "no contact form",
    );
  });

  it("gives no token, and logs nothing, when Umbraco gave no contact form while the form goes through Umbraco", async () => {
    const error = vi.spyOn(console, "error");

    expect(await pageRecipientToken(undefined, keys, false)).toBe("");
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    ["no keys", undefined],
    ["a first key that can't be used", "not-a-key"],
  ])(
    "fails the page, so it is not cached, with %s while the form goes through Cloudflare",
    async (_, configuredKeys) => {
      vi.spyOn(console, "error").mockImplementation(() => {});

      await expect(
        pageRecipientToken("support@example.com", configuredKeys, true),
      ).rejects.toThrow();
    },
  );
});
