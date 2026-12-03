interface Env {
	ASTRO_INFOPORTAL: any
}

// With these, origin may answer 304, 206 or 412 instead of the full page the cache is filled with.
const conditionalHeaderNames = ["if-none-match", "if-modified-since", "if-match", "if-unmodified-since", "if-range", "range"];

function withoutConditionalHeaders(request: Request): Request {
	const headers = new Headers(request.headers);
	for (const name of conditionalHeaderNames) {
		headers.delete(name);
	}
	return new Request(request, { headers });
}

// Workers static assets answers with "max-age=0, must-revalidate". The Cache API stores such a response,
// but it is stale at once, so cache.match() never returns it.
function isReusableFromCache(response: Response): boolean {
	const cacheControl = (response.headers.get("cache-control") ?? "").toLowerCase();
	if (/(?:^|[\s,])(?:no-store|no-cache|private)(?:$|[\s,=])/.test(cacheControl)) {
		return false;
	}
	const maxAge = /(?:^|[\s,])s-maxage=(\d+)/.exec(cacheControl) ?? /(?:^|[\s,])max-age=(\d+)/.exec(cacheControl);
	return maxAge === null || Number(maxAge[1]) > 0;
}

function etagMatches(ifNoneMatch: string, etag: string): boolean {
	if (ifNoneMatch.trim() === "*") {
		return true;
	}
	const opaque = (tag: string) => tag.trim().replace(/^W\//, "");
	return ifNoneMatch.split(",").some((tag) => opaque(tag) === opaque(etag));
}

// Origin was asked without the client's If-None-Match, so answer it here, or the client downloads the
// whole file again every time it revalidates.
function notModifiedIfUnchanged(request: Request, response: Response): Response {
	const ifNoneMatch = request.headers.get("if-none-match");
	const etag = response.headers.get("etag");
	if (!ifNoneMatch || !etag || !etagMatches(ifNoneMatch, etag)) {
		return response;
	}
	response.body?.cancel();
	const headers = new Headers(response.headers);
	for (const name of ["content-length", "content-encoding", "content-type"]) {
		headers.delete(name);
	}
	return new Response(null, { status: 304, headers });
}

export default {
	async fetch(request, env, ctx): Promise<Response> {
		try {
			if (request.method !== "GET") {
				return await env.ASTRO_INFOPORTAL.fetch(request);
			}
		} catch (error) {
			throw new Error(`Failed to fetch NON-GET-request from origin: ${error}`);
		}

		const url = new URL(request.url);

		const excludedPathNames= ["/api/", "/ui/", "/health"];

		try {
			for (const excludedPathName of excludedPathNames) {
				if (url.pathname.startsWith(excludedPathName)) {
					return await env.ASTRO_INFOPORTAL.fetch(request);
				}
			}
		} catch (error) {
			throw new Error(`Failed to fetch API request from origin: ${error}`);
		}

		const cacheKey = new Request(url.toString(), {
			headers: request.headers,
			method: "GET",
		});

		const cache = caches.default;
		let response;

		try {
			response = await cache.match(cacheKey);
		} catch (error) {
			throw new Error(`Failed to check cache match: ${error}`);
		}

		if (!response) {
			try {
				response = await env.ASTRO_INFOPORTAL.fetch(withoutConditionalHeaders(request));
			} catch (error) {
				throw new Error(`Failed to fetch GET-request from origin: ${error}`);
			}

			// Only a 200 is cached: anything else, such as an error page with cacheable headers, would be served to every client.
			if (response.status !== 200) {
				return response;
			}
			if (!isReusableFromCache(response)) {
				return notModifiedIfUnchanged(request, response);
			}
			ctx.waitUntil(
				cache.put(cacheKey, response.clone()).catch((error) => {
					console.error(`Failed to put response in cache: ${error}`);
				}),
			);
		}

		return response;
	}
} satisfies ExportedHandler<Env>;
