import { env } from "cloudflare:workers";
import { UMBRACO_API_URL } from "@api/umbraco/client";
import { HOUR_MS } from "@services/ContactForm/hourlyQuota";
import {
  type EmailQuota,
  type EmailSender,
  sendContactForm,
} from "@services/ContactForm/sendContactForm";
import type { APIRoute } from "astro";

export const prerender = false;

// Must be in allowed_sender_addresses of CONTACT_FORM_EMAIL in wrangler.jsonc.
const FROM_ADDRESS = "noreply@altinn.no";
// Like Umbraco's limit for the contact form.
const MAX_EMAILS_PER_HOUR = 100;
// Covers a page a day old in the edge cache and a snapshot as old as an outage of up to six days.
const TOKEN_MAX_AGE_HOURS = 168;

// The calls the route makes on the ContactFormQuota Durable Object binding.
interface QuotaNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { take(limit: number): Promise<boolean> };
}

export const POST: APIRoute = async ({ request, url }) => {
  // TODO: Remove the flag, the proxy and Umbraco's ContactForm once every environment sends through Cloudflare.
  if (env.SEND_CONTACT_FORM_VIA_CLOUDFLARE !== "true") {
    return fetch(
      new Request(new URL(url.pathname + url.search, UMBRACO_API_URL), request),
    );
  }

  return sendContactForm(request, {
    email: env.CONTACT_FORM_EMAIL as unknown as EmailSender,
    emailQuota: environmentQuota(),
    tokenKeys: env.CONTACT_FORM_TOKEN_KEYS ?? "",
    tokenMaxAgeMs: TOKEN_MAX_AGE_HOURS * HOUR_MS,
    fromAddress: FROM_ADDRESS,
  });
};

function environmentQuota(): EmailQuota {
  const namespace = env.CONTACT_FORM_QUOTA as unknown as QuotaNamespace;
  return {
    take: () =>
      namespace
        .get(namespace.idFromName("environment"))
        .take(MAX_EMAILS_PER_HOUR),
  };
}
