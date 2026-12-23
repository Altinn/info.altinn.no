import { createRecipientToken } from "./recipientToken";

/**
 * The token a contact page carries for its support address, or "" when there is no address or key, or the address is
 * not one email address. When the form sends through Cloudflare, it needs the token, so it throws instead: the page
 * then fails, and is not cached, rather than being cached with a form that can't send.
 */
export async function pageRecipientToken(
  supportEmail: string | undefined,
  keys: string | undefined,
  required: boolean,
): Promise<string> {
  const token = await tryCreateToken(supportEmail, keys);
  if (!token && required) {
    throw new Error("The contact page has no recipient token.");
  }
  return token;
}

async function tryCreateToken(
  supportEmail: string | undefined,
  keys: string | undefined,
): Promise<string> {
  if (!supportEmail || !keys) {
    console.warn("[contactform] no support address or token key for the page");
    return "";
  }
  try {
    return await createRecipientToken(supportEmail, keys);
  } catch (error) {
    console.error(
      `[contactform] failed to create the recipient token: ${error}`,
    );
    return "";
  }
}
