import { afterEach, describe, expect, it, vi } from "vitest";
import { logServerErrors } from "./requestLog";

const request = new Request("https://info.altinn.no/some/page?q=1", {
  method: "POST",
});

describe("logServerErrors", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  afterEach(() => error.mockClear());

  it("logs method, path and status for 5xx responses", async () => {
    const response = new Response(null, { status: 502 });
    expect(await logServerErrors(request, async () => response)).toBe(response);
    expect(error).toHaveBeenCalledWith("POST /some/page 502");
  });

  it("does not log other responses", async () => {
    await logServerErrors(
      request,
      async () => new Response(null, { status: 404 }),
    );
    expect(error).not.toHaveBeenCalled();
  });

  it("logs and rethrows errors", async () => {
    const thrown = new Error("boom");
    await expect(
      logServerErrors(request, async () => {
        throw thrown;
      }),
    ).rejects.toBe(thrown);
    expect(error).toHaveBeenCalledWith("POST /some/page threw", thrown);
  });
});
