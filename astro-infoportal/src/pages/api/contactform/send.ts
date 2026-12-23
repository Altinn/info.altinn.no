import { env } from "cloudflare:workers";
import { UMBRACO_API_URL } from "@api/umbraco/client";
import {
  type EmailSender,
  type RateLimiter,
  sendContactForm,
} from "@services/ContactForm/sendContactForm";
import type { APIRoute } from "astro";

export const prerender = false;

const DEFAULT_FROM_ADDRESS = "noreply@altinn.no";

export const POST: APIRoute = async ({ request, url }) => {
  // TODO: Remove the flag, the proxy and Umbraco's ContactForm once every environment sends through Cloudflare.
  if (env.SEND_CONTACT_FORM_VIA_CLOUDFLARE !== "true") {
    return fetch(
      new Request(new URL(url.pathname + url.search, UMBRACO_API_URL), request),
    );
  }

  return sendContactForm(request, {
    email: env.CONTACT_FORM_EMAIL as unknown as EmailSender,
    rateLimiter: env.CONTACT_FORM_RATE_LIMITER as unknown as RateLimiter,
    tokenKeys: env.CONTACT_FORM_TOKEN_KEYS ?? "",
    fromAddress: env.CONTACT_FORM_FROM_ADDRESS || DEFAULT_FROM_ADDRESS,
  });
};
