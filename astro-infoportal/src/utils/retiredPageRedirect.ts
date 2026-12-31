import { contactPagePaths } from "@constants/contactPages";
import type { Locale } from "@i18n/index";

// Pages of these types are no longer shown, but stay published because other pages read from them: the contact
// forms take their form types and support addresses from the contactFormPage.
export function retiredPageRedirectPath(
  contentType: string | undefined,
  locale: Locale,
): string | null {
  if (contentType === "contactFormPage") return contactPagePaths[locale].altinn;
  return null;
}
