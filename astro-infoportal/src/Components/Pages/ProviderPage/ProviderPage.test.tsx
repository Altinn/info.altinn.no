import { parse } from "node-html-parser";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("/App.Components", () => ({
  OperationalMessage: () => null,
  ProviderContactInformationBlock: () => null,
}));

const ProviderPage = (await import("./ProviderPage")).default;

describe("ProviderPage", () => {
  // Analytics tells the ways to a schema apart by this class.
  it("marks its schemas as reached through the providers", () => {
    const markup = parse(
      renderToStaticMarkup(
        <ProviderPage
          pageName="Testetaten"
          schemas={[{ id: "1", title: "Testskjema", url: "/test/" }]}
        />,
      ),
    );

    expect(
      markup.querySelectorAll(".search-item__item--provider"),
    ).toHaveLength(1);
  });
});
