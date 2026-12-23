import type { ContactFormFields } from "./contactFormSubmission";

export interface EmailAttachment {
  content: ArrayBuffer;
  filename: string;
  type: string;
  disposition: "attachment";
}

/** The message as Cloudflare Email Service's `send()` takes it. */
export interface ContactFormEmail {
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
}

/** The email to support, with the same content Umbraco sent: the support agent answers by replying to it. */
export function buildContactFormEmail(
  fields: ContactFormFields,
  recipient: string,
  from: string,
  attachment?: EmailAttachment,
): ContactFormEmail {
  const lines: [string, string][] = [
    ["Emne", fields.subject],
    ["Spørsmål", fields.message],
    ["Navn", fields.name],
    ["Telefon", fields.phone],
    ["Organisasjonsnummer", fields.organizationNumber],
  ];
  const email = escapeHtml(fields.email);

  const html = `<p>${lines
    .map(([label, value]) => `${label}: ${escapeHtml(value)}<br/>`)
    .join("")}E-post: <a href="mailto:${email}">${email}</a></p>`;
  const text = [...lines, ["E-post", fields.email]]
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");

  return {
    from,
    to: recipient,
    replyTo: fields.email,
    subject: fields.subject,
    html,
    text,
    ...(attachment && { attachments: [attachment] }),
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
