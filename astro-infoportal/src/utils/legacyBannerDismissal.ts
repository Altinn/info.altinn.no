const LEGACY_BANNER_DISMISSED_PREFIX = "infoportal-banner-dismissed";

/**
 * Browser: remove the localStorage entries left by the dismissible top banner
 * (issue #1020). The banner can no longer be closed, so nothing reads them.
 */
export function deleteLegacyBannerDismissals(): void {
  if (typeof window === "undefined") return;
  try {
    const storage = window.localStorage;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(LEGACY_BANNER_DISMISSED_PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Storage is blocked (privacy mode, disabled site data): nothing to remove.
  }
}
