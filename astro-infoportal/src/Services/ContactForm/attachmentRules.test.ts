import { describe, expect, it } from "vitest";
import { findAttachmentProblem, MAX_ATTACHMENT_BYTES } from "./attachmentRules";

describe("findAttachmentProblem", () => {
  it("accepts an allowed extension in any case up to the limit", () => {
    expect(
      findAttachmentProblem({ name: "Skjema.PDF", size: MAX_ATTACHMENT_BYTES }),
    ).toBeNull();
  });

  it("rejects a file over the limit", () => {
    expect(
      findAttachmentProblem({ name: "a.pdf", size: MAX_ATTACHMENT_BYTES + 1 }),
    ).toBe("tooLarge");
  });

  it.each(["a.exe", "pdf", "a.pdf.js"])("rejects %s", (name) => {
    expect(findAttachmentProblem({ name, size: 1 })).toBe(
      "extensionNotAllowed",
    );
  });
});
