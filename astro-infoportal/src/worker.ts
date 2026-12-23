import { handle } from "@astrojs/cloudflare/handler";

// The Worker's entry, in place of the adapter's own, so it can export the Durable Object classes it binds.
export { ContactFormQuota } from "./Services/ContactForm/ContactFormQuota";

export default { fetch: handle };
