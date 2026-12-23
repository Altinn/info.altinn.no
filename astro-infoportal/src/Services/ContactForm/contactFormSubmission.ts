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

export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export const GENERIC_ERROR_MESSAGE =
  "Unable to send contact form. Please try again later.";

const ALLOWED_EXTENSIONS = new Set([
  "bmp",
  "jpg",
  "jpeg",
  "png",
  "gif",
  "txt",
  "log",
  "csv",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "pdf",
  "odt",
  "ods",
  "odp",
  "rtf",
  "rar",
  "zip",
  "7z",
  "gdoc",
  "gsheet",
  "gslide",
  "htm",
  "html",
  "eml",
  "msg",
]);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  if (name.length < 2 || hasLineBreak(name)) {
    return "Name is required.";
  }
  if (!EMAIL_PATTERN.test(email)) {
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
  return null;
}

function validateAttachment(file: File): string | null {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return "File is too large. Maximum size is 15 MB";
  }
  if (!ALLOWED_EXTENSIONS.has(extensionOf(file.name))) {
    return `Invalid file type. Allowed types: ${[...ALLOWED_EXTENSIONS].map((extension) => `.${extension}`).join(", ")}`;
  }
  return null;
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

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot + 1).toLowerCase();
}

function hasLineBreak(value: string): boolean {
  return /[\r\n]/.test(value);
}
