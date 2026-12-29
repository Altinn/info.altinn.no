const LEGACY_CONTENT_PREFIX = "/EPiServer/CMS/Content";

// Some links imported from the old CMS point to /EPiServer/CMS/Content/<path>,,<id>.
// Returns the path they should go to on this site, or null for any other path.
export function legacyContentRedirectPath(pathname: string): string | null {
  if (!pathname.startsWith(LEGACY_CONTENT_PREFIX)) return null;

  const rest = pathname.slice(LEGACY_CONTENT_PREFIX.length).split(",")[0];
  // A single leading slash keeps the target on this site.
  return `/${rest.replace(/^[/\\]+/, "")}`;
}
