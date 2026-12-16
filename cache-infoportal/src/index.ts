import { isFallbackOn, type FallbackSwitchEnv } from "./fallback-switch";

interface WorkerEnv extends FallbackSwitchEnv {
	ASTRO_INFOPORTAL: any
}

// API, UI and health checks always go to Astro, also in fallback mode, so /health reports the real state.
const astroOnlyPathNames = ["/api/", "/ui/", "/health"];

export default {
	async fetch(request, env, ctx): Promise<Response> {
		const cacheable = shouldCache(request);

		if (cacheable) {
			// Cached pages are served also in fallback mode: they are at least as fresh as the snapshot.
			const cached = await getFromCache(request);
			if (cached) {
				return cached;
			}
		}

		// Snapshot responses are never cached here, so turning fallback mode off takes effect without a purge. R2
		// answers repeat requests cheaply enough.
		if (await useSnapshot(request, env)) {
			return getFromSnapshot(request, env);
		}

		// Conditional and range headers go to origin as sent: a 304 or 206 from origin is the cheapest answer
		// for a client that has the file, above all for one the cache can't keep (max-age=0).
		const response = await getFromAstro(request, env);

		// A 304 or 206 can't fill the cache, and an error page with cacheable headers would be served to every client.
		if (cacheable && response.status === 200) {
			ctx.waitUntil(
				caches.default.put(cacheKey(request), response.clone()).catch((error) => {
					console.error(`Failed to put response in cache: ${error}`);
				}),
			);
		}

		return response;
	},
} satisfies ExportedHandler<WorkerEnv>;

function isAstroOnly(request: Request): boolean {
	const { pathname } = new URL(request.url);
	return astroOnlyPathNames.some((pathName) => pathname.startsWith(pathName));
}

function shouldCache(request: Request): boolean {
	return request.method === "GET" && !isAstroOnly(request);
}

async function useSnapshot(request: Request, env: WorkerEnv): Promise<boolean> {
	return !isAstroOnly(request) && (await isFallbackOn(env));
}

function cacheKey(request: Request): Request {
	return new Request(request.url, { headers: request.headers, method: "GET" });
}

async function getFromCache(request: Request): Promise<Response | undefined> {
	try {
		return await caches.default.match(cacheKey(request));
	} catch (error) {
		throw new Error(`Failed to check cache match: ${error}`);
	}
}

// In fallback mode origin is already down, so there is nothing to fall back to. A 503 that is never cached tells
// clients and crawlers to come back, where a 500 would not.
async function getFromSnapshot(request: Request, env: WorkerEnv): Promise<Response> {
	try {
		return await env.SNAPSHOT_INFOPORTAL!.fetch(request);
	} catch (error) {
		console.error(`Failed to fetch ${request.method} ${new URL(request.url).pathname} from the snapshot: ${error}`);
		return new Response("Tjenesten er midlertidig utilgjengelig. / The service is temporarily unavailable.", {
			status: 503,
			headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "300", "cache-control": "no-store" },
		});
	}
}

async function getFromAstro(request: Request, env: WorkerEnv): Promise<Response> {
	try {
		return await env.ASTRO_INFOPORTAL.fetch(request);
	} catch (error) {
		throw new Error(`Failed to fetch ${request.method} ${new URL(request.url).pathname} from origin: ${error}`);
	}
}
