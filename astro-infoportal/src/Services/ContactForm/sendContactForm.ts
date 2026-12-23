import {
  buildContactFormEmail,
  type ContactFormEmail,
} from "./contactFormEmail";
import {
  type ContactFormSubmission,
  GENERIC_ERROR_MESSAGE,
  parseContactForm,
} from "./contactFormSubmission";
import { readRecipientToken } from "./recipientToken";

export interface EmailSender {
  send(message: ContactFormEmail): Promise<{ messageId: string }>;
}

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface ContactFormDependencies {
  email: EmailSender;
  rateLimiter?: RateLimiter;
  tokenKeys: string;
  fromAddress: string;
}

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

  const parsed = parseContactForm(await readForm(request));
  if (!parsed.ok) {
    console.warn(`[contactform] rejected: ${parsed.errorMessage}`);
    return failure(400, parsed.errorMessage);
  }

  const recipient = await readRecipient(
    parsed.submission.recipientToken,
    dependencies.tokenKeys,
  );
  if (!recipient) {
    console.warn("[contactform] rejected: missing or invalid recipient token");
    return failure(400, GENERIC_ERROR_MESSAGE);
  }

  return deliver(parsed.submission, recipient, dependencies);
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
  const { success } = await rateLimiter.limit({ key });
  return success;
}

async function readForm(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    return new FormData();
  }
}

async function readRecipient(
  token: string,
  keys: string,
): Promise<string | null> {
  if (!token || !keys) {
    return null;
  }
  return readRecipientToken(token, keys);
}

async function toAttachment(file: File | undefined) {
  if (!file) {
    return undefined;
  }
  return {
    content: await file.arrayBuffer(),
    filename: file.name,
    type: file.type || "application/octet-stream",
    disposition: "attachment" as const,
  };
}

function failure(status: number, errorMessage: string): Response {
  return Response.json({ success: false, errorMessage }, { status });
}
