import { parse } from "node-html-parser";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("/App.Components", () => ({
  ContentArea: () => null,
  RichTextArea: () => null,
}));

const SubCategoryPage = (await import("./SubCategoryPage")).default;

describe("SubCategoryPage", () => {
  // Analytics tells the ways to a schema apart by this class.
  it("marks its schemas as reached through the categories", () => {
    const markup = parse(
      renderToStaticMarkup(
        <SubCategoryPage
          pageName="Underkategori"
          schemas={[{ id: "1", title: "Testskjema", url: "/test/" }]}
        />,
      ),
    );

    expect(
      markup.querySelectorAll(".search-item__item--category"),
    ).toHaveLength(1);
  });
});
