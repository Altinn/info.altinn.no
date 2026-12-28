import { MAX_ATTACHMENT_BYTES } from "./attachmentRules";

// Room for the text fields and the multipart framing around the largest attachment allowed.
const MAX_BODY_BYTES = MAX_ATTACHMENT_BYTES + 1024 * 1024;

// The form sends at most 11 parts. formData() holds every part in memory, so a body of many tiny parts, well under
// the size limit, can still use far more memory than a Worker has.
const MAX_PARTS = 20;

// Shorter than the minute a post holds an isolate's one post slot, so a body that trickles in is no longer in memory
// when the next post takes the slot. 15 MB still uploads at 3 Mbit/s.
const MAX_READ_MS = 50_000;

export type PostedForm =
  | { ok: true; form: FormData }
  | {
      ok: false;
      reason: "notMultipart" | "tooLarge" | "tooManyParts" | "tooSlow";
    };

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
  const deadline = setTimeout(() => limit.stop("tooSlow"), MAX_READ_MS);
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
  } finally {
    clearTimeout(deadline);
  }
}

// Only the form browsers send: one RFC 2046 boundary of at most 70 characters, nothing else. formData() parses the
// header its own way, so anything looser could make the delimiter count look for a string the body doesn't use.
const MULTIPART_CONTENT_TYPE =
  /^multipart\/form-data;\s*boundary=(?:([\w'()+,\-./:=?]{1,70})|"([\w'()+,\-./:=? ]{0,69}[\w'()+,\-./:=?])")$/i;

function multipartBoundary(contentType: string): string | null {
  const match = MULTIPART_CONTENT_TYPE.exec(contentType.trim());
  return match?.[1] ?? match?.[2] ?? null;
}

type Exceeded = "tooLarge" | "tooManyParts" | "tooSlow";

/** Counts the bytes and the multipart delimiters of a body as it streams, and stops it past either limit. */
export class BodyLimit {
  exceeded: Exceeded | null = null;
  private readonly delimiters: DelimiterCounter;
  private size = 0;
  private controller?: TransformStreamDefaultController<Uint8Array>;

  constructor(boundary: string) {
    this.delimiters = new DelimiterCounter(`--${boundary}`);
  }

  stream(): TransformStream<Uint8Array, Uint8Array> {
    return new TransformStream({
      start: (controller) => {
        this.controller = controller;
      },
      transform: (chunk, controller) => {
        const exceeded = this.check(chunk);
        if (exceeded) {
          this.stop(exceeded);
          return;
        }
        controller.enqueue(chunk);
      },
    });
  }

  stop(reason: Exceeded): void {
    this.exceeded = reason;
    this.controller?.error(new Error(`The body is ${reason}.`));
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

/** Counts an ASCII delimiter across chunks, including one that a chunk boundary splits. */
export class DelimiterCounter {
  // latin1 gives one character per byte, so the native string search can be used.
  private readonly decoder = new TextDecoder("latin1");
  private carry = "";
  private total = 0;

  constructor(private readonly delimiter: string) {}

  /** The running total after this chunk. */
  count(chunk: Uint8Array): number {
    const text = this.carry + this.decoder.decode(chunk, { stream: true });
    for (
      let at = text.indexOf(this.delimiter);
      at !== -1;
      at = text.indexOf(this.delimiter, at + 1)
    ) {
      this.total++;
    }
    // Shorter than the delimiter, so a match is never counted twice.
    this.carry = text.slice(
      Math.max(0, text.length - this.delimiter.length + 1),
    );
    return this.total;
  }
}
