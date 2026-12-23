import { env } from "cloudflare:workers";
import { UMBRACO_API_URL } from "@api/umbraco/client";
import { HOUR_MS } from "@services/ContactForm/hourlyQuota";
import { numberSetting } from "@services/ContactForm/numberSetting";
import {
  type EmailQuota,
  type EmailSender,
  type RateLimiter,
  sendContactForm,
} from "@services/ContactForm/sendContactForm";
import type { APIRoute } from "astro";

export const prerender = false;

const DEFAULT_FROM_ADDRESS = "noreply@altinn.no";
const DEFAULT_MAX_EMAILS_PER_HOUR = 100;
const DEFAULT_TOKEN_MAX_AGE_HOURS = 168;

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
    rateLimiter: env.CONTACT_FORM_RATE_LIMITER as unknown as RateLimiter,
    tokenKeys: env.CONTACT_FORM_TOKEN_KEYS ?? "",
    tokenMaxAgeMs:
      numberSetting(
        "CONTACT_FORM_TOKEN_MAX_AGE_HOURS",
        env.CONTACT_FORM_TOKEN_MAX_AGE_HOURS,
        DEFAULT_TOKEN_MAX_AGE_HOURS,
      ) * HOUR_MS,
    fromAddress: env.CONTACT_FORM_FROM_ADDRESS || DEFAULT_FROM_ADDRESS,
  });
};

function environmentQuota(): EmailQuota {
  const namespace = env.CONTACT_FORM_QUOTA as unknown as QuotaNamespace;
  const limit = numberSetting(
    "CONTACT_FORM_MAX_EMAILS_PER_HOUR",
    env.CONTACT_FORM_MAX_EMAILS_PER_HOUR,
    DEFAULT_MAX_EMAILS_PER_HOUR,
  );
  return {
    take: () => namespace.get(namespace.idFromName("environment")).take(limit),
  };
}
