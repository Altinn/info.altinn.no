import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchUmbracoContent, fetchUmbracoContentList } = vi.hoisted(() => ({
  fetchUmbracoContent: vi.fn(),
  fetchUmbracoContentList: vi.fn(),
}));

vi.mock("@api/umbraco/client", () => ({
  fetchUmbracoContent,
  fetchUmbracoContentList,
}));

import { getContactFormBlocks } from "./contactFormData";

const pageReference = { id: "page-id", route: { path: "/kontakt/" } };

function contactFormPage(formTypeArea: unknown) {
  return { id: "page-id", properties: { formTypeArea } };
}

describe("getContactFormBlocks", () => {
  beforeEach(() => {
    fetchUmbracoContent.mockReset();
    fetchUmbracoContentList.mockReset();
    fetchUmbracoContentList.mockResolvedValue([pageReference]);
  });

  it("reads the trimmed support address of a block node the page picks", async () => {
    const blockReference = { id: "block-id", route: { path: "/bedrift/" } };
    fetchUmbracoContent.mockImplementation(async (target: string) =>
      target === "/kontakt/"
        ? contactFormPage([blockReference])
        : {
            id: "block-id",
            properties: {
              supportEmail: "  business@example.com \n",
              startCompanyFormat: true,
            },
          },
    );

    expect((await getContactFormBlocks("nb")).blocks).toEqual([
      {
        schemaId: "block-id",
        supportEmail: "business@example.com",
        startCompanyFormat: true,
      },
    ]);
    expect(fetchUmbracoContent).toHaveBeenCalledWith("/bedrift/", "nb");
  });

  it("reads the support address of a block with its content inline", async () => {
    fetchUmbracoContent.mockResolvedValue(
      contactFormPage({
        items: [
          {
            content: {
              id: "inline-id",
              properties: { supportEmail: " altinn@example.com " },
            },
          },
        ],
      }),
    );

    expect((await getContactFormBlocks("en")).blocks).toEqual([
      {
        schemaId: "inline-id",
        supportEmail: "altinn@example.com",
        startCompanyFormat: false,
      },
    ]);
    expect(fetchUmbracoContent).toHaveBeenCalledTimes(1);
  });

  it("keeps each address with its own form, so each page sends to its own mailbox", async () => {
    fetchUmbracoContent.mockResolvedValue(
      contactFormPage([
        {
          content: {
            id: "altinn-id",
            properties: { supportEmail: "altinn@example.com" },
          },
        },
        {
          content: {
            id: "business-id",
            properties: {
              supportEmail: "business@example.com",
              startCompanyFormat: true,
            },
          },
        },
      ]),
    );

    expect((await getContactFormBlocks("nb")).blocks).toEqual([
      {
        schemaId: "altinn-id",
        supportEmail: "altinn@example.com",
        startCompanyFormat: false,
      },
      {
        schemaId: "business-id",
        supportEmail: "business@example.com",
        startCompanyFormat: true,
      },
    ]);
  });

  it("gives an empty address when the block has none", async () => {
    fetchUmbracoContent.mockResolvedValue(
      contactFormPage([{ content: { id: "no-email", properties: {} } }]),
    );

    expect((await getContactFormBlocks("nb")).blocks).toEqual([
      { schemaId: "no-email", supportEmail: "", startCompanyFormat: false },
    ]);
  });

  it("uses the contact forms it last read when Umbraco can't be reached, and Umbraco's again once it answers", async () => {
    const block = (supportEmail: string) =>
      contactFormPage([
        { content: { id: "block-id", properties: { supportEmail } } },
      ]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchUmbracoContent.mockResolvedValue(block("old@example.com"));
    await getContactFormBlocks("nn");

    fetchUmbracoContentList.mockRejectedValueOnce(new Error("503"));
    expect(await getContactFormBlocks("nn")).toMatchObject({
      blocks: [{ supportEmail: "old@example.com" }],
      fromLastRead: true,
    });
    expect(warn).toHaveBeenCalledOnce();

    fetchUmbracoContent.mockResolvedValue(block("new@example.com"));
    expect(await getContactFormBlocks("nn")).toMatchObject({
      blocks: [{ supportEmail: "new@example.com" }],
      fromLastRead: false,
    });
    warn.mockRestore();
  });

  it("fails when Umbraco can't be reached and it has read no contact forms for the language", async () => {
    vi.resetModules();
    const fresh = await import("./contactFormData");
    fetchUmbracoContentList.mockRejectedValueOnce(new Error("503"));

    await expect(fresh.getContactFormBlocks("en")).rejects.toThrow("503");
  });

  it("keeps the contact forms it last read when Umbraco gives an empty list", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchUmbracoContent.mockResolvedValue(
      contactFormPage([
        {
          content: {
            id: "kept",
            properties: { supportEmail: "a@example.com" },
          },
        },
      ]),
    );
    await getContactFormBlocks("en");

    fetchUmbracoContentList.mockResolvedValueOnce([]);
    expect(await getContactFormBlocks("en")).toMatchObject({
      blocks: [{ schemaId: "kept" }],
      fromLastRead: true,
    });
    expect((await getContactFormBlocks("en")).fromLastRead).toBe(false);
    vi.restoreAllMocks();
  });

  it("uses the contact forms it last read when Umbraco doesn't answer within 3 seconds", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchUmbracoContent.mockResolvedValue(
      contactFormPage([
        {
          content: {
            id: "kept",
            properties: { supportEmail: "a@example.com" },
          },
        },
      ]),
    );
    await getContactFormBlocks("nb");
    vi.useFakeTimers();
    fetchUmbracoContentList.mockReturnValueOnce(new Promise(() => {}));

    const blocks = getContactFormBlocks("nb");
    await vi.advanceTimersByTimeAsync(3000);

    expect(await blocks).toMatchObject({
      blocks: [{ schemaId: "kept" }],
      fromLastRead: true,
    });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("does not keep an empty list as the contact forms to fall back on", async () => {
    vi.resetModules();
    const fresh = await import("./contactFormData");
    fetchUmbracoContentList.mockResolvedValueOnce([]);
    expect((await fresh.getContactFormBlocks("nn")).blocks).toEqual([]);

    fetchUmbracoContentList.mockRejectedValueOnce(new Error("503"));

    await expect(fresh.getContactFormBlocks("nn")).rejects.toThrow("503");
  });
});
