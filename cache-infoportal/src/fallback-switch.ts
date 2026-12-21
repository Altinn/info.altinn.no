/**
 * Whether fallback mode is on (see snapshot-infoportal/FALLBACK.md), and which cache holds snapshot responses while it
 * is. Reads KV at most every 15 seconds per isolate. Environments without SNAPSHOT_INFOPORTAL and FALLBACK_KV are
 * never in fallback mode.
 */
export type FallbackSwitchEnv = {
	SNAPSHOT_INFOPORTAL?: Fetcher;
	FALLBACK_KV?: KVNamespace;
};

const FALLBACK_MODE_KEY = "fallback:mode";
const CURRENT_SNAPSHOT_KEY = "snapshot:current";
const MEMO_TTL_MS = 15_000;

let memo: { cacheName: string | null; expires: number } | undefined;

/** For tests: forget the value cached in this isolate. */
export function resetFallbackSwitch(): void {
	memo = undefined;
}

/**
 * The cache that holds snapshot responses while fallback mode is on, or null when it is off. One cache per
 * snapshot, apart from the default cache, so turning fallback off brings back the live site without a purge.
 */
export async function snapshotCacheName(env: FallbackSwitchEnv, now = Date.now()): Promise<string | null> {
	if (!env.SNAPSHOT_INFOPORTAL || !env.FALLBACK_KV) return null;

	if (memo && memo.expires > now) return memo.cacheName;
	let cacheName: string | null = null;
	try {
		cacheName = await readCacheName(env.FALLBACK_KV);
	} catch (error) {
		// KV unavailable: keep normal behaviour rather than failing every request.
		console.error(`Could not read ${FALLBACK_MODE_KEY}: ${error}`);
	}
	memo = { cacheName, expires: now + MEMO_TTL_MS };
	return cacheName;
}

async function readCacheName(kv: KVNamespace): Promise<string | null> {
	if ((await kv.get(FALLBACK_MODE_KEY, { cacheTtl: 30 })) !== "on") return null;
	const pointer = await kv.get<{ id: string }>(CURRENT_SNAPSHOT_KEY, { type: "json", cacheTtl: 30 });
	return `snapshot-${pointer?.id ?? "none"}`;
}
