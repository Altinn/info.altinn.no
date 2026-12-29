import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readContactPageForm } from "./contactPageForm";
import { readRecipientToken } from "./recipientToken";

const { getContactFormBlocks } = vi.hoisted(() => ({
  getContactFormBlocks: vi.fn(),
}));
vi.mock("@transformers/contactFormData", () => ({ getContactFormBlocks }));

const keys = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
const blocks = [
  {
    schemaId: "altinn",
    supportEmail: "altinn@example.com",
    startCompanyFormat: false,
  },
  {
    schemaId: "business",
    supportEmail: "business@example.com",
    startCompanyFormat: true,
  },
];

function sendThroughCloudflare(tokenKeys: string | undefined) {
  env.SEND_CONTACT_FORM_VIA_CLOUDFLARE = "true";
  env.CONTACT_FORM_TOKEN_KEYS = tokenKeys;
}

describe("readContactPageForm", () => {
  afterEach(() => {
    delete env.SEND_CONTACT_FORM_VIA_CLOUDFLARE;
    delete env.CONTACT_FORM_TOKEN_KEYS;
    vi.restoreAllMocks();
  });

  it("gives the page the form and a token for the support address of its own variant", async () => {
    sendThroughCloudflare(keys);
    getContactFormBlocks.mockResolvedValue({ blocks, fromLastRead: false });
    const headers = new Headers();

    const form = await readContactPageForm("nb", true, headers);

    expect(form.schemaId).toBe("business");
    expect(
      (await readRecipientToken(form.recipientToken, keys))?.recipient,
    ).toBe("business@example.com");
    expect(headers.has("Cache-Control")).toBe(false);
  });

  it("keeps a page made from the contact forms last read out of the cache", async () => {
    sendThroughCloudflare(keys);
    getContactFormBlocks.mockResolvedValue({ blocks, fromLastRead: true });
    const headers = new Headers();

    await readContactPageForm("nb", false, headers);

    expect(headers.get("Cache-Control")).toBe("no-store");
  });

  it("fails the page when the form sends through Cloudflare and no key can be used", async () => {
    sendThroughCloudflare(undefined);
    getContactFormBlocks.mockResolvedValue({ blocks, fromLastRead: false });
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      readContactPageForm("nb", false, new Headers()),
    ).rejects.toThrow();
  });
});
