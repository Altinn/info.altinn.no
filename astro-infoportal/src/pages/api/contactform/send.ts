import { env } from "cloudflare:workers";
import { UMBRACO_API_URL } from "@api/umbraco/client";
import {
  type EmailLimit,
  type EmailSender,
  sendContactForm,
} from "@services/ContactForm/sendContactForm";
import type { APIRoute } from "astro";

export const prerender = false;

// Must be in allowed_sender_addresses of CONTACT_FORM_EMAIL in wrangler.jsonc.
const FROM_ADDRESS = "noreply@altinn.no";
// A week: covers a page a day old in the edge cache and a snapshot as old as an outage of up to six days.
const TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// The call the route makes on the CONTACT_FORM_RATE_LIMITER binding.
interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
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
    emailLimit: environmentLimit(),
    tokenKeys: env.CONTACT_FORM_TOKEN_KEYS ?? "",
    tokenMaxAgeMs: TOKEN_MAX_AGE_MS,
    fromAddress: FROM_ADDRESS,
  });
};

// One key for every post, so the limit in wrangler.jsonc is for the whole environment, though Cloudflare counts it
// in each of its locations.
function environmentLimit(): EmailLimit {
  const limiter = env.CONTACT_FORM_RATE_LIMITER as unknown as RateLimiter;
  return {
    take: async () => (await limiter.limit({ key: "environment" })).success,
  };
}
