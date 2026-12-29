import * as Components from "../App.Components";

// The component SiteLayout renders the page with, or undefined when the page names one that does not exist.
export function findPageComponent(componentName: string | undefined): any {
  if (!componentName || !Object.hasOwn(Components, componentName)) {
    return undefined;
  }
  return (Components as any)[componentName];
}

export function hasPageComponent(pageData: any): boolean {
  const componentName = pageData?.child?.componentName;
  return !componentName || findPageComponent(componentName) !== undefined;
}
