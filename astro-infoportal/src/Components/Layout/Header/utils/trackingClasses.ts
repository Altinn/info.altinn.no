import type { AccountMenuItemProps } from "@altinn/altinn-components";

export const GLOBAL_MENU_ITEM_CLASS = "global-menu__item";

// Account items show names, birth dates and organisation numbers. Analytics
// must never read their text, so they get a class of their own, apart from the
// menu items, which hold none. The selector around them gets no class: it also
// holds the search field, where users type names.
export const ACCOUNT_SELECTOR_ACCOUNT_CLASS = "account-selector__account";

export const globalMenuItemClassName = (id: string): string =>
  `${GLOBAL_MENU_ITEM_CLASS} ${GLOBAL_MENU_ITEM_CLASS}--${id}`;

export const withAccountTrackingClass = (
  items: AccountMenuItemProps[],
): AccountMenuItemProps[] =>
  items.map((item) => ({
    ...item,
    className: [item.className, ACCOUNT_SELECTOR_ACCOUNT_CLASS]
      .filter(Boolean)
      .join(" "),
  }));
