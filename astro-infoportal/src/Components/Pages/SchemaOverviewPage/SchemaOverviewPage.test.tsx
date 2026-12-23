import { parse } from "node-html-parser";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SchemaOverviewPage from "./SchemaOverviewPage";

describe("SchemaOverviewPage", () => {
  // Analytics tells the ways to a schema apart by this class.
  it("marks the recommended schemas as such", () => {
    const markup = parse(
      renderToStaticMarkup(
        <SchemaOverviewPage
          recommendedSchemasHeaderText="Aktuelle skjema og tjenester"
          recommendedSchemas={[{ pageName: "Testskjema", url: "/test/" }]}
        />,
      ),
    );

    expect(
      markup.querySelectorAll(".search-item__item--recommended"),
    ).toHaveLength(1);
  });
});
