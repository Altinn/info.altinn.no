import { describe, expect, it } from "vitest";
import { buildMenuItems } from "./menuBuilder";

const page = (text: string, url: string) => ({ text, url });

const pages = {
  inboxPage: page("Innboks", "https://af.altinn.no/"),
  schemaOverviewPage: page("Alle skjema og tjenester", "/skjemaoversikt/"),
  profilePage: page("Profil", "https://af.altinn.no/profile"),
  helpPage: page("Trenger du hjelp?", "/hjelp/"),
};

describe("buildMenuItems", () => {
  it("gives every item the global menu class and one named after its id", () => {
    const items = buildMenuItems(pages, true, "");

    expect(items.map((item) => item.className)).toEqual([
      "global-menu__item global-menu__item--inbox",
      "global-menu__item global-menu__item--schemaoverview",
      "global-menu__item global-menu__item--logged-in",
      "global-menu__item global-menu__item--help",
    ]);
  });
});
