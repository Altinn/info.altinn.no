import { env } from "cloudflare:workers";
import { POST } from "@pages/api/contactform/send";
import { afterEach, describe, expect, it, vi } from "vitest";

function call() {
  const request = new Request("https://info.altinn.no/api/contactform/send", {
    method: "POST",
    body: new FormData(),
  });
  return POST({ request, url: new URL(request.url) } as any);
}

describe("POST /api/contactform/send", () => {
  afterEach(() => {
    delete env.SEND_CONTACT_FORM_VIA_CLOUDFLARE;
    vi.unstubAllGlobals();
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
