import {
  fetchUmbracoContent,
  fetchUmbracoContentList,
} from "@api/umbraco/client";
import { getContactPageUrl } from "@constants/contactPages";
import type { Locale } from "@i18n/index";

export interface ContactFormBlockData {
  schemaId: string;
  supportEmail: string;
  startCompanyFormat: boolean;
}

async function fetchReferencedContent(reference: any, locale: Locale) {
  const target = reference?.route?.path || reference?.id;

  if (!target) {
    return reference;
  }

  return fetchUmbracoContent(target, locale);
}

// Used only when Umbraco can't be reached, so the contact page and its form keep working. Otherwise Umbraco is asked
// on every render, so a render after a purge sees a changed support address.
const lastReadBlocks = new Map<Locale, ContactFormBlockData[]>();

// How long a render waits for Umbraco when it has contact forms to fall back on.
const READ_TIMEOUT_MS = 3000;

export interface ContactFormBlocks {
  blocks: ContactFormBlockData[];
  /** Read earlier, because Umbraco can't be reached: a page made from them must not be cached. */
  fromLastRead: boolean;
}

export async function getContactFormBlocks(
  locale: Locale,
): Promise<ContactFormBlocks> {
  const lastRead = lastReadBlocks.get(locale);
  try {
    const blocks = await (lastRead
      ? withTimeout(readContactFormBlocks(locale), READ_TIMEOUT_MS)
      : readContactFormBlocks(locale));
    // Umbraco's client gives an empty list for some failures, such as a failed bokmål retry, so it is never kept.
    if (blocks.length === 0) {
      if (lastRead) {
        throw new Error("Umbraco gave no contact forms");
      }
      return { blocks, fromLastRead: false };
    }
    lastReadBlocks.set(locale, blocks);
    return { blocks, fromLastRead: false };
  } catch (error) {
    if (!lastRead) {
      throw error;
    }
    console.warn(
      `[contactform] Umbraco can't be reached, so the page uses the contact forms it last read: ${error}`,
    );
    return { blocks: lastRead, fromLastRead: true };
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`no answer within ${ms} ms`)),
      ms,
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function readContactFormBlocks(
  locale: Locale,
): Promise<ContactFormBlockData[]> {
  const pages = await fetchUmbracoContentList(
    ["contentType:contactFormPage"],
    1,
    locale,
  );
  const page = await fetchReferencedContent(pages?.[0], locale);
  const formTypeArea = page?.properties?.formTypeArea;
  const rawItems: any[] = Array.isArray(formTypeArea)
    ? formTypeArea
    : Array.isArray(formTypeArea?.items)
      ? formTypeArea.items
      : [];

  return Promise.all(
    rawItems.map(async (rawBlock) => {
      const blockData =
        rawBlock?.content ?? (await fetchReferencedContent(rawBlock, locale));
      const props = blockData?.properties ?? rawBlock?.properties ?? {};
      return {
        // Umbraco GUID of the contactFormBlock — backend looks up supportEmail from this.
        schemaId: blockData?.id ?? rawBlock?.id ?? "",
        supportEmail: String(props.supportEmail ?? "").trim(),
        startCompanyFormat: !!props.startCompanyFormat,
      };
    }),
  );
}

export function addContactPageUrls(value: any, locale: Locale): any {
  if (Array.isArray(value)) {
    return value.map((item) => addContactPageUrls(item, locale));
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  const result = Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      addContactPageUrls(nestedValue, locale),
    ]),
  );

  if (
    result.componentName === "ContactListBlock" &&
    result.contactFormLocation
  ) {
    result.contactPageUrl ??= getContactPageUrl(result.contactNumber, locale);
  }

  if (
    result.componentName === "DoYouNeedHelpBlock" &&
    result.showContactFormButton
  ) {
    result.contactPageUrl ??= getContactPageUrl(result.phoneNumber, locale);
  }

  return result;
}
