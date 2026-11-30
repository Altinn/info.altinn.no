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

			// Anything else, such as an error page with cacheable headers, would be served to every client.
			if (response.status === 200) {
				ctx.waitUntil(
					cache.put(cacheKey, response.clone()).catch((error) => {
						console.error(`Failed to put response in cache: ${error}`);
					}),
				);
			}
		}

		return response;
	}
} satisfies ExportedHandler<Env>;
