import { isEmailAddress } from "./emailAddress";
import { createRecipientToken } from "./recipientToken";

export async function pageRecipientToken(
  supportEmail: string | undefined,
  keys: string | undefined,
  required: boolean,
): Promise<string> {
  // supportEmail is undefined when Umbraco gave no contact form. No purge follows when it recovers, so the page fails
  // rather than be cached with a form that can't send.
  if (supportEmail === undefined && required) {
    throw new Error("Umbraco gave no contact form for the page.");
  }
  if (!supportEmail || !isEmailAddress(supportEmail)) {
    // An editor fixes the block and publishes the contactFormPage, which purges the page, so it can be cached without
    // a token.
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
