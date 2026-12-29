import { describe, expect, it, vi } from "vitest";
import { createRecipientToken, readRecipientToken } from "./recipientToken";

const key = (fill: number) =>
  btoa(String.fromCharCode(...new Uint8Array(32).fill(fill)));
const currentKey = key(1);
const oldKey = key(2);

describe("recipient token", () => {
  it("gives back the recipient it was made for", async () => {
    const token = await createRecipientToken("support@example.com", currentKey);

    expect((await readRecipientToken(token, currentKey))?.recipient).toBe(
      "support@example.com",
    );
  });

  it("gives back when it was made", async () => {
    const token = await createRecipientToken(
      "support@example.com",
      currentKey,
      1_700_000_000_000,
    );

    expect(await readRecipientToken(token, currentKey)).toEqual({
      recipient: "support@example.com",
      issuedAt: 1_700_000_000_000,
    });
  });

  it("does not show the recipient", async () => {
    const token = await createRecipientToken("support@example.com", currentKey);

    expect(token).not.toContain("support");
    expect(
      atob(
        token
          .replace(/-/g, "+")
          .replace(/_/g, "/")
          .padEnd(Math.ceil(token.length / 4) * 4, "="),
      ),
    ).not.toContain("support");
  });

  it("is made with the first key and still read with an older one", async () => {
    const madeBeforeKeyChange = await createRecipientToken(
      "support@example.com",
      oldKey,
    );
    const keysAfterChange = `${currentKey},${oldKey}`;

    expect(
      (await readRecipientToken(madeBeforeKeyChange, keysAfterChange))
        ?.recipient,
    ).toBe("support@example.com");
    const madeAfter = await createRecipientToken(
      "support@example.com",
      keysAfterChange,
    );
    expect((await readRecipientToken(madeAfter, currentKey))?.recipient).toBe(
      "support@example.com",
    );
  });

  it("keeps working with the good keys when another key is mistyped", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const madeWithOld = await createRecipientToken(
      "support@example.com",
      oldKey,
    );

    const made = await createRecipientToken(
      "support@example.com",
      `${currentKey},not-a-key`,
    );
    expect((await readRecipientToken(made, currentKey))?.recipient).toBe(
      "support@example.com",
    );
    expect(
      (await readRecipientToken(madeWithOld, `not-a-key,${oldKey}`))?.recipient,
    ).toBe("support@example.com");
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("is made with the next key, and logs, when the first key is mistyped", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const made = await createRecipientToken(
      "support@example.com",
      `not-a-key,${oldKey}`,
    );

    expect((await readRecipientToken(made, oldKey))?.recipient).toBe(
      "support@example.com",
    );
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("is not a base64 AES key"),
    );
    error.mockRestore();
  });

  it("can not be made when no key can be used", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      createRecipientToken("support@example.com", "not-a-key,AAAA"),
    ).rejects.toThrow("No contact form token key");
    error.mockRestore();
  });

  it("is rejected when made with a key that is no longer configured", async () => {
    const token = await createRecipientToken("support@example.com", oldKey);

    expect(await readRecipientToken(token, currentKey)).toBeNull();
  });

  it("is rejected when changed", async () => {
    const token = await createRecipientToken("support@example.com", currentKey);
    // Not the last character, whose lowest bits may be padding that decoding ignores.
    const changed = token[20] === "A" ? "B" : "A";
    const tampered = token.slice(0, 20) + changed + token.slice(21);

    expect(await readRecipientToken(tampered, currentKey)).toBeNull();
  });

  it("is rejected when it is not a token", async () => {
    expect(
      await readRecipientToken("attacker@example.com", currentKey),
    ).toBeNull();
    expect(await readRecipientToken("abc", currentKey)).toBeNull();
    expect(await readRecipientToken("A", currentKey)).toBeNull();
  });

  it("can not be made for anything but one email address", async () => {
    for (const recipient of [
      "a@example.com,b@example.com",
      "Support <a@example.com>",
      "",
    ]) {
      await expect(
        createRecipientToken(recipient, currentKey),
      ).rejects.toThrow();
    }
  });

  it("can not be made without a key", async () => {
    await expect(
      createRecipientToken("support@example.com", " "),
    ).rejects.toThrow();
  });
});
