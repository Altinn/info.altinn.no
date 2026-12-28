import { describe, expect, it, vi } from "vitest";
import type { ContactFormEmail } from "./contactFormEmail";
import { GENERIC_ERROR_MESSAGE } from "./contactFormSubmission";
import { createRecipientToken } from "./recipientToken";
import {
  type ContactFormDependencies,
  sendContactForm,
} from "./sendContactForm";

const HOUR_MS = 60 * 60 * 1000;
const tokenKeys = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));

function validForm(overrides: Record<string, string | File> = {}): FormData {
  const form = new FormData();
  const fields: Record<string, string | File> = {
    name: "Test Testesen",
    email: "test@example.com",
    phone: "12345678",
    organizationNumber: "123456789",
    subject: "Innboks",
    message: "Jeg finner ikke <meldingen> min",
    location: "",
    ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

async function withToken(
  form: FormData,
  recipient = "support@example.com",
  issuedAt = Date.now(),
) {
  form.append(
    "recipientToken",
    await createRecipientToken(recipient, tokenKeys, issuedAt),
  );
  return form;
}

function post(form: FormData): Request {
  return new Request("https://info.altinn.no/api/contactform/send", {
    method: "POST",
    body: form,
  });
}

function dependencies(overrides: Partial<ContactFormDependencies> = {}) {
  const sent: ContactFormEmail[] = [];
  const deps: ContactFormDependencies = {
    email: {
      send: vi.fn(async (message: ContactFormEmail) => {
        sent.push(message);
        return { messageId: "id-1" };
      }),
    },
    emailLimit: { take: vi.fn(async () => true) },
    tokenKeys,
    tokenMaxAgeMs: HOUR_MS,
    fromAddress: "noreply@example.com",
    ...overrides,
  };
  return { deps, sent };
}

describe("sendContactForm", () => {
  it("sends the form to the recipient in the token, with replies going to the sender", async () => {
    const { deps, sent } = dependencies();

    const response = await sendContactForm(
      post(await withToken(validForm())),
      deps,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      from: "noreply@example.com",
      to: "support@example.com",
      replyTo: "test@example.com",
      subject: "Innboks",
    });
    expect(sent[0].html).toContain(
      "Spørsmål: Jeg finner ikke &lt;meldingen&gt; min<br/>",
    );
    expect(sent[0].html).toContain("Organisasjonsnummer: 123456789");
    expect(sent[0].text).toContain("E-post: test@example.com");
    expect(sent[0].attachments).toBeUndefined();
  });

  it("keeps control characters and quotes out of the file name, and an odd type out of the email", async () => {
    const { deps, sent } = dependencies();
    const file = new File(["x"], 'a"b\r\nX-Evil: 1.pdf', {
      type: "text/html; charset=x",
    });

    await sendContactForm(
      post(await withToken(validForm({ attachment: file }))),
      deps,
    );

    expect(sent[0].attachments?.[0]).toMatchObject({
      filename: "a_b__X-Evil: 1.pdf",
      type: "application/octet-stream",
    });
  });

  it("refuses a body larger than any valid post without reading it", async () => {
    const { deps, sent } = dependencies();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const request = new Request("https://info.altinn.no/api/contactform/send", {
      method: "POST",
      body: "x",
      headers: {
        "content-length": String(20 * 1024 * 1024),
        "content-type": "multipart/form-data; boundary=x",
      },
    });

    const response = await sendContactForm(request, deps);

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      success: false,
      errorMessage: "File is too large. Maximum size is 15 MB",
    });
    expect(request.bodyUsed).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("answers with the JSON error when the sender disconnects during the upload", async () => {
    const { deps, sent } = dependencies();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("--x\r\n"));
        controller.error(new Error("connection reset"));
      },
    });
    const request = new Request("https://info.altinn.no/api/contactform/send", {
      method: "POST",
      body,
      headers: { "content-type": "multipart/form-data; boundary=x" },
      // @ts-expect-error Node needs duplex for a streamed body.
      duplex: "half",
    });

    const response = await sendContactForm(request, deps);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false });
    expect(sent).toHaveLength(0);
  });

  it("stops reading a body without Content-Length once it passes the limit", async () => {
    const { deps, sent } = dependencies();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const chunk = new Uint8Array(1024 * 1024);
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(chunk);
      },
    });
    const request = new Request("https://info.altinn.no/api/contactform/send", {
      method: "POST",
      body,
      headers: { "content-type": "multipart/form-data; boundary=x" },
      // @ts-expect-error Node needs duplex for a streamed body.
      duplex: "half",
    });

    const response = await sendContactForm(request, deps);

    expect(response.status).toBe(413);
    expect(pulled).toBeLessThan(20);
    expect(sent).toHaveLength(0);
  });

  it("attaches the uploaded file with its own content type", async () => {
    const { deps, sent } = dependencies();
    const file = new File(["a,b"], "rapport.csv", { type: "text/csv" });

    const response = await sendContactForm(
      post(await withToken(validForm({ attachment: file }))),
      deps,
    );

    expect(response.status).toBe(200);
    expect(sent[0].attachments).toEqual([
      {
        content: expect.any(ArrayBuffer),
        filename: "rapport.csv",
        type: "text/csv",
        disposition: "attachment",
      },
    ]);
    expect(new TextDecoder().decode(sent[0].attachments?.[0].content)).toBe(
      "a,b",
    );
  });

  it("sends nothing without a token, since anyone could then choose the recipient", async () => {
    const { deps, sent } = dependencies();
    const form = validForm({ recipientToken: "attacker@example.com" });

    const response = await sendContactForm(post(form), deps);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false });
    expect(sent).toHaveLength(0);
  });

  it("sends nothing with a token older than the maximum age, which may name a changed address", async () => {
    const { deps, sent } = dependencies();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const form = await withToken(
      validForm(),
      "old-support@example.com",
      Date.now() - HOUR_MS - 1000,
    );

    const response = await sendContactForm(post(form), deps);

    expect(response.status).toBe(400);
    expect(sent).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(
      "[contactform] rejected: expired recipient token",
    );
  });

  it("sends with a token just within the maximum age", async () => {
    const { deps, sent } = dependencies();
    const form = await withToken(
      validForm(),
      undefined,
      Date.now() - HOUR_MS + 60_000,
    );

    const response = await sendContactForm(post(form), deps);

    expect(response.status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("sends nothing with a token made far in the future", async () => {
    const { deps, sent } = dependencies();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const form = await withToken(validForm(), undefined, Date.now() + HOUR_MS);

    const response = await sendContactForm(post(form), deps);

    expect(response.status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("sends nothing when the maximum age is 0", async () => {
    const { deps, sent } = dependencies({ tokenMaxAgeMs: 0 });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const form = await withToken(validForm(), undefined, Date.now() - 1000);

    const response = await sendContactForm(post(form), deps);

    expect(response.status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("answers with the JSON error when the configured key is not an AES key", async () => {
    const { deps, sent } = dependencies({ tokenKeys: btoa("too short") });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await sendContactForm(
      post(await withToken(validForm())),
      deps,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false });
    expect(sent).toHaveLength(0);
  });

  it("answers with the JSON error for a token that is not base64", async () => {
    const { deps, sent } = dependencies();
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await sendContactForm(
      post(validForm({ recipientToken: "A" })),
      deps,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false });
    expect(sent).toHaveLength(0);
  });

  it("sends nothing when no key is configured", async () => {
    const { deps, sent } = dependencies({ tokenKeys: "" });

    const response = await sendContactForm(
      post(await withToken(validForm())),
      deps,
    );

    expect(response.status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it.each([
    ["the honeypot is filled in", { location: "Oslo" }],
    ["the name is too short", { name: "A" }],
    ["the email is not an address", { email: "test" }],
    ["the email has a display name", { email: "x<a@b.no>" }],
    ["the email is a list", { email: "a,b@x.no" }],
    ["the phone is not 8 digits", { phone: "1234" }],
    [
      "the organisation number is not 9 digits",
      { organizationNumber: "12345" },
    ],
    ["the subject has a line break", { subject: "Hei\r\nBcc: x@example.com" }],
    ["the message is empty", { message: "   " }],
    ["the message is too long", { message: "x".repeat(50_001) }],
    ["the subject is too long", { subject: "x".repeat(501) }],
    [
      "the file type is not allowed",
      { attachment: new File(["x"], "program.exe") },
    ],
    [
      "the file is larger than 15 MB",
      {
        attachment: new File(
          [new Uint8Array(15 * 1024 * 1024 + 1)],
          "stor.pdf",
        ),
      },
    ],
  ])("sends nothing when %s", async (_, overrides) => {
    const { deps, sent } = dependencies();

    const response = await sendContactForm(
      post(await withToken(validForm(overrides))),
      deps,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false });
    expect(sent).toHaveLength(0);
  });

  it("accepts a message at the limit with line breaks, which the browser sends as \\r\\n", async () => {
    const { deps, sent } = dependencies();
    const message = Array.from({ length: 500 }, () => "x".repeat(99)).join(
      "\n",
    );
    expect(message).toHaveLength(49_999);

    const response = await sendContactForm(
      post(await withToken(validForm({ message }))),
      deps,
    );

    expect(response.status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("accepts the form without the optional phone and organisation number", async () => {
    const { deps, sent } = dependencies();

    const response = await sendContactForm(
      post(await withToken(validForm({ phone: "", organizationNumber: "" }))),
      deps,
    );

    expect(response.status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("refuses a token that is too long before it tries to decrypt it", async () => {
    const { deps, sent } = dependencies();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const form = validForm();
    form.append("recipientToken", "A".repeat(501));

    const response = await sendContactForm(post(form), deps);

    expect(response.status).toBe(400);
    expect(sent).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(
      `[contactform] rejected: ${GENERIC_ERROR_MESSAGE}`,
    );
    warn.mockRestore();
  });

  it("refuses a post while another is being sent, and takes the next one after", async () => {
    let finishSending = () => {};
    const sending = new Promise<void>((resolve) => {
      finishSending = resolve;
    });
    const send = vi.fn(async () => {
      await sending;
      return { messageId: "id-1" };
    });
    const { deps } = dependencies({ email: { send } });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});

    const first = sendContactForm(post(await withToken(validForm())), deps);
    try {
      await vi.waitFor(() => expect(send).toHaveBeenCalled());
      const refused = await sendContactForm(
        post(await withToken(validForm())),
        deps,
      );

      expect(refused.status).toBe(503);
      expect(await refused.json()).toMatchObject({ success: false });
      expect(warn).toHaveBeenCalledWith(
        "[contactform] rejected: another post is being sent",
      );
    } finally {
      finishSending();
    }
    expect((await first).status).toBe(200);
    const next = await sendContactForm(
      post(await withToken(validForm())),
      deps,
    );
    expect(next.status).toBe(200);
    vi.restoreAllMocks();
  });

  it("sends nothing when the environment has reached its email limit", async () => {
    const { deps, sent } = dependencies({
      emailLimit: { take: vi.fn(async () => false) },
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await sendContactForm(
      post(await withToken(validForm())),
      deps,
    );

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ success: false });
    expect(sent).toHaveLength(0);
  });

  it("sends nothing when the email limit can't be checked", async () => {
    const { deps, sent } = dependencies({
      emailLimit: { take: vi.fn().mockRejectedValue(new Error("unavailable")) },
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await sendContactForm(
      post(await withToken(validForm())),
      deps,
    );

    expect(response.status).toBe(503);
    expect(sent).toHaveLength(0);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("failed to check the email limit"),
    );
    expect(error).not.toHaveBeenCalledWith(
      "[contactform] rejected: email limit reached",
    );
  });

  it("does not count posts that send nothing against the email limit", async () => {
    const take = vi.fn(async () => true);
    const { deps } = dependencies({ emailLimit: { take } });
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await sendContactForm(post(validForm({ recipientToken: "forged" })), deps);
    await sendContactForm(
      post(await withToken(validForm({ name: "A" }))),
      deps,
    );

    expect(take).not.toHaveBeenCalled();
  });

  it("answers with an error the form shows when Email Service fails", async () => {
    const failing = Object.assign(new Error("not onboarded"), {
      code: "E_SENDER_DOMAIN_NOT_AVAILABLE",
    });
    const { deps } = dependencies({
      email: { send: vi.fn().mockRejectedValue(failing) },
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await sendContactForm(
      post(await withToken(validForm())),
      deps,
    );

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ success: false });
  });
});
