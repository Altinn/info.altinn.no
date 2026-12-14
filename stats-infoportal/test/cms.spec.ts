import { applyD1Migrations, env } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type CmsPage, fetchPages, savePages, syncPages } from '../src/cms';
import worker from '../src/index';

const CMS = 'https://cms.example/';
const START = 'start-id';

type Item = { id: string; contentType: string; cultures: Record<string, { path: string } | null> };
const item = (id: string, contentType: string, paths: Record<string, string>): Item => ({
	id,
	contentType,
	cultures: Object.fromEntries(Object.entries(paths).map(([language, path]) => [language, { path }])),
});

let requests: { url: URL; headers: Headers }[];
let descendants: Item[];
let startPages: Item[];

beforeAll(async () => {
	await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

beforeEach(async () => {
	await env.DB.batch(['pages', 'page_addresses', 'cms_syncs'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
	requests = [];
	startPages = [item(START, 'startPage', { nb: '/', nn: '/nn/', en: '/en/' })];
	descendants = [
		item('help', 'helpPage', { nb: '/hjelp/logge-inn/', nn: '/nn/hjelp/logge-inn/', en: '/en/help/log-in/' }),
		item('folder', 'sysContentAssetFolder', {}),
		item('only-nb', 'schemaPage', { nb: '/skjemaoversikt/a/' }),
	];
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		requests.push({ url, headers: new Headers(init?.headers) });
		if (url.searchParams.get('filter') === 'contentType:startPage') return Response.json({ total: startPages.length, items: startPages });
		if (url.searchParams.get('fetch') !== `descendants:${START}`) return new Response('unexpected', { status: 500 });
		// Like the Delivery API, only what is published in the language asked for.
		const published = inLanguage(new Headers(init?.headers).get('Accept-Language'));
		const skip = Number(url.searchParams.get('skip'));
		const take = Number(url.searchParams.get('take'));
		return Response.json({ total: published.length, items: published.slice(skip, skip + take) });
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

const config = { url: CMS, pauseMs: 0 };
const inLanguage = (language: string | null) => descendants.filter((d) => language && d.cultures[language]);
const languageOf = (request: { headers: Headers }) => request.headers.get('Accept-Language');

describe('fetchPages', () => {
	it('reads the pages under the site start page, with their address in each language', async () => {
		const pages = await fetchPages(config);
		expect(pages).toEqual([
			{ id: START, contentType: 'startPage', paths: { nb: '/', nn: '/nn/', en: '/en/' } },
			{ id: 'help', contentType: 'helpPage', paths: { nb: '/hjelp/logge-inn/', nn: '/nn/hjelp/logge-inn/', en: '/en/help/log-in/' } },
			{ id: 'only-nb', contentType: 'schemaPage', paths: { nb: '/skjemaoversikt/a/' } },
		]);
		expect(requests.map((r) => r.url.pathname)).toEqual(Array(4).fill('/umbraco/delivery/api/v2/content'));
		expect(requests.map(languageOf)).toEqual(['nb', 'nb', 'nn', 'en']);
		expect(requests[1].url.searchParams.get('sort')).toBe('createDate:asc');
		for (const { url, headers } of requests) {
			expect(url.searchParams.get('fields')).toBe('');
			expect(headers.get('User-Agent')).toBe('stats-infoportal');
			expect(headers.has('Api-Key')).toBe(false);
		}
	});

	it('finds the pages that have no bokmål version, by listing each language', async () => {
		descendants.push(
			item('only-en', 'helpPage', { en: '/en/help/english-only/' }),
			item('nn-en', 'helpPage', { nn: '/nn/hjelp/berre-nynorsk/', en: '/en/help/no-bokmal/' }),
		);
		const pages = await fetchPages(config);
		expect(pages).toContainEqual({ id: 'only-en', contentType: 'helpPage', paths: { en: '/en/help/english-only/' } });
		expect(pages).toContainEqual({
			id: 'nn-en',
			contentType: 'helpPage',
			paths: { nn: '/nn/hjelp/berre-nynorsk/', en: '/en/help/no-bokmal/' },
		});
		expect(pages.filter((p) => p.id === 'help')).toHaveLength(1);
		expect(pages).toHaveLength(5);
	});

	it('pages through the list one request at a time, and sends the key when there is one', async () => {
		descendants = Array.from({ length: 1200 }, (_, i) => item(`p${i}`, 'schemaPage', { nb: `/s/${i}/` }));
		const pages = await fetchPages({ ...config, apiKey: 'key' });
		expect(pages).toHaveLength(1201);
		expect(requests.map((r) => r.url.searchParams.get('skip'))).toEqual([null, '0', '500', '1000', '0', '0']);
		expect(requests.every((r) => r.headers.get('Api-Key') === 'key')).toBe(true);
	});

	it('reads on when the CMS leaves an item out of a page', async () => {
		descendants = Array.from({ length: 1200 }, (_, i) => item(`p${i}`, 'schemaPage', { nb: `/s/${i}/` }));
		vi.mocked(fetch).mockImplementation(async (input, init) => {
			const url = new URL(String(input));
			requests.push({ url, headers: new Headers(init?.headers) });
			if (url.searchParams.get('filter')) return Response.json({ total: 1, items: startPages });
			const published = inLanguage(new Headers(init?.headers).get('Accept-Language'));
			const skip = Number(url.searchParams.get('skip'));
			return Response.json({ total: published.length, items: published.slice(skip, skip + 499) });
		});
		// The start page, and all but the two items the CMS left out, the last of each full page.
		expect(await fetchPages(config)).toHaveLength(1 + 1200 - 2);
		expect(requests.map((r) => r.url.searchParams.get('skip'))).toEqual([null, '0', '500', '1000', '0', '0']);
	});

	it('keeps one of a page the CMS lists twice, as when a page before it is unpublished during the sync', async () => {
		descendants = Array.from({ length: 600 }, (_, i) => item(`p${i}`, 'schemaPage', { nb: `/s/${i}/` }));
		vi.mocked(fetch).mockImplementation(async (input, init) => {
			const url = new URL(String(input));
			if (url.searchParams.get('filter')) return Response.json({ total: 1, items: startPages });
			if (new Headers(init?.headers).get('Accept-Language') !== 'nb') return Response.json({ total: 0, items: [] });
			const skip = Number(url.searchParams.get('skip'));
			// p499 ends the first page and starts the second, as if one page before it had gone in between.
			return Response.json({ total: 600, items: skip === 0 ? descendants.slice(0, 500) : descendants.slice(499, 599) });
		});
		const pages = await fetchPages(config);
		expect(pages.filter((p) => p.id === 'p499')).toHaveLength(1);
		expect(pages).toHaveLength(1 + 599);
	});

	it('stops at a limit on requests, however many pages the CMS says it has', async () => {
		descendants = Array.from({ length: 60_000 }, (_, i) => item(`p${i}`, 'schemaPage', { nb: `/s/${i}/` }));
		await expect(fetchPages(config)).rejects.toThrow('Stopped after 100 requests');
		expect(requests).toHaveLength(100);
	});

	it('fails when the CMS answers with an error or has no single start page', async () => {
		startPages = [];
		await expect(fetchPages(config)).rejects.toThrow('Expected one start page');
		startPages = [item(START, 'startPage', { nb: '/' })];
		vi.mocked(fetch).mockResolvedValueOnce(new Response('down', { status: 503 }));
		await expect(fetchPages(config)).rejects.toThrow('The CMS answered 503');
	});
});

describe('savePages', () => {
	const all = async (sql: string) => (await env.DB.prepare(sql).all()).results;
	const page = (paths: CmsPage['paths']): CmsPage => ({ id: 'help', contentType: 'helpPage', paths });

	it('stores each page and each of its addresses', async () => {
		const result = await syncPages(env.DB, config, new Date('2026-12-02T03:45:00Z'));
		expect(result).toEqual({ pages: 3, pagesChanged: 3, addressesChanged: 7 });
		expect(await all("SELECT * FROM pages WHERE page_id = 'help'")).toEqual([
			{
				page_id: 'help',
				content_type: 'helpPage',
				nb_path: '/hjelp/logge-inn/',
				nn_path: '/nn/hjelp/logge-inn/',
				en_path: '/en/help/log-in/',
			},
		]);
		expect(await all("SELECT path, language FROM page_addresses WHERE page_id = 'help' ORDER BY path")).toEqual([
			{ path: '/en/help/log-in/', language: 'en' },
			{ path: '/hjelp/logge-inn/', language: 'nb' },
			{ path: '/nn/hjelp/logge-inn/', language: 'nn' },
		]);
		expect(await all('SELECT * FROM cms_syncs')).toEqual([
			{ synced_at: '2026-12-02T03:45:00.000Z', pages: 3, pages_changed: 3, addresses_changed: 7 },
		]);
	});

	it('writes nothing when nothing has changed', async () => {
		await savePages(env.DB, [page({ nb: '/hjelp/logge-inn/' })], new Date('2026-12-01T03:45:00Z'));
		const again = await savePages(env.DB, [page({ nb: '/hjelp/logge-inn/' })], new Date('2026-12-02T03:45:00Z'));
		expect(again).toEqual({ pages: 1, pagesChanged: 0, addressesChanged: 0 });
		expect(await all('SELECT first_seen FROM page_addresses')).toEqual([{ first_seen: '2026-12-01T03:45:00.000Z' }]);
	});

	it('keeps the old address of a page that has moved, pointing at the same page', async () => {
		await savePages(env.DB, [page({ nb: '/hjelp/logge-inn/' })], new Date('2026-12-01T03:45:00Z'));
		const moved = await savePages(env.DB, [page({ nb: '/hjelp/innlogging/' })], new Date('2026-12-02T03:45:00Z'));
		expect(moved).toEqual({ pages: 1, pagesChanged: 1, addressesChanged: 1 });
		expect(await all('SELECT nb_path FROM pages')).toEqual([{ nb_path: '/hjelp/innlogging/' }]);
		expect(await all('SELECT path, page_id FROM page_addresses ORDER BY path')).toEqual([
			{ path: '/hjelp/innlogging/', page_id: 'help' },
			{ path: '/hjelp/logge-inn/', page_id: 'help' },
		]);
	});

	it('refuses to sync an empty list', async () => {
		startPages = [{ id: START, contentType: 'startPage', cultures: {} }];
		descendants = [];
		await expect(syncPages(env.DB, config, new Date())).rejects.toThrow('listed no pages');
	});
});

describe('scheduled', () => {
	it('syncs from the CMS on any schedule but the hourly one', async () => {
		const controller = (cron: string, time = '2026-12-02T03:45:00Z') =>
			({ cron, scheduledTime: Date.parse(time), noRetry() {} }) as ScheduledController;
		await worker.scheduled(controller('45 3 * * *'), { ...env, CMS_API_URL: CMS });
		expect(requests[0].url.origin).toBe('https://cms.example');
		expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM pages').first('n')).toBe(3);
		await worker.scheduled(controller('5 14 * * *', '2026-12-01T14:05:00Z'), { ...env, CMS_API_URL: CMS });
		expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM cms_syncs').first('n')).toBe(2);
		requests = [];
		await expect(worker.scheduled(controller('30 * * * *'), { ...env, CMS_API_URL: CMS })).rejects.toThrow();
		expect(requests.some((r) => r.url.origin === 'https://cms.example')).toBe(false);
	});
});
