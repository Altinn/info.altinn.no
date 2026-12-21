import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SubsidyOverviewPage from "./SubsidyOverviewPage";

describe("SubsidyOverviewPage", () => {
  it("renders the heading and the filter options on the server", () => {
    const markup = renderToStaticMarkup(
      <SubsidyOverviewPage
        pageName="Støtteordninger"
        mainIntro="Finn støtteordninger."
        subsidyOverview={{
          subsidies: [],
          purposeOptions: [{ id: "p1", title: "Eksport" }],
          industryOptions: [{ id: "i1", title: "Fiske" }],
        }}
      />,
    );

    expect(markup).toContain("Støtteordninger");
    expect(markup).toContain("Finn støtteordninger.");
    expect(markup).toContain("Eksport");
    expect(markup).toContain("Fiske");
  });
});
