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

  describe("while the form goes through Umbraco", () => {
    it("gives no token without a support address", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(await pageRecipientToken("", keys, false)).toBe("");
      expect(await pageRecipientToken(undefined, keys, false)).toBe("");
    });

    it("gives no token without keys", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      expect(
        await pageRecipientToken("support@example.com", undefined, false),
      ).toBe("");
      expect(await pageRecipientToken("support@example.com", "", false)).toBe(
        "",
      );
    });

    it("gives no token, and logs, when the address is not one email address", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      expect(
        await pageRecipientToken("a@example.com,b@example.com", keys, false),
      ).toBe("");
      expect(error).toHaveBeenCalledOnce();
    });
  });

  describe("while the form goes through Cloudflare", () => {
    it.each([
      ["no support address", "", keys],
      ["no keys", "support@example.com", ""],
      ["an address that is not one address", "a@x.no,b@x.no", keys],
      ["a first key that can't be used", "support@example.com", "not-a-key"],
    ])(
      "fails the page, so it is not cached, with %s",
      async (_, address, configuredKeys) => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        vi.spyOn(console, "error").mockImplementation(() => {});

        await expect(
          pageRecipientToken(address, configuredKeys, true),
        ).rejects.toThrow();
      },
    );
  });
});
