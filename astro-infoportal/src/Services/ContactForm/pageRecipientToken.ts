import { createRecipientToken } from "./recipientToken";

/**
 * The token a contact page carries for its support address, or "" when there is no address or key, or the address is
 * not one email address. The page still renders without a token: the form then fails to send only when it goes through
 * Cloudflare.
 */
export async function pageRecipientToken(
  supportEmail: string | undefined,
  keys: string | undefined,
): Promise<string> {
  if (!supportEmail || !keys) {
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
