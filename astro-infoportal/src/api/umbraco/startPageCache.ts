import { env, waitUntil } from "cloudflare:workers";

// Every page shows the banner the start page picks (see getGlobalData), and some pages read other start page fields,
// so Workers KV keeps a copy per locale instead of every render asking Umbraco. Umbraco deletes the copies through /api/global-data when the
// start page, or a node it picks such as the banner, is published.

export const CACHED_LOCALES = ["nb", "nn", "en"] as const;

// A safety net for a delete that never arrived. Older copies are still served when Umbraco cannot be reached, so
// pages such as search keep their banner while Umbraco is down.
const REFRESH_AFTER_MS = 60 * 60 * 1000;

type StartPage = Record<string, unknown>;

// The part of Workers KV this module uses, so tests can pass a fake.
export interface StartPageStore {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

interface CachedStartPage {
  fetchedAt: number;
  startPage: StartPage;
}

export interface StartPageCacheDeps {
  kv: StartPageStore | undefined;
  now: () => number;
  defer: (work: Promise<unknown>) => void;
}

// Without the token Umbraco cannot delete the copies, and a published change would wait for the refresh.
const workerDeps = (): StartPageCacheDeps => ({
  kv: env.GLOBAL_DATA_PURGE_TOKEN
    ? (env.GLOBAL_DATA_KV as StartPageStore | undefined)
    : undefined,
  now: Date.now,
  defer: waitUntil,
});

export async function getCachedStartPage(
  locale: string,
  fetchFromUmbraco: () => Promise<StartPage | null>,
  deps: StartPageCacheDeps = workerDeps(),
): Promise<StartPage | null> {
  if (!deps.kv || !isCachedLocale(locale)) return fetchFromUmbraco();

  const cached = await readCachedStartPage(deps.kv, locale);
  if (cached && deps.now() - cached.fetchedAt < REFRESH_AFTER_MS) {
    return cached.startPage;
  }

  const fresh = await fetchFromUmbraco().catch((error) => {
    if (!cached) throw error;
    console.warn(
      `[start-page-cache] Umbraco failed, serving the cached ${locale} start page`,
      error,
    );
    return null;
  });
  if (!fresh) return cached?.startPage ?? null;

  deps.defer(
    writeCachedStartPage(deps.kv, locale, {
      fetchedAt: deps.now(),
      startPage: fresh,
    }),
  );
  return fresh;
}

export async function purgeCachedStartPages(
  kv: StartPageStore | undefined = workerDeps().kv,
): Promise<void> {
  if (!kv) return;
  await Promise.all(
    CACHED_LOCALES.map((locale) => kv.delete(cacheKey(locale))),
  );
}

function isCachedLocale(
  locale: string,
): locale is (typeof CACHED_LOCALES)[number] {
  return (CACHED_LOCALES as readonly string[]).includes(locale);
}

function cacheKey(locale: string): string {
  return `start-page:${locale}`;
}

async function readCachedStartPage(
  kv: StartPageStore,
  locale: string,
): Promise<CachedStartPage | null> {
  try {
    return (await kv.get(cacheKey(locale), "json")) as CachedStartPage | null;
  } catch (error) {
    console.error(
      `[start-page-cache] Could not read the ${locale} start page from KV`,
      error,
    );
    return null;
  }
}

// KV allows one write per key per second, so renders that miss at the same time can be refused. The next miss
// writes it again.
async function writeCachedStartPage(
  kv: StartPageStore,
  locale: string,
  value: CachedStartPage,
): Promise<void> {
  try {
    await kv.put(cacheKey(locale), JSON.stringify(value));
  } catch (error) {
    console.warn(
      `[start-page-cache] Could not write the ${locale} start page to KV`,
      error,
    );
  }
}
