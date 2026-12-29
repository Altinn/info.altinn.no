import type {
  AccountMenuItemProps,
  GlobalHeaderProps,
} from "@altinn/altinn-components";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const account: AccountMenuItemProps = {
  id: "1",
  type: "person",
  name: "Test Testesen",
  className: "from-library",
};

vi.mock("@altinn/altinn-components", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@altinn/altinn-components")>()),
  useAccountSelector: () => ({
    accountMenu: { items: [account], currentAccount: account },
    loading: false,
  }),
}));

const useHeaderConfig = (await import("./useHeaderConfig")).default;

let headerProps: GlobalHeaderProps | undefined;

const HeaderConfigProbe = () => {
  headerProps = useHeaderConfig({}).headerProps;
  return null;
};

const renderHeaderProps = (): GlobalHeaderProps => {
  headerProps = undefined;
  renderToStaticMarkup(<HeaderConfigProbe />);
  if (!headerProps) throw new Error("Expected the hook to run");
  return headerProps;
};

describe("useHeaderConfig account selector", () => {
  it("gives the header's accounts the account class", () => {
    const { accountSelector } = renderHeaderProps();

    expect(accountSelector?.accountMenu.items).toEqual([
      { ...account, className: "from-library account-selector__account" },
    ]);
  });

  it("puts no class on the selector around the accounts", () => {
    const { accountSelector } = renderHeaderProps();

    expect(accountSelector?.className).toBeUndefined();
  });
});
