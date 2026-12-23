import { MAX_ATTACHMENT_BYTES } from "./attachmentRules";

// Room for the text fields and the multipart framing around the largest attachment allowed.
const MAX_BODY_BYTES = MAX_ATTACHMENT_BYTES + 1024 * 1024;

// The form sends at most 11 parts. formData() holds every part in memory, so a body of many tiny parts, well under
// the size limit, can still use far more memory than a Worker has.
const MAX_PARTS = 20;

export type PostedForm =
  | { ok: true; form: FormData }
  | { ok: false; reason: "notMultipart" | "tooLarge" | "tooManyParts" };

/**
 * Reads the posted multipart form, refusing a body that is larger or has more parts than any valid post before it
 * is read into memory. A body that can't be read, such as when the sender disconnects, gives an empty form.
 */
export async function readPostedForm(request: Request): Promise<PostedForm> {
  const contentType = request.headers.get("content-type") ?? "";
  const boundary = multipartBoundary(contentType);
  if (!boundary) {
    return { ok: false, reason: "notMultipart" };
  }
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return { ok: false, reason: "tooLarge" };
  }

  const limit = new BodyLimit(boundary);
  try {
    const form = await new Response(
      request.body?.pipeThrough(limit.stream()) ?? null,
      { headers: { "content-type": contentType } },
    ).formData();
    return { ok: true, form };
  } catch (error) {
    if (limit.exceeded) {
      return { ok: false, reason: limit.exceeded };
    }
    console.warn(`[contactform] could not read the posted form: ${error}`);
    return { ok: true, form: new FormData() };
  }
}

function multipartBoundary(contentType: string): string | null {
  if (!/^multipart\/form-data\s*;/i.test(contentType)) {
    return null;
  }
  const match = /;\s*boundary=(?:"([^"]+)"|([^\s;]+))/i.exec(contentType);
  return match?.[1] ?? match?.[2] ?? null;
}

/** Counts the bytes and the multipart delimiters of a body as it streams, and stops it past either limit. */
export class BodyLimit {
  exceeded: "tooLarge" | "tooManyParts" | null = null;
  private readonly delimiters: DelimiterCounter;
  private size = 0;

  constructor(boundary: string) {
    this.delimiters = new DelimiterCounter(`--${boundary}`);
  }

  stream(): TransformStream<Uint8Array, Uint8Array> {
    return new TransformStream({
      transform: (chunk, controller) => {
        this.exceeded = this.check(chunk);
        if (this.exceeded) {
          controller.error(new Error(`The body is ${this.exceeded}.`));
          return;
        }
        controller.enqueue(chunk);
      },
    });
  }

  private check(chunk: Uint8Array): "tooLarge" | "tooManyParts" | null {
    this.size += chunk.byteLength;
    if (this.size > MAX_BODY_BYTES) {
      return "tooLarge";
    }
    // One delimiter starts each part, and one more ends the last.
    if (this.delimiters.count(chunk) > MAX_PARTS + 1) {
      return "tooManyParts";
    }
    return null;
  }
}

/** Counts a byte sequence across chunks, including one that a chunk boundary splits. */
export class DelimiterCounter {
  private readonly needle: Uint8Array;
  private carry = new Uint8Array();
  private total = 0;

  constructor(delimiter: string) {
    this.needle = new TextEncoder().encode(delimiter);
  }

  /** The running total after this chunk. */
  count(chunk: Uint8Array): number {
    const bytes = new Uint8Array(this.carry.length + chunk.length);
    bytes.set(this.carry);
    bytes.set(chunk, this.carry.length);
    this.total += occurrences(bytes, this.needle);
    // Shorter than the needle, so a match is never counted twice.
    this.carry = bytes.slice(
      Math.max(0, bytes.length - this.needle.length + 1),
    );
    return this.total;
  }
}

function occurrences(bytes: Uint8Array, needle: Uint8Array): number {
  let found = 0;
  for (
    let i = bytes.indexOf(needle[0]);
    i !== -1;
    i = bytes.indexOf(needle[0], i + 1)
  ) {
    if (startsWithAt(bytes, needle, i)) {
      found++;
    }
  }
  return found;
}

function startsWithAt(
  bytes: Uint8Array,
  needle: Uint8Array,
  at: number,
): boolean {
  if (at + needle.length > bytes.length) {
    return false;
  }
  for (let j = 1; j < needle.length; j++) {
    if (bytes[at + j] !== needle[j]) {
      return false;
    }
  }
  return true;
}
