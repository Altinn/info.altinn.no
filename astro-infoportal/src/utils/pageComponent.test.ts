import { describe, expect, it, vi } from "vitest";

vi.mock("../App.Components", () => ({ HelpPage: () => null }));

import { hasPageComponent } from "./pageComponent";

describe("hasPageComponent", () => {
  it("finds a component in the registry", () => {
    expect(hasPageComponent({ child: { componentName: "HelpPage" } })).toBe(
      true,
    );
  });

  it("reports a component that is not in the registry", () => {
    expect(hasPageComponent({ child: { componentName: "RemovedPage" } })).toBe(
      false,
    );
    expect(hasPageComponent({ child: { componentName: "toString" } })).toBe(
      false,
    );
  });

  it("accepts a page with no content, which renders the layout alone", () => {
    expect(hasPageComponent({ child: null })).toBe(true);
  });
});
