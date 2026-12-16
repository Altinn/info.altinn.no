import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env as testEnv } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { resetFallbackSwitch } from "../src/fallback-switch";

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const bindings = testEnv as unknown as { FALLBACK_KV: KVNamespace };

let pathCounter = 0;
const uniqueUrl = (path = "/side") => `https://info.altinn.no${path}-switch-${++pathCounter}`;

function createEnv() {
	const astro = vi.fn(async () => new Response("from astro", { headers: { "Cache-Control": "public, max-age=60" } }));
	const snapshot = vi.fn(
		async () => new Response("from snapshot", { headers: { "Cache-Control": "public, max-age=60, s-maxage=86400" } }),
	);
	const env = { ...bindings, ASTRO_INFOPORTAL: { fetch: astro }, SNAPSHOT_INFOPORTAL: { fetch: snapshot } as unknown as Fetcher };
	return { astro, snapshot, env };
}

async function call(url: string, env: ReturnType<typeof createEnv>["env"], init: RequestInit<IncomingRequestCfProperties> = {}) {
	const ctx = createExecutionContext();
	const response = await worker.fetch(new IncomingRequest(url, init), env, ctx);
	await waitOnExecutionContext(ctx);
	return response;
}

beforeEach(async () => {
	resetFallbackSwitch();
	await bindings.FALLBACK_KV.delete("fallback:mode");
	await bindings.FALLBACK_KV.delete("snapshot:current");
});

const useSnapshot = (id: string) => bindings.FALLBACK_KV.put("snapshot:current", JSON.stringify({ id, createdAt: "" }));

describe("fallback switch", () => {
	it("uses astro and the cache when fallback:mode is not on", async () => {
		const { astro, snapshot, env } = createEnv();
		expect(await (await call(uniqueUrl(), env)).text()).toBe("from astro");
		expect(astro).toHaveBeenCalledTimes(1);
		expect(snapshot).not.toHaveBeenCalled();
	});

	it("sends everything to snapshot-infoportal when fallback:mode is on, also POST", async () => {
		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		const { astro, snapshot, env } = createEnv();

		expect(await (await call(uniqueUrl(), env)).text()).toBe("from snapshot");
		expect(await (await call(uniqueUrl(), env, { method: "POST", body: "x" })).text()).toBe("from snapshot");
		expect(snapshot).toHaveBeenCalledTimes(2);
		expect(astro).not.toHaveBeenCalled();
	});

	it("keeps serving cached pages in fallback mode, and only uses the snapshot on a cache miss", async () => {
		const { astro, snapshot, env } = createEnv();
		const cached = uniqueUrl();
		await call(cached, env); // fills the cache from astro

		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		resetFallbackSwitch();

		expect(await (await call(cached, env)).text()).toBe("from astro");
		expect(await (await call(uniqueUrl(), env)).text()).toBe("from snapshot");
		expect(astro).toHaveBeenCalledTimes(1);
		expect(snapshot).toHaveBeenCalledTimes(1);
	});

	it("does not cache a 404, so fallback mode serves the snapshot for it", async () => {
		const astro = vi.fn(async () => new Response("not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } }));
		const { snapshot, env } = createEnv();
		const url = uniqueUrl();
		await call(url, { ...env, ASTRO_INFOPORTAL: { fetch: astro } }); // a 404 is not cached

		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		resetFallbackSwitch();

		expect(await (await call(url, env)).text()).toBe("from snapshot");
		expect(snapshot).toHaveBeenCalledTimes(1);
	});

	it("passes conditional headers to the snapshot", async () => {
		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		const { snapshot, env } = createEnv();

		const response = await call(uniqueUrl(), env, { headers: { "If-None-Match": '"old"' } });
		expect(response.status).toBe(200);
		expect(snapshot.mock.calls[0][0].headers.get("If-None-Match")).toBe('"old"');
	});

	it("caches snapshot responses apart from Astro's, so the live site is back without a purge when fallback mode is off", async () => {
		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		await useSnapshot("snapshot-1");
		const { astro, snapshot, env } = createEnv();
		const url = uniqueUrl();

		expect(await (await call(url, env)).text()).toBe("from snapshot");
		expect(await (await call(url, env)).text()).toBe("from snapshot");
		expect(snapshot).toHaveBeenCalledTimes(1);

		await bindings.FALLBACK_KV.put("fallback:mode", "off");
		resetFallbackSwitch();

		expect(await (await call(url, env)).text()).toBe("from astro");
		expect(astro).toHaveBeenCalledTimes(1);
	});

	it("does not serve copies from an older snapshot", async () => {
		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		await useSnapshot("snapshot-1");
		const { snapshot, env } = createEnv();
		const url = uniqueUrl();
		await call(url, env);

		await useSnapshot("snapshot-2");
		resetFallbackSwitch();

		await call(url, env);
		expect(snapshot).toHaveBeenCalledTimes(2);
	});

	it("does not cache snapshot server errors", async () => {
		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		const snapshot = vi.fn(async () => new Response("unavailable", { status: 503, headers: { "Cache-Control": "no-store" } }));
		const { env } = createEnv();
		const url = uniqueUrl();

		await call(url, { ...env, SNAPSHOT_INFOPORTAL: { fetch: snapshot } as unknown as Fetcher });
		await call(url, { ...env, SNAPSHOT_INFOPORTAL: { fetch: snapshot } as unknown as Fetcher });
		expect(snapshot).toHaveBeenCalledTimes(2);
	});

	it("answers 503 with retry-after, not cached, when the snapshot binding fails", async () => {
		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
		const snapshot = vi.fn(async () => {
			throw new Error("R2 unavailable");
		});
		const { astro, env } = createEnv();
		const url = uniqueUrl();

		try {
			const response = await call(url, { ...env, SNAPSHOT_INFOPORTAL: { fetch: snapshot } as unknown as Fetcher });
			expect(response.status).toBe(503);
			expect(response.headers.get("retry-after")).toBe("300");
			expect(response.headers.get("cache-control")).toBe("no-store");
			expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("from the snapshot: Error: R2 unavailable"));

			await call(url, { ...env, SNAPSHOT_INFOPORTAL: { fetch: snapshot } as unknown as Fetcher });
			expect(snapshot).toHaveBeenCalledTimes(2);
			expect(astro).not.toHaveBeenCalled();
		} finally {
			consoleError.mockRestore();
		}
	});

	it("still sends /health and /api/ to astro in fallback mode", async () => {
		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		const { astro, snapshot, env } = createEnv();

		await call("https://info.altinn.no/health", env);
		await call("https://info.altinn.no/api/contactform/send", env, { method: "POST", body: "x" });
		expect(astro).toHaveBeenCalledTimes(2);
		expect(snapshot).not.toHaveBeenCalled();
	});

	it("sends GET to /api/ to astro in fallback mode", async () => {
		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		const { astro, snapshot, env } = createEnv();

		expect(await (await call(uniqueUrl("/api/subsidies/nb"), env)).text()).toBe("from astro");
		expect(await (await call(uniqueUrl("/api/search"), env)).text()).toBe("from astro");
		expect(snapshot).not.toHaveBeenCalled();
		expect(astro).toHaveBeenCalledTimes(2);
	});

	it("is never active in environments without the bindings", async () => {
		await bindings.FALLBACK_KV.put("fallback:mode", "on");
		const astro = vi.fn(async () => new Response("from astro"));

		const response = await call(uniqueUrl(), { ASTRO_INFOPORTAL: { fetch: astro } } as never);
		expect(await response.text()).toBe("from astro");
	});
});
