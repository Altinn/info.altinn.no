/**
 * Fallback mode: answers requests from the current snapshot in R2, without calling Astro or Umbraco.
 * Only reached through the SNAPSHOT_INFOPORTAL binding in cache-infoportal, which checks fallback:mode.
 * See FALLBACK.md.
 */
import { CURRENT_POINTER_KEY, notFoundKey, objectKey, redirectsKey, storagePath, type SnapshotPointer } from './keys';
import { hasFileExtension } from './paths';

export type FallbackLocale = 'nb' | 'nn' | 'en';

export type FallbackEnv = {
	SNAPSHOTS: R2Bucket;
	FALLBACK_KV: KVNamespace;
};

/** Set on every fallback response, with the snapshot id, so it is easy to see where a page came from. */
export const SNAPSHOT_HEADER = 'x-infoportal-snapshot';

/** snapshot:current and redirects.json are kept in memory for a short while, so most requests only read the page. */
const KV_CACHE_TTL_SECONDS = 30;
const MEMO_TTL_MS = 15_000;

let pointerMemo: { value: SnapshotPointer | null; expires: number } | undefined;
let redirectsMemo: { id: string; redirects: Record<string, string> } | undefined;

/** For tests: forget values cached in this isolate. */
export function resetFallbackMemo(): void {
	pointerMemo = undefined;
	redirectsMemo = undefined;
}

async function readPointer(kv: KVNamespace, now = Date.now()): Promise<SnapshotPointer | null> {
	if (pointerMemo && pointerMemo.expires > now) return pointerMemo.value;
	const pointer = await kv.get<SnapshotPointer>(CURRENT_POINTER_KEY, { type: 'json', cacheTtl: KV_CACHE_TTL_SECONDS });
	pointerMemo = { value: pointer, expires: now + MEMO_TTL_MS };
	return pointer;
}

async function readRedirects(bucket: R2Bucket, id: string): Promise<Record<string, string>> {
	if (redirectsMemo?.id === id) return redirectsMemo.redirects;
	const object = await bucket.get(redirectsKey(id));
	const redirects = object ? ((await object.json()) as Record<string, string>) : {};
	redirectsMemo = { id, redirects };
	return redirects;
}

export function localeOf(pathname: string): FallbackLocale {
	if (pathname === '/nn' || pathname.startsWith('/nn/')) return 'nn';
	if (pathname === '/en' || pathname.startsWith('/en/')) return 'en';
	return 'nb';
}

/**
 * Finds the redirect for a path, trying the forms the snapshot may have stored it in
 * ('/a/b/', '/a/b', and with repeated slashes collapsed).
 */
export function findRedirect(redirects: Record<string, string>, pathname: string): string | undefined {
	const collapsed = pathname.replace(/\/{2,}/g, '/');
	const candidates = [pathname, collapsed];
	for (const path of [pathname, collapsed]) {
		if (!hasFileExtension(path)) candidates.push(path.endsWith('/') ? path.slice(0, -1) : `${path}/`);
	}
	for (const candidate of candidates) {
		if (candidate && Object.hasOwn(redirects, candidate)) return redirects[candidate];
	}
	return undefined;
}

/**
 * Builds the Location for a redirect. Like Astro, the query string of the incoming request is kept (the
 * target's own query only when the request has none), and same-site targets get a trailing slash (redirects
 * from the old CMS point to '/hjelp', which Astro would redirect once more to '/hjelp/').
 */
export function redirectLocation(target: string, requestUrl: URL): string {
	const location = new URL(target, requestUrl);
	if (location.origin !== requestUrl.origin) return location.toString();
	if (!location.pathname.endsWith('/') && !hasFileExtension(location.pathname)) location.pathname += '/';
	if (requestUrl.search) location.search = requestUrl.search;
	return `${location.pathname}${location.search}${location.hash}`;
}

/**
 * cache-infoportal keeps fallback responses at the edge (s-maxage) in a cache of their own per snapshot, which it stops
 * reading when fallback mode is turned off. The browser keeps them only briefly (max-age), so visitors get the live
 * site soon after.
 */
const FALLBACK_CACHE_CONTROL = 'public, max-age=60, s-maxage=86400';
/** Static files (JS, CSS, images) may stay a bit longer in the browser than pages. */
const STATIC_CACHE_CONTROL = 'public, max-age=300, s-maxage=86400';

function fallbackHeaders(snapshotId: string, extra: Record<string, string> = {}): Headers {
	return new Headers({ 'cache-control': FALLBACK_CACHE_CONTROL, [SNAPSHOT_HEADER]: snapshotId, ...extra });
}

function unavailable(snapshotId: string, message: string): Response {
	return new Response(message, {
		status: 503,
		// Never cached: the error is temporary.
		headers: fallbackHeaders(snapshotId, { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '300', 'cache-control': 'no-store' }),
	});
}

async function serveObject(bucket: R2Bucket, key: string, request: Request, snapshotId: string, status = 200): Promise<Response | null> {
	const object = request.method === 'HEAD' ? await bucket.head(key) : await bucket.get(key);
	if (!object) return null;

	const headers = fallbackHeaders(snapshotId);
	object.writeHttpMetadata(headers);
	headers.set('etag', object.httpEtag);
	if (!(headers.get('content-type') ?? '').includes('text/html')) headers.set('cache-control', STATIC_CACHE_CONTROL);

	const body = 'body' in object ? (object as R2ObjectBody).body : null;
	return new Response(request.method === 'HEAD' ? null : body, { status, headers });
}

/**
 * Other sizes of a /media/... file than the exact one the URL asks for (see storagePath): the original file, then
 * any stored size (for example when the URL has no or other image parameters). Returns null when nothing is found.
 */
async function serveOtherMediaSize(bucket: R2Bucket, url: URL, request: Request, id: string): Promise<Response | null> {
	if (storagePath(url) !== url.pathname) {
		const original = await serveObject(bucket, objectKey(id, url.pathname), request, id);
		if (original) return original;
	}

	const variants = await bucket.list({ prefix: `${objectKey(id, url.pathname)}?`, limit: 1 });
	return variants.objects[0] ? serveObject(bucket, variants.objects[0].key, request, id) : null;
}

const UNAVAILABLE_MESSAGE = 'Tjenesten er midlertidig utilgjengelig. / The service is temporarily unavailable.';

export async function serveFallback(request: Request, env: FallbackEnv): Promise<Response> {
	try {
		return await serveFromSnapshot(request, env);
	} catch (error) {
		// R2 or KV failing: a 503 tells clients and crawlers to come back, where a 500 would not.
		console.error(`Fallback failed for ${request.method} ${new URL(request.url).pathname}: ${error}`);
		return unavailable(pointerMemo?.value?.id ?? 'none', UNAVAILABLE_MESSAGE);
	}
}

async function serveFromSnapshot(request: Request, env: FallbackEnv): Promise<Response> {
	const pointer = await readPointer(env.FALLBACK_KV);
	if (!pointer) return unavailable('none', UNAVAILABLE_MESSAGE);
	const { id } = pointer;

	if (request.method !== 'GET' && request.method !== 'HEAD') {
		// Contact forms and other submissions need the live site.
		return unavailable(id, 'Skjemaet kan ikke sendes inn akkurat nå. Prøv igjen senere. / The form cannot be submitted right now. Please try again later.');
	}

	const url = new URL(request.url);
	const { pathname } = url;

	// What was stored goes before a redirect: a media redirect is keyed by pathname, and must not hide the sizes of
	// that file that were stored.
	const stored = await serveObject(env.SNAPSHOTS, objectKey(id, storagePath(url)), request, id);
	if (stored) return stored;

	const location = redirectFor(await readRedirects(env.SNAPSHOTS, id), url);
	if (location) return new Response(null, { status: 302, headers: fallbackHeaders(id, { location }) });

	const found = pathname.startsWith('/media/')
		? await serveOtherMediaSize(env.SNAPSHOTS, url, request, id)
		: await redirectToPageWithSlash(env.SNAPSHOTS, url, id);
	return found ?? serveNotFound(env.SNAPSHOTS, pathname, request, id);
}

/**
 * The Location to redirect to, or null. findRedirect also matches the path with its trailing slash added or removed,
 * so a stored '/hjelp' -> '/hjelp/' would otherwise send '/hjelp/' to itself forever. The origin counts too, so
 * '/x/' -> 'https://www.altinn.no/x/' still redirects.
 */
function redirectFor(redirects: Record<string, string>, url: URL): string | null {
	const target = findRedirect(redirects, url.pathname);
	if (!target) return null;
	const location = redirectLocation(target, url);
	const resolved = new URL(location, url);
	return resolved.origin === url.origin && resolved.pathname === url.pathname ? null : location;
}

/** '/hjelp' -> '/hjelp/', as on the live site, when the snapshot has the page with the slash. */
async function redirectToPageWithSlash(bucket: R2Bucket, url: URL, id: string): Promise<Response | null> {
	const { pathname } = url;
	if (pathname.endsWith('/') || hasFileExtension(pathname)) return null;
	const withSlash = `${pathname}/`;
	if (!(await bucket.head(objectKey(id, withSlash)))) return null;
	return new Response(null, { status: 302, headers: fallbackHeaders(id, { location: `${withSlash}${url.search}` }) });
}

/** The 404 page in the language of the path, or the nb one when the snapshot has none in that language. */
async function serveNotFound(bucket: R2Bucket, pathname: string, request: Request, id: string): Promise<Response> {
	const locale = localeOf(pathname);
	const notFound =
		(await serveObject(bucket, notFoundKey(id, locale), request, id, 404)) ??
		(locale !== 'nb' ? await serveObject(bucket, notFoundKey(id, 'nb'), request, id, 404) : null);
	return notFound ?? new Response('Fant ikke siden / Page not found', { status: 404, headers: fallbackHeaders(id) });
}
