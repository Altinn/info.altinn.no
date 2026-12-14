import { applyD1Migrations, env } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { lookUpRedirects } from '../src/redirects';

const CMS = 'https://cms.example/';
const config = { url: CMS, host: 'info.altinn.no', pauseMs: 0 };
const OLD_LOGIN = '/nn/hjelp/innlogging/slik-loggar-du-inn-i-altinn/logg-inn-i-altinn/';

// What the CMS's /api/redirect answers, by the path asked about; anything else gets an empty answer.
let redirects: Record<string, string>;
let asked: string[];
let status: number;

const all = async (sql: string) => (await env.DB.prepare(sql).all()).results;
const night = (date: string) => new Date(`${date}T03:45:00Z`);

beforeAll(async () => {
	await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

beforeEach(async () => {
	await env.DB.batch(
		['page_views', 'collected_days', 'pages', 'page_addresses', 'redirect_lookups'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
	);
	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO pages VALUES ('login', 'helpPage', '/hjelp/logge-inn-og-ut-av-altinn/', '/nn/hjelp/logge-inn-og-ut-av-altinn/', NULL),
			('form', 'schemaPage', '/skjemaoversikt/a/', NULL, NULL)`,
		),
		env.DB.prepare(
			`INSERT INTO page_addresses VALUES ('/hjelp/logge-inn-og-ut-av-altinn/', 'login', 'nb', 'x'),
			('/nn/hjelp/logge-inn-og-ut-av-altinn/', 'login', 'nn', 'x'), ('/skjemaoversikt/a/', 'form', 'nb', 'x')`,
		),
		env.DB.prepare(`INSERT INTO collected_days VALUES ('2026-11-02', 'x', 1.5), ('2026-11-20', 'x', 1.5)`),
		env.DB.prepare(
			`INSERT INTO page_views VALUES
			('2026-11-02', '${OLD_LOGIN}', 9660, 9000, 8000, 7500),
			('2026-11-02', '/hjelp/logge-inn-og-ut-av-altinn/', 100, 90, 80, 70),
			('2026-11-20', '/nn/hjelp/skriv-til-oss/altinn/', 5, 5, 5, 5),
			('2026-11-20', '/en/skjemaoversikt/a/', 7, 7, 7, 7),
			('2026-11-20', '/robots.txt', 50, 50, 0, 0),
			('2026-10-01', '/gammel/', 3, 3, 3, 3)`,
		),
	]);
	redirects = { [OLD_LOGIN]: '/nn/hjelp/logge-inn-og-ut-av-altinn/' };
	asked = [];
	status = 200;
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		if (url.origin + url.pathname !== `${CMS}api/redirect`) return new Response('unexpected', { status: 500 });
		const path = url.searchParams.get('path') ?? '';
		asked.push(path);
		return new Response(redirects[path] ?? '', { status });
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('lookUpRedirects', () => {
	it('asks about the addresses with page views that no page has, the most viewed first', async () => {
		const result = await lookUpRedirects(env.DB, config, night('2026-12-03'));
		// Not: addresses of a page, /en/ before a bokmål address, files, or addresses only seen before the last 40 days.
		expect(asked).toEqual([OLD_LOGIN, '/nn/hjelp/skriv-til-oss/altinn/']);
		expect(result).toEqual({ asked: 2, linked: 1 });
	});

	it('links an address to the page its redirect leads to, so its page views count there', async () => {
		await lookUpRedirects(env.DB, config, night('2026-12-03'));
		expect(await all(`SELECT page_id, language FROM page_addresses WHERE path = '${OLD_LOGIN}'`)).toEqual([
			{ page_id: 'login', language: 'nn' },
		]);

		const response = await worker.fetch(
			new Request('http://localhost/api/pages?from=2026-11-01&to=2026-11-30') as Request<unknown, IncomingRequestCfProperties>,
			{ ...env, LOCAL_DEV: 'true' },
		);
		const { rows } = await response.json<{ rows: { path: string; views: number }[] }>();
		expect(rows.find((r) => r.path === '/hjelp/logge-inn-og-ut-av-altinn/')?.views).toBe(9760);
		expect(rows.some((r) => r.path === OLD_LOGIN)).toBe(false);
	});

	it('follows an absolute address on the site, and /nn/ or /en/ before a bokmål address', async () => {
		redirects = {
			[OLD_LOGIN]: 'https://info.altinn.no/nn/hjelp/logge-inn-og-ut-av-altinn?x=1#slik',
			'/nn/hjelp/skriv-til-oss/altinn/': '/en/skjemaoversikt/a/',
		};
		expect(await lookUpRedirects(env.DB, config, night('2026-12-03'))).toEqual({ asked: 2, linked: 2 });
		expect(await all("SELECT path, page_id FROM page_addresses WHERE path LIKE '/nn/hjelp/%' ORDER BY path")).toEqual([
			{ path: OLD_LOGIN, page_id: 'login' },
			{ path: '/nn/hjelp/logge-inn-og-ut-av-altinn/', page_id: 'login' },
			{ path: '/nn/hjelp/skriv-til-oss/altinn/', page_id: 'form' },
		]);
	});

	it('links nothing for no answer, another site, or an address no page has', async () => {
		redirects = { [OLD_LOGIN]: 'https://www.altinn.no/skjemaoversikt/a/', '/nn/hjelp/skriv-til-oss/altinn/': '/finnes-ikke/' };
		expect(await lookUpRedirects(env.DB, config, night('2026-12-03'))).toEqual({ asked: 2, linked: 0 });
		expect(await all(`SELECT COUNT(*) AS n FROM page_addresses WHERE path = '${OLD_LOGIN}'`)).toEqual([{ n: 0 }]);
		expect(await all('SELECT path, answer, page_id, next_ask FROM redirect_lookups ORDER BY path')).toEqual([
			{
				path: '/nn/hjelp/innlogging/slik-loggar-du-inn-i-altinn/logg-inn-i-altinn/',
				answer: 'https://www.altinn.no/skjemaoversikt/a/',
				page_id: null,
				next_ask: '2026-12-10',
			},
			{ path: '/nn/hjelp/skriv-til-oss/altinn/', answer: '/finnes-ikke/', page_id: null, next_ask: '2026-12-10' },
		]);
	});

	it('asks again each week, picks up a redirect added later, and stops four weeks after the first answer', async () => {
		redirects = {};
		await lookUpRedirects(env.DB, config, night('2026-12-03'));
		expect(await lookUpRedirects(env.DB, config, night('2026-12-04'))).toEqual({ asked: 0, linked: 0 });

		redirects = { [OLD_LOGIN]: '/nn/hjelp/logge-inn-og-ut-av-altinn/' };
		asked = [];
		expect(await lookUpRedirects(env.DB, config, night('2026-12-10'))).toEqual({ asked: 2, linked: 1 });
		expect(await all(`SELECT page_id FROM page_addresses WHERE path = '${OLD_LOGIN}'`)).toEqual([{ page_id: 'login' }]);

		const nextAsk = async () => (await all(`SELECT next_ask FROM redirect_lookups WHERE path = '${OLD_LOGIN}'`))[0].next_ask;
		for (const date of ['2026-12-17', '2026-12-24', '2026-12-31']) {
			await lookUpRedirects(env.DB, config, night(date));
		}
		expect(await nextAsk()).toBe('2027-01-07');
		await lookUpRedirects(env.DB, config, night('2027-01-07'));
		expect(await nextAsk()).toBe(null);
		// The address that never got an answer stopped four weeks after it was first asked about.
		expect(await all("SELECT next_ask FROM redirect_lookups WHERE path = '/nn/hjelp/skriv-til-oss/altinn/'")).toEqual([{ next_ask: null }]);
	});

	it('moves the address when its redirect is corrected, but not once the CMS has given the address to a page', async () => {
		redirects = { [OLD_LOGIN]: '/skjemaoversikt/a/' };
		await lookUpRedirects(env.DB, config, night('2026-12-03'));
		redirects = { [OLD_LOGIN]: '/nn/hjelp/logge-inn-og-ut-av-altinn/' };
		await lookUpRedirects(env.DB, config, night('2026-12-10'));
		expect(await all(`SELECT page_id FROM page_addresses WHERE path = '${OLD_LOGIN}'`)).toEqual([{ page_id: 'login' }]);

		await env.DB.prepare(`UPDATE page_addresses SET page_id = 'new-page' WHERE path = '${OLD_LOGIN}'`).run();
		redirects = { [OLD_LOGIN]: '/skjemaoversikt/a/' };
		await lookUpRedirects(env.DB, config, night('2026-12-17'));
		expect(await all(`SELECT page_id FROM page_addresses WHERE path = '${OLD_LOGIN}'`)).toEqual([{ page_id: 'new-page' }]);
		expect(await all(`SELECT page_id FROM redirect_lookups WHERE path = '${OLD_LOGIN}'`)).toEqual([{ page_id: 'login' }]);
	});

	it('keeps the page it found when a later answer leads nowhere', async () => {
		await lookUpRedirects(env.DB, config, night('2026-12-03'));
		redirects = {};
		await lookUpRedirects(env.DB, config, night('2026-12-10'));
		expect(await all(`SELECT page_id FROM page_addresses WHERE path = '${OLD_LOGIN}'`)).toEqual([{ page_id: 'login' }]);
	});

	it('asks about at most 100 addresses a night', async () => {
		const rows = Array.from({ length: 150 }, (_, i) => `('2026-11-20', '/ukjent/${i}/', ${i + 1}, 1, 1, 1)`);
		await env.DB.prepare(`INSERT INTO page_views VALUES ${rows.join(', ')}`).run();
		expect((await lookUpRedirects(env.DB, config, night('2026-12-03'))).asked).toBe(100);
		expect(asked[0]).toBe(OLD_LOGIN);
		expect((await lookUpRedirects(env.DB, config, night('2026-12-04'))).asked).toBe(52);
	});

	it('goes on past an address the CMS fails on, and asks about it again when it is due', async () => {
		vi.mocked(fetch).mockImplementation(async (input) => {
			const path = new URL(String(input)).searchParams.get('path') ?? '';
			asked.push(path);
			return path === OLD_LOGIN ? new Response('error', { status: 500 }) : new Response('');
		});
		await expect(lookUpRedirects(env.DB, config, night('2026-12-03'))).rejects.toThrow('1 of 2 redirect lookups failed');
		expect(asked).toEqual([OLD_LOGIN, '/nn/hjelp/skriv-til-oss/altinn/']);
		expect(await all('SELECT path, first_asked, answer, page_id, next_ask FROM redirect_lookups ORDER BY path')).toEqual([
			{ path: OLD_LOGIN, first_asked: '2026-12-03T03:45:00.000Z', answer: null, page_id: null, next_ask: '2026-12-10' },
			{
				path: '/nn/hjelp/skriv-til-oss/altinn/',
				first_asked: '2026-12-03T03:45:00.000Z',
				answer: null,
				page_id: null,
				next_ask: '2026-12-10',
			},
		]);

		asked = [];
		vi.mocked(fetch).mockImplementation(async (input) => {
			const path = new URL(String(input)).searchParams.get('path') ?? '';
			asked.push(path);
			return new Response(redirects[path] ?? '');
		});
		expect(await lookUpRedirects(env.DB, config, night('2026-12-04'))).toEqual({ asked: 0, linked: 0 });
		expect(await lookUpRedirects(env.DB, config, night('2026-12-10'))).toEqual({ asked: 2, linked: 1 });
		expect(await all(`SELECT page_id FROM page_addresses WHERE path = '${OLD_LOGIN}'`)).toEqual([{ page_id: 'login' }]);
	});

	it('keeps what an earlier answer found when asking again fails', async () => {
		await lookUpRedirects(env.DB, config, night('2026-12-03'));
		status = 502;
		await expect(lookUpRedirects(env.DB, config, night('2026-12-10'))).rejects.toThrow('2 of 2 redirect lookups failed');
		expect(
			await all(`SELECT answer, first_answered, page_id, last_asked, next_ask FROM redirect_lookups WHERE path = '${OLD_LOGIN}'`),
		).toEqual([
			{
				answer: '/nn/hjelp/logge-inn-og-ut-av-altinn/',
				first_answered: '2026-12-03T03:45:00.000Z',
				page_id: 'login',
				last_asked: '2026-12-10T03:45:00.000Z',
				next_ask: '2026-12-17',
			},
		]);
	});

	it('stops when the CMS fails three times in a row', async () => {
		const rows = Array.from({ length: 10 }, (_, i) => `('2026-11-20', '/borte/${i}/', ${100 - i}, 1, 1, 1)`);
		await env.DB.prepare(`INSERT INTO page_views VALUES ${rows.join(', ')}`).run();
		status = 503;
		await expect(lookUpRedirects(env.DB, config, night('2026-12-03'))).rejects.toThrow('3 of 3 redirect lookups failed');
		expect(asked).toEqual([OLD_LOGIN, '/borte/0/', '/borte/1/']);
	});
});

describe('scheduled', () => {
	it('asks about unknown addresses after syncing the pages, on the CMS it syncs from', async () => {
		vi.mocked(fetch).mockImplementation(async (input) => {
			const url = new URL(String(input));
			if (url.pathname === '/api/redirect') {
				asked.push(url.searchParams.get('path') ?? '');
				return new Response(redirects[url.searchParams.get('path') ?? ''] ?? '');
			}
			const start = { id: 'start', contentType: 'startPage', cultures: { nb: { path: '/' } } };
			const login = {
				id: 'login',
				contentType: 'helpPage',
				cultures: { nb: { path: '/hjelp/logge-inn-og-ut-av-altinn/' }, nn: { path: '/nn/hjelp/logge-inn-og-ut-av-altinn/' } },
			};
			if (url.searchParams.get('filter')) return Response.json({ total: 1, items: [start] });
			return Response.json({ total: 1, items: [login] });
		});
		const controller = { cron: '45 3 * * *', scheduledTime: Date.parse('2026-12-03T03:45:00Z'), noRetry() {} } as ScheduledController;
		await worker.scheduled(controller, { ...env, CMS_API_URL: CMS });
		expect(asked).toContain(OLD_LOGIN);
		expect(await all(`SELECT page_id FROM page_addresses WHERE path = '${OLD_LOGIN}'`)).toEqual([{ page_id: 'login' }]);
	});

	it('still asks about unknown addresses when the sync fails, and reports the failure', async () => {
		vi.mocked(fetch).mockImplementation(async (input) => {
			const url = new URL(String(input));
			if (url.pathname !== '/api/redirect') return new Response('down', { status: 503 });
			asked.push(url.searchParams.get('path') ?? '');
			return new Response(redirects[url.searchParams.get('path') ?? ''] ?? '');
		});
		const controller = { cron: '45 3 * * *', scheduledTime: Date.parse('2026-12-03T03:45:00Z'), noRetry() {} } as ScheduledController;
		await expect(worker.scheduled(controller, { ...env, CMS_API_URL: CMS })).rejects.toThrow('1 of the CMS jobs failed');
		expect(await all(`SELECT page_id FROM page_addresses WHERE path = '${OLD_LOGIN}'`)).toEqual([{ page_id: 'login' }]);
	});
});
