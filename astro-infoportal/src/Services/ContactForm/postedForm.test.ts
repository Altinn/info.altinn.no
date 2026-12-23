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

  it("does not count a partial delimiter", () => {
    expect(new DelimiterCounter("--abc").count(bytes("--ab--abd-abc"))).toBe(0);
  });
});
