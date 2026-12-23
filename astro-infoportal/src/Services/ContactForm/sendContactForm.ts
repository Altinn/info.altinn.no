import {
  buildContactFormEmail,
  type ContactFormEmail,
} from "./contactFormEmail";
import {
  ATTACHMENT_TOO_LARGE_MESSAGE,
  type ContactFormSubmission,
  GENERIC_ERROR_MESSAGE,
  parseContactForm,
} from "./contactFormSubmission";
import { readPostedForm } from "./postedForm";
import { type RecipientToken, readRecipientToken } from "./recipientToken";

export interface EmailSender {
  send(message: ContactFormEmail): Promise<{ messageId: string }>;
}

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** The emails left for the whole environment this hour. */
export interface EmailQuota {
  take(): Promise<boolean>;
}

export interface ContactFormDependencies {
  email: EmailSender;
  emailQuota: EmailQuota;
  rateLimiter?: RateLimiter;
  tokenKeys: string;
  /** How long after the page made it a token still sends. */
  tokenMaxAgeMs: number;
  fromAddress: string;
}

// Allows for a server clock that is a little behind the one that made the token.
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/**
 * Sends a posted contact form to the support address its page names, without Umbraco. Answers with the
 * `{ success, errorMessage }` JSON the form reads.
 */
export async function sendContactForm(
  request: Request,
  dependencies: ContactFormDependencies,
): Promise<Response> {
  if (!(await isWithinRateLimit(request, dependencies.rateLimiter))) {
    console.warn("[contactform] rejected: rate limit exceeded");
    return failure(429, GENERIC_ERROR_MESSAGE);
  }

  const posted = await readPostedForm(request);
  if (!posted.ok) {
    console.warn(`[contactform] rejected: ${posted.reason}`);
    return posted.reason === "tooLarge"
      ? failure(413, ATTACHMENT_TOO_LARGE_MESSAGE)
      : failure(400, GENERIC_ERROR_MESSAGE);
  }

  const parsed = parseContactForm(posted.form);
  if (!parsed.ok) {
    console.warn(`[contactform] rejected: ${parsed.errorMessage}`);
    return failure(400, parsed.errorMessage);
  }

  const token = await readRecipient(
    parsed.submission.recipientToken,
    dependencies.tokenKeys,
  );
  if (!token) {
    console.warn("[contactform] rejected: missing or invalid recipient token");
    return failure(400, GENERIC_ERROR_MESSAGE);
  }
  if (!isFresh(token, dependencies.tokenMaxAgeMs)) {
    console.warn("[contactform] rejected: expired recipient token");
    return failure(400, GENERIC_ERROR_MESSAGE);
  }

  // Counted last, so posts that would send nothing do not use up the hour's emails.
  if (!(await takeFromQuota(dependencies.emailQuota))) {
    console.error("[contactform] rejected: hourly email limit reached");
    return failure(429, GENERIC_ERROR_MESSAGE);
  }

  return deliver(parsed.submission, token.recipient, dependencies);
}

async function deliver(
  submission: ContactFormSubmission,
  recipient: string,
  { email, fromAddress }: ContactFormDependencies,
): Promise<Response> {
  try {
    const message = buildContactFormEmail(
      submission.fields,
      recipient,
      fromAddress,
      await toAttachment(submission.attachment),
    );
    const { messageId } = await email.send(message);
    console.log(`[contactform] sent, message id ${messageId}`);
    return Response.json({ success: true });
  } catch (error) {
    const code = (error as { code?: unknown })?.code ?? "no code";
    console.error(
      `[contactform] failed to send: ${code} ${error instanceof Error ? error.message : error}`,
    );
    return failure(502, GENERIC_ERROR_MESSAGE);
  }
}

async function isWithinRateLimit(
  request: Request,
  rateLimiter: RateLimiter | undefined,
): Promise<boolean> {
  if (!rateLimiter) {
    return true;
  }
  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  try {
    const { success } = await rateLimiter.limit({ key });
    return success;
  } catch (error) {
    // The hourly limit still caps what is sent, so a failing rate limiter doesn't stop the form.
    console.error(`[contactform] failed to check the rate limit: ${error}`);
    return true;
  }
}

async function takeFromQuota(quota: EmailQuota): Promise<boolean> {
  try {
    return await quota.take();
  } catch (error) {
    console.error(
      `[contactform] failed to check the hourly email limit: ${error}`,
    );
    return false;
  }
}

async function readRecipient(
  token: string,
  keys: string,
): Promise<RecipientToken | null> {
  if (!token || !keys) {
    return null;
  }
  return readRecipientToken(token, keys);
}

function isFresh({ issuedAt }: RecipientToken, maxAgeMs: number): boolean {
  const age = Date.now() - issuedAt;
  return age <= maxAgeMs && age >= -CLOCK_SKEW_MS;
}

async function toAttachment(file: File | undefined) {
  if (!file) {
    return undefined;
  }
  return {
    content: await file.arrayBuffer(),
    filename: file.name.replace(/[\p{Cc}"\\]/gu, "_"),
    type: MIME_TYPE_PATTERN.test(file.type)
      ? file.type
      : "application/octet-stream",
    disposition: "attachment" as const,
  };
}

// The name and type come from the sender's browser, so only a plain type/subtype goes into the email's headers.
const MIME_TYPE_PATTERN = /^[\w.+-]+\/[\w.+-]+$/;

function failure(status: number, errorMessage: string): Response {
  return Response.json({ success: false, errorMessage }, { status });
}
