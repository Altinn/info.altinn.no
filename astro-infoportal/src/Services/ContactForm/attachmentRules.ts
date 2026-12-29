// The browser form and the endpoint share these rules, so they agree on which files can be sent.

export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export const ALLOWED_ATTACHMENT_EXTENSIONS = [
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
];

export type AttachmentProblem = "tooLarge" | "extensionNotAllowed";

export function findAttachmentProblem(file: {
  name: string;
  size: number;
}): AttachmentProblem | null {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return "tooLarge";
  }
  if (!ALLOWED_ATTACHMENT_EXTENSIONS.includes(extensionOf(file.name))) {
    return "extensionNotAllowed";
  }
  return null;
}

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot + 1).toLowerCase();
}
