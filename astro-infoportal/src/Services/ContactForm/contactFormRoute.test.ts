import { env } from "cloudflare:workers";
import { POST } from "@pages/api/contactform/send";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRecipientToken } from "./recipientToken";

const HOUR_MS = 60 * 60 * 1000;
const tokenKeys = btoa(String.fromCharCode(...new Uint8Array(32).fill(5)));
const bindings = env as Record<string, unknown>;

async function postValidForm(tokenAgeMs: number) {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    name: "Test Testesen",
    email: "test@example.com",
    subject: "Innboks",
    message: "Hei",
  })) {
    form.append(name, value);
  }
  form.append(
    "recipientToken",
    await createRecipientToken(
      "support@example.com",
      tokenKeys,
      Date.now() - tokenAgeMs,
    ),
  );
  const request = new Request("https://info.altinn.no/api/contactform/send", {
    method: "POST",
    body: form,
  });
  return POST({ request, url: new URL(request.url) } as any);
}

function useCloudflareBindings() {
  const limit = vi.fn(async () => ({ success: true }));
  const send = vi.fn(async () => ({ messageId: "id-1" }));
  Object.assign(bindings, {
    SEND_CONTACT_FORM_VIA_CLOUDFLARE: "true",
    CONTACT_FORM_TOKEN_KEYS: tokenKeys,
    CONTACT_FORM_RATE_LIMITER: { limit },
    CONTACT_FORM_EMAIL: { send },
  });
  return { limit, send };
}

function call() {
  const request = new Request("https://info.altinn.no/api/contactform/send", {
    method: "POST",
    body: new FormData(),
  });
  return POST({ request, url: new URL(request.url) } as any);
}

describe("POST /api/contactform/send", () => {
  afterEach(() => {
    for (const name of Object.keys(bindings)) {
      delete bindings[name];
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("counts the email against the limit for the whole environment, and sends it", async () => {
    const { limit, send } = useCloudflareBindings();
    vi.spyOn(console, "log").mockImplementation(() => {});

    const response = await postValidForm(HOUR_MS);

    expect(response.status).toBe(200);
    expect(limit).toHaveBeenCalledWith({ key: "environment" });
    expect(send).toHaveBeenCalledOnce();
  });

  it.each([
    ["refuses", async () => ({ success: false }), 429],
    [
      "fails",
      async () => {
        throw new Error("binding unavailable");
      },
      503,
    ],
  ])("sends nothing when the rate limiter %s", async (_, answer, status) => {
    const { limit, send } = useCloudflareBindings();
    limit.mockImplementation(answer as never);
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await postValidForm(HOUR_MS);

    expect(response.status).toBe(status);
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses a token older than a week", async () => {
    const { send } = useCloudflareBindings();
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await postValidForm(169 * HOUR_MS);

    expect(response.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("goes to Umbraco while the flag is off", async () => {
    const fetchMock = vi.fn(async () => Response.json({ success: true }));
    vi.stubGlobal("fetch", fetchMock);

    await call();

    expect(fetchMock).toHaveBeenCalledOnce();
    const [proxied] = fetchMock.mock.calls[0] as unknown as [Request];
    expect(proxied.url).toBe(
      "https://infoportal.at22.dis-core.altinn.cloud/api/contactform/send",
    );
  });

  it("does not go to Umbraco when the flag is on", async () => {
    env.SEND_CONTACT_FORM_VIA_CLOUDFLARE = "true";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await call();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(await response.json()).toMatchObject({ success: false });
  });
});
