import { env } from "cloudflare:workers";
import type { Locale } from "@i18n/index";
import { getContactFormBlocks } from "@transformers/contactFormData";
import { pageRecipientToken } from "./pageRecipientToken";

export interface ContactPageForm {
  schemaId: string;
  recipientToken: string;
}

/**
 * What a contact page's form needs from Umbraco. The page itself calls it, not a component, since the status and
 * headers are sent before components render: only then can it fail with a 500 or set `Cache-Control`.
 */
export async function readContactPageForm(
  locale: Locale,
  isBusiness: boolean,
  headers: Headers,
): Promise<ContactPageForm> {
  const { blocks, fromLastRead } = await getContactFormBlocks(locale);
  // A purge for a changed support address may have come while Umbraco was down.
  if (fromLastRead) {
    headers.set("Cache-Control", "no-store");
  }
  const block = blocks.find((b) => b.startCompanyFormat === isBusiness);
  const recipientToken = await pageRecipientToken(
    block?.supportEmail,
    env.CONTACT_FORM_TOKEN_KEYS,
    env.SEND_CONTACT_FORM_VIA_CLOUDFLARE === "true",
  );
  return { schemaId: block?.schemaId ?? "", recipientToken };
}
