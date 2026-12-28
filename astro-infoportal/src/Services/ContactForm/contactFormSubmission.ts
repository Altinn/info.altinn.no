import {
  ALLOWED_ATTACHMENT_EXTENSIONS,
  findAttachmentProblem,
} from "./attachmentRules";
import { isEmailAddress } from "./emailAddress";

export interface ContactFormFields {
  name: string;
  email: string;
  phone: string;
  organizationNumber: string;
  subject: string;
  message: string;
}

export interface ContactFormSubmission {
  fields: ContactFormFields;
  recipientToken: string;
  attachment?: File;
}

export type ContactFormParseResult =
  | { ok: true; submission: ContactFormSubmission }
  | { ok: false; errorMessage: string };

export const GENERIC_ERROR_MESSAGE =
  "Unable to send contact form. Please try again later.";

// Far above what a person writes, and low enough that the email built from them stays small.
export const MAX_MESSAGE_LENGTH = 50_000;
export const MAX_FIELD_LENGTH = 500;

export const ATTACHMENT_TOO_LARGE_MESSAGE =
  "File is too large. Maximum size is 15 MB";

/** Reads the posted form, with the same rules as the form itself checks before it sends. */
export function parseContactForm(form: FormData): ContactFormParseResult {
  if (text(form, "location").trim()) {
    return { ok: false, errorMessage: GENERIC_ERROR_MESSAGE };
  }

  const fieldsError = validateFields(form);
  if (fieldsError) {
    return { ok: false, errorMessage: fieldsError };
  }

  const attachment = form.get("attachment");
  const file =
    attachment instanceof File && attachment.size > 0 ? attachment : undefined;
  const attachmentError = file && validateAttachment(file);
  if (attachmentError) {
    return { ok: false, errorMessage: attachmentError };
  }

  return {
    ok: true,
    submission: {
      fields: readFields(form),
      recipientToken: text(form, "recipientToken").trim(),
      attachment: file,
    },
  };
}

function validateFields(form: FormData): string | null {
  const { name, email, phone, organizationNumber, subject, message } =
    readFields(form);

  // Checked first, so the patterns below never see a long value.
  if (
    [
      name,
      email,
      phone,
      organizationNumber,
      subject,
      text(form, "recipientToken"),
    ].some((value) => value.length > MAX_FIELD_LENGTH)
  ) {
    return GENERIC_ERROR_MESSAGE;
  }
  if (name.length < 2 || hasLineBreak(name)) {
    return "Name is required.";
  }
  if (!isEmailAddress(email)) {
    return "A valid email address is required.";
  }
  if (phone && !/^\d{8}$/.test(phone)) {
    return "Phone must be 8 digits.";
  }
  if (organizationNumber && !/^\d{9}$/.test(organizationNumber)) {
    return "Organization number must be 9 digits.";
  }
  if (subject.length < 3 || hasLineBreak(subject)) {
    return "Subject is required.";
  }
  if (!message) {
    return "Message is required.";
  }
  // The browser counts a line break as one character but sends it as \r\n.
  if (message.replace(/\r\n/g, "\n").length > MAX_MESSAGE_LENGTH) {
    return "Message is too long.";
  }
  return null;
}

function validateAttachment(file: File): string | null {
  switch (findAttachmentProblem(file)) {
    case "tooLarge":
      return ATTACHMENT_TOO_LARGE_MESSAGE;
    case "extensionNotAllowed":
      return `Invalid file type. Allowed types: ${ALLOWED_ATTACHMENT_EXTENSIONS.map((extension) => `.${extension}`).join(", ")}`;
    default:
      return null;
  }
}

function readFields(form: FormData): ContactFormFields {
  return {
    name: text(form, "name").trim(),
    email: text(form, "email").trim(),
    phone: text(form, "phone").trim(),
    organizationNumber: text(form, "organizationNumber").trim(),
    subject: text(form, "subject").trim(),
    message: text(form, "message").trim(),
  };
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function hasLineBreak(value: string): boolean {
  return /[\r\n]/.test(value);
}
