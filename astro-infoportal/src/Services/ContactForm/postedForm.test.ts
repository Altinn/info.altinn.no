import { afterEach, describe, expect, it, vi } from "vitest";
import { DelimiterCounter, readPostedForm } from "./postedForm";

const URL = "https://info.altinn.no/api/contactform/send";

function multipartBody(parts: number, boundary = "b0undary"): string {
  let body = "";
  for (let i = 0; i < parts; i++) {
    body += `--${boundary}\r\nContent-Disposition: form-data; name="f${i}"\r\n\r\nx\r\n`;
  }
  return `${body}--${boundary}--\r\n`;
}

function postMultipart(body: string, boundary = "b0undary"): Request {
  return new Request(URL, {
    method: "POST",
    body,
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  });
}

describe("readPostedForm", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads the form the browser sends", async () => {
    const form = new FormData();
    form.append("name", "Test");
    form.append("attachment", new File(["a,b"], "a.csv"));

    const posted = await readPostedForm(
      new Request(URL, { method: "POST", body: form }),
    );

    expect(posted.ok && posted.form.get("name")).toBe("Test");
  });

  it("refuses a body that is not multipart, before parsing it", async () => {
    const request = new Request(URL, {
      method: "POST",
      body: "a&".repeat(1000),
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });

    expect(await readPostedForm(request)).toEqual({
      ok: false,
      reason: "notMultipart",
    });
    expect(request.bodyUsed).toBe(false);
  });

  it("refuses multipart without a boundary", async () => {
    const request = new Request(URL, {
      method: "POST",
      body: "x",
      headers: { "content-type": "multipart/form-data" },
    });

    expect(await readPostedForm(request)).toMatchObject({ ok: false });
  });

  it("reads as many parts as the form can send", async () => {
    const posted = await readPostedForm(postMultipart(multipartBody(20)));

    expect(posted.ok && [...posted.form.keys()]).toHaveLength(20);
  });

  it("refuses a body with more parts than any valid post", async () => {
    expect(await readPostedForm(postMultipart(multipartBody(21)))).toEqual({
      ok: false,
      reason: "tooManyParts",
    });
  });

  it.each([
    ["Chrome and Safari", "----WebKitFormBoundary7MA4YWxkTrZu0gW"],
    ["Firefox", "----geckoformboundary9c1e3f5a7b2d4e6f8a0b1c2d"],
    [
      "older Firefox",
      "---------------------------9051914041544843365972754266",
    ],
    ["the longest RFC 2046 boundary", "b".repeat(70)],
  ])("reads the boundary %s send", async (_, boundary) => {
    const posted = await readPostedForm(
      postMultipart(multipartBody(2, boundary), boundary),
    );

    expect(posted.ok && [...posted.form.keys()]).toHaveLength(2);
  });

  it.each([
    [
      "a boundary hidden in another parameter",
      'multipart/form-data; a="; boundary=zzz"; boundary=b0undary',
    ],
    ["an escaped quote", 'multipart/form-data; boundary="b0\\"undary"'],
    ["two boundaries", "multipart/form-data; boundary=zzz; boundary=b0undary"],
    [
      "a boundary over 70 characters",
      `multipart/form-data; boundary=${"-".repeat(71)}`,
    ],
  ])(
    "refuses %s, which formData() might parse with another boundary than the part count uses",
    async (_, contentType) => {
      const request = new Request(URL, {
        method: "POST",
        body: multipartBody(1000),
        headers: { "content-type": contentType },
      });

      expect(await readPostedForm(request)).toEqual({
        ok: false,
        reason: "notMultipart",
      });
    },
  );

  it("stops reading a body that has not arrived after 50 seconds", async () => {
    vi.useFakeTimers();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("--b0undary\r\n"));
      },
    });
    const request = new Request(URL, {
      method: "POST",
      body,
      duplex: "half",
      headers: { "content-type": "multipart/form-data; boundary=b0undary" },
    } as RequestInit);

    const posted = readPostedForm(request);
    await vi.advanceTimersByTimeAsync(50_000);

    expect(await posted).toEqual({ ok: false, reason: "tooSlow" });
    vi.useRealTimers();
  });

  it("reads a quoted boundary", async () => {
    const request = new Request(URL, {
      method: "POST",
      body: multipartBody(1, "a b"),
      headers: { "content-type": 'multipart/form-data; boundary="a b"' },
    });

    expect((await readPostedForm(request)).ok).toBe(true);
  });
});

describe("DelimiterCounter", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);

  it("counts a delimiter that a chunk boundary splits", () => {
    const counter = new DelimiterCounter("--abc");

    counter.count(bytes("xx--a"));
    counter.count(bytes("bcyy--"));

    expect(counter.count(bytes("abc--abc"))).toBe(3);
  });

  it("counts past bytes that are not ASCII", () => {
    const counter = new DelimiterCounter("--abc");

    expect(
      counter.count(
        new Uint8Array([0xff, 0x81, 0x2d, 0x2d, 0x61, 0x62, 0x63, 0xc3]),
      ),
    ).toBe(1);
  });

  it("does not count a partial delimiter", () => {
    expect(new DelimiterCounter("--abc").count(bytes("--ab--abd-abc"))).toBe(0);
  });
});
