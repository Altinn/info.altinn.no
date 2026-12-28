import type { AccountMenuItemProps } from "@altinn/altinn-components";
import { describe, expect, it } from "vitest";
import { withAccountTrackingClass } from "./trackingClasses";

const account = (
  overrides: Partial<AccountMenuItemProps> = {},
): AccountMenuItemProps => ({
  id: "1",
  type: "person",
  name: "Test Testesen",
  ...overrides,
});

describe("withAccountTrackingClass", () => {
  it("adds the account class, apart from the global menu class", () => {
    const [item] = withAccountTrackingClass([account()]);

    expect(item.className).toBe("account-selector__account");
    expect(item.className).not.toContain("global-menu");
  });

  it("keeps a class the item already has", () => {
    const [item] = withAccountTrackingClass([account({ className: "own" })]);

    expect(item.className).toBe("own account-selector__account");
  });
});
