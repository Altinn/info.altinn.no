import { isEmailAddress } from "./emailAddress";
import { createRecipientToken } from "./recipientToken";

/**
 * The token a contact page carries for its support address, or "" when it can't have one. Only when the form sends
 * through Cloudflare (`required`) does a missing token matter: a support address that is not one email address is
 * then logged, and a missing or unusable key throws.
 */
export async function pageRecipientToken(
  supportEmail: string | undefined,
  keys: string | undefined,
  required: boolean,
): Promise<string> {
  if (!supportEmail || !isEmailAddress(supportEmail)) {
    // An editor fixes this by publishing the block, which purges the page, so the page can be cached without a token.
    if (required) {
      console.error(
        "[contactform] the support address is not one email address, so the form can't send",
      );
    }
    return "";
  }
  try {
    return await createRecipientToken(supportEmail, keys ?? "");
  } catch (error) {
    // A fixed key is not followed by a purge, so the page fails, and is not cached, rather than keeping a form that
    // can't send.
    if (required) {
      throw error;
    }
    return "";
  }
}
