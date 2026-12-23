/**
 * Builder for menu configuration
 */

import type { MenuProps } from "@altinn/altinn-components";
import { formatDisplayName } from "@altinn/altinn-components";
import {
  BellIcon,
  BookmarkIcon,
  Buildings2Icon,
  ChatExclamationmarkIcon,
  GlobeIcon,
  HeartIcon,
  InboxFillIcon,
  InformationSquareIcon,
  MagnifyingGlassIcon,
  MenuGridIcon,
  PadlockLockedFillIcon,
  PersonCircleIcon,
} from "@navikt/aksel-icons";
import type { MenuPages } from "../types/headerTypes";
import { globalMenuItemClassName } from "../utils/trackingClasses";

const isCurrentPage = (currentPath: string, itemUrl?: string): boolean => {
  if (!itemUrl || !currentPath) return false;

  try {
    const url = new URL(itemUrl, window.location.origin);

    if (url.origin !== window.location.origin) {
      return false;
    }

    const itemPath = url.pathname;

    if (currentPath === itemPath) {
      return true;
    }

    if (itemPath !== "/" && currentPath.startsWith(`${itemPath}/`)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
};

export const buildMenuItems = (
  pages: MenuPages,
  isLoggedIn: boolean,
  currentPath: string,
  hasOnlySelfParty = false,
) => {
  const items = [];

  if (pages.inboxPage?.url && pages.inboxPage?.text) {
    items.push({
      id: "inbox",
      groupId: "apps",
      title: pages.inboxPage.text,
      href: pages.inboxPage.url,
      icon: { svgElement: InboxFillIcon, theme: "surface" },
      size: "lg" as const,
      selected: isCurrentPage(currentPath, pages.inboxPage.url),
    });
  }

  if (pages.accessManagementPage?.url && pages.accessManagementPage?.text) {
    items.push({
      id: "access-management",
      groupId: "apps",
      title: pages.accessManagementPage.text,
      href: pages.accessManagementPage.url,
      icon: { svgElement: PadlockLockedFillIcon, theme: "surface" },
      size: "lg" as const,
      selected: isCurrentPage(currentPath, pages.accessManagementPage.url),
    });
  }

  if (pages.schemaOverviewPage?.url && pages.schemaOverviewPage?.text) {
    items.push({
      id: "schemaoverview",
      groupId: "apps",
      title: pages.schemaOverviewPage.text,
      href: pages.schemaOverviewPage.url,
      icon: { svgElement: MenuGridIcon, theme: "surface" },
      size: "lg" as const,
      selected: isCurrentPage(currentPath, pages.schemaOverviewPage.url),
    });
  }

  const searchTitle = pages.searchMenuText || pages.searchTextPlaceholder;
  if (pages.searchPageUrl && searchTitle) {
    items.push({
      id: "altinn-search",
      groupId: "apps",
      title: searchTitle,
      href: pages.searchPageUrl,
      icon: MagnifyingGlassIcon,
      size: "lg" as const,
      selected: isCurrentPage(currentPath, pages.searchPageUrl),
    });
  }

  // Profile and its shortcuts sit right under the apps, as in the Arbeidsflate menu.
  if (isLoggedIn) {
    const profileItems = [
      { id: "logged-in", page: pages.profilePage, icon: PersonCircleIcon },
      // As in Arbeidsflate: hidden when you can only act for yourself.
      ...(hasOnlySelfParty
        ? []
        : [
            { id: "parties", page: pages.partiesPage, icon: HeartIcon },
            { id: "notifications", page: pages.notificationsPage, icon: BellIcon },
          ]),
      { id: "saved-searches", page: pages.savedSearchesPage, icon: BookmarkIcon },
    ];
    for (const { id, page, icon } of profileItems) {
      if (!page?.url || !page?.text) continue;
      items.push({
        id,
        groupId: "loggedin",
        title: page.text,
        href: page.url,
        icon,
        size: "sm" as const,
        selected: isCurrentPage(currentPath, page.url),
      });
    }
  }

  if (pages.startAndRunCompany?.url && pages.startAndRunCompany?.text) {
    items.push({
      id: "start-company",
      groupId: "shortcuts",
      title: pages.startAndRunCompany.text,
      href: pages.startAndRunCompany.url,
      icon: Buildings2Icon,
      size: "sm" as const,
      selected: isCurrentPage(currentPath, pages.startAndRunCompany.url),
    });
  }

  if (pages.helpPage?.url && pages.helpPage?.text) {
    items.push({
      id: "help",
      groupId: "shortcuts",
      title: pages.helpPage.text,
      href: pages.helpPage.url,
      icon: ChatExclamationmarkIcon,
      size: "sm" as const,
      selected: isCurrentPage(currentPath, pages.helpPage.url),
    });
  }

  // Language switching is handled by the LocaleSwitcher component via the
  // `locale` prop on GlobalHeaderProps — not as regular menu items.

  return items.map((item) => ({
    ...item,
    className: globalMenuItemClassName(item.id),
  }));
};

export const buildDesktopMenu = (
  pages: MenuPages,
  isLoggedIn: boolean,
  loggedInAsText: string,
  fullName: string,
  type: "person" | "company",
  currentPath: string,
  hasOnlySelfParty = false,
): MenuProps => {
  const menuItems = buildMenuItems(pages, isLoggedIn, currentPath, hasOnlySelfParty);

  return {
    items: menuItems,
    groups: isLoggedIn
      ? {
        apps: {
          divider: true,
        },
        loggedin: {
          divider: false,
          title: `${loggedInAsText} ${formatDisplayName({ fullName: fullName, type: type, reverseNameOrder: false })}`,
        },
        shortcuts: {
          divider: true,
        },
      }
      : {
        apps: {
          divider: true,
        },
        shortcuts: {
          divider: false,
        }
      },
  } as MenuProps;
};
