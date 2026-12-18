import { env, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { CURRENT_POINTER_KEY, manifestKey, objectKey, redirectsKey, unlistedKey, type SnapshotManifest } from '../src/keys';
import { SnapshotWorkflow, type SnapshotParams } from '../src/workflow';

const SITE = 'https://info.altinn.no';

const html = (body: string, status = 200) =>
	new Response(`<html><body>${body}</body></html>`, { status, headers: { 'content-type': 'text/html' } });
const file = (contentType: string, body = 'x') =>
	new Response(body, { headers: { 'content-type': contentType, 'content-length': String(body.length) } });

const SITE_ROUTES: Record<string, () => Response> = {
	'/sitemap.xml': () =>
		new Response(['/', '/a/', '/b/', '/c/'].map((path) => `<url><loc>${SITE}${path}</loc></url>`).join(''), {
			headers: { 'content-type': 'application/xml' },
		}),
	'/': () =>
		html(
			'<link href="/_astro/site.css" rel="stylesheet"><img src="/media/x.png?width=10">' +
				'<a href="/a/">a</a><a href="/linked1/">1</a><a href="/linked2/">2</a><a href="/linked3/">3</a>',
		),
	'/a/': () => html('<a href="/old/">old</a>'),
	'/b/': () => html('<a href="/linked1/">1</a>'),
	'/c/': () => new Response('error', { status: 500 }),
	'/robots.txt': () => file('text/plain'),
	'/old/': () => new Response(null, { status: 301, headers: { location: `${SITE}/new` } }),
	'/new/': () => html('new'),
	'/linked1/': () => html('<a href="/level2/">2</a>'),
	'/linked3/': () => html('3'),
	'/level2/': () => html('<a href="/level3/">3</a>'),
	'/_astro/site.css': () => file('text/css', 'body{background:url(/fonts/f.woff2)}'),
	'/fonts/f.woff2': () => file('font/woff2'),
	'/media/x.png': () => file('image/png'),
	// A module graph eight levels deep.
	'/deep/': () => html('<link rel="modulepreload" href="/_astro/d1.js">'),
	...Object.fromEntries(
		[1, 2, 3, 4, 5, 6, 7].map((level) => [`/_astro/d${level}.js`, () => file('text/javascript', `import"./d${level + 1}.js";`)]),
	),
	'/_astro/d8.js': () => file('text/javascript', 'export {};'),
	'/moved/': () => html('<a href="/media/old.pdf?v=1">pdf</a>'),
	'/media/old.pdf': () => new Response(null, { status: 301, headers: { location: `${SITE}/media/new.pdf` } }),
	'/media/new.pdf': () => file('application/pdf'),
};

/** Astro answers unknown paths with the 404 page. */
const astro = {
	fetch: async (input: RequestInfo | URL) => {
		const path = new URL(input instanceof Request ? input.url : input.toString()).pathname;
		return SITE_ROUTES[path]?.() ?? html('<link href="/_astro/site.css" rel="stylesheet">Fant ikke siden', 404);
	},
} as unknown as Fetcher;

/** Runs each step once, and passes its result through structuredClone, as Workflows persists it. */
function fakeStep(names: string[]) {
	return {
		do: async (name: string, configOrCallback: unknown, callback?: () => Promise<unknown>) => {
			names.push(name);
			const run = (callback ?? configOrCallback) as () => Promise<unknown>;
			return structuredClone(await run());
		},
	} as unknown as WorkflowStep;
}

async function runWorkflow(payload: SnapshotParams, overrides: Partial<Env> = {}) {
	const workflowEnv = {
		...env,
		SITE_ORIGIN: SITE,
		BATCH_SIZE: '2',
		LINKED_PAGES_LIMIT: '5',
		MIN_SUCCESS_RATIO: '0.8',
		ASTRO_INFOPORTAL: astro,
		...overrides,
	} as Env;
	// The runtime only constructs a WorkflowEntrypoint itself, so run() is called on its prototype with env set.
	const workflow: SnapshotWorkflow = Object.assign(Object.create(SnapshotWorkflow.prototype), { env: workflowEnv });
	const steps: string[] = [];
	const event = { payload, timestamp: new Date(), instanceId: 'test' } as WorkflowEvent<SnapshotParams>;
	const result = await workflow.run(event, fakeStep(steps));
	return { result, steps };
}

async function readJson<T>(key: string): Promise<T> {
	return (await (await env.SNAPSHOTS.get(key))!.json()) as T;
}

describe('SnapshotWorkflow', () => {
	beforeEach(async () => {
		const listing = await env.SNAPSHOTS.list();
		if (listing.objects.length) await env.SNAPSHOTS.delete(listing.objects.map((object) => object.key));
		await env.FALLBACK_KV.delete(CURRENT_POINTER_KEY);
	});

	it('captures listed pages, linked pages within the limit, 404 pages and assets, and promotes the snapshot', async () => {
		const { result, steps } = await runWorkflow({ trigger: 'manual' });

		expect(steps).toEqual([
			'create snapshot id',
			'read sitemap',
			...Array.from({ length: 9 }, (_, index) => `pages ${index + 1}`),
			'linked round 1 batch 1',
			'linked round 1 batch 2',
			'linked round 2 batch 1',
			'404 pages',
			'assets round 1 batch 1',
			'assets round 2 batch 1',
			'write manifest',
			'validate',
			'promote',
			'cleanup old snapshots',
		]);

		const manifest = await readJson<SnapshotManifest>(manifestKey(result.id));
		expect(manifest).toMatchObject({
			test: false,
			trigger: 'manual',
			sitemapUrls: 4,
			extraPaths: 14,
			pages: 5,
			notFoundPages: 3,
			assets: 3,
			redirects: 1,
			failed: [{ path: '/c/', status: 500 }],
			linked: { rounds: 2, candidates: 6, skipped: 2, stored: 3, redirects: 1, failed: [{ path: '/linked2/', status: 404 }] },
			unlisted: {
				count: 2,
				sample: [
					{ path: '/level3/', linkedFrom: '/level2/' },
					{ path: '/new/', linkedFrom: '/old/' },
				],
			},
		});
		expect(manifest.unavailable).toHaveLength(12);
		expect(manifest.unavailable).not.toContain('/robots.txt');
		expect(await readJson(unlistedKey(result.id))).toEqual(manifest.unlisted?.sample);

		expect(result).toMatchObject({ test: false, pages: 5, assets: 3, failed: 1, linked: 3, unlisted: 2, promoted: true, deleted: [] });
		expect(await env.FALLBACK_KV.get(CURRENT_POINTER_KEY, 'json')).toMatchObject({ id: result.id });
	});

	it('does not promote a test run', async () => {
		const { result, steps } = await runWorkflow({ trigger: 'manual', paths: ['/', '/a/'] });

		expect(steps).not.toContain('promote');
		expect(result).toMatchObject({ test: true, pages: 2, promoted: false });
		expect(result.id.startsWith('test-')).toBe(true);
		expect(await env.FALLBACK_KV.get(CURRENT_POINTER_KEY)).toBeNull();
	});

	it('follows a module graph to its end, however deep it is', async () => {
		const { result } = await runWorkflow({ trigger: 'manual', paths: ['/deep/'] });

		for (const level of [1, 2, 3, 4, 5, 6, 7, 8]) {
			expect(await env.SNAPSHOTS.head(objectKey(result.id, `/_astro/d${level}.js`))).not.toBeNull();
		}
		expect(await readJson<SnapshotManifest>(manifestKey(result.id))).toMatchObject({ failed: [] });
	});

	it('stores redirects of assets and captures their targets', async () => {
		const { result } = await runWorkflow({ trigger: 'manual', paths: ['/moved/'] });

		expect(await readJson(redirectsKey(result.id))).toEqual({ '/media/old.pdf': '/media/new.pdf' });
		expect(await env.SNAPSHOTS.head(objectKey(result.id, '/media/new.pdf'))).not.toBeNull();
		expect(await readJson<SnapshotManifest>(manifestKey(result.id))).toMatchObject({ redirects: 1, failed: [] });
	});

	it('stops without promoting when too few pages were stored', async () => {
		await expect(runWorkflow({ trigger: 'manual' }, { MIN_SUCCESS_RATIO: '0.98' })).rejects.toThrow(
			'not promoted: only 5 of 6 listed pages were stored or redirected',
		);
		expect(await env.FALLBACK_KV.get(CURRENT_POINTER_KEY)).toBeNull();
	});
});
