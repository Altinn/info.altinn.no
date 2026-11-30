import { applyD1Migrations, env } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { collectableDays, run } from '../src/index';

interface Query {
	filter: Record<string, unknown>;
	dimension: string;
	human: boolean;
	date: string;
}
type Group = { count: number; sum: { visits: number }; dimensions: Record<string, string> };
type Answer = (q: Query) => Group[] | Response;

let answer: Answer;
const queries: Query[] = [];

function page(path: string, count: number, visits = count): Group {
	return { count, sum: { visits }, dimensions: { clientRequestPath: path } };
}
function referrer(host: string, count: number): Group {
	return { count, sum: { visits: count }, dimensions: { clientRefererHost: host } };
}

// Two pages and two referrers a day; bots account for some of the views on /.
const typicalDay: Answer = (q) =>
	q.dimension === 'clientRequestPath'
		? q.human
			? [page('/', 60, 50), page("/hjelp/o'neill/", 5, 4)]
			: [page('/', 100, 80), page("/hjelp/o'neill/", 5, 4)]
		: q.human
			? [referrer('', 20), referrer('www.google.com', 45)]
			: [referrer('', 55), referrer('www.google.com', 50)];

beforeAll(async () => {
	await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

beforeEach(async () => {
	await env.DB.batch(['page_views', 'referrer_views', 'collected_days'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
	const listed = await env.BACKUPS.list();
	if (listed.objects.length > 0) await env.BACKUPS.delete(listed.objects.map((o) => o.key));
	queries.length = 0;
	answer = typicalDay;
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
		const body = JSON.parse(String(init?.body));
		const filter = body.variables.filter as Record<string, unknown>;
		const q: Query = {
			filter,
			dimension: /orderBy: \[(\w+)_ASC\]/.exec(body.query)?.[1] ?? '',
			human: 'botScoreSrcName_notin' in filter,
			date: String(filter.datetime_geq).slice(0, 10),
		};
		queries.push(q);
		if (!body.query.includes('orderBy')) {
			return Response.json({ data: { viewer: { zones: [{ httpRequestsAdaptiveGroups: [{ avg: { sampleInterval: 1.6 } }] }] } } });
		}
		const result = answer(q);
		if (result instanceof Response) return result;
		return Response.json({ data: { viewer: { zones: [{ httpRequestsAdaptiveGroups: result }] } }, errors: null });
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

// The schedule's first run after a day has settled, when Cloudflare still has 31 earlier days.
const NOW = new Date('2026-11-30T02:30:00Z');

async function storedDays() {
	const { results } = await env.DB.prepare('SELECT date, backed_up_at FROM collected_days ORDER BY date').all();
	return results;
}

describe('collectableDays', () => {
	it('covers what Cloudflare still has, up to the last day that has settled', () => {
		const days = collectableDays(NOW);
		expect(days[0]).toBe('2026-10-30');
		expect(days.at(-1)).toBe('2026-11-29');
		expect(days).toHaveLength(31);
	});

	it('leaves yesterday until its data has settled', () => {
		expect(collectableDays(new Date('2026-11-30T01:30:00Z')).at(-1)).toBe('2026-11-28');
	});
});

describe('run', () => {
	it('stores page views and referrers with and without bots, and the daily totals', async () => {
		await run(env, NOW);

		const pages = await env.DB.prepare("SELECT * FROM page_views WHERE date = '2026-10-30' ORDER BY path").all();
		expect(pages.results).toEqual([
			{ date: '2026-10-30', path: '/', views: 100, visits: 80, human_views: 60, human_visits: 50 },
			{ date: '2026-10-30', path: "/hjelp/o'neill/", views: 5, visits: 4, human_views: 5, human_visits: 4 },
		]);
		const referrers = await env.DB.prepare("SELECT * FROM referrer_views WHERE date = '2026-10-30' ORDER BY referrer_host").all();
		expect(referrers.results).toEqual([
			{ date: '2026-10-30', referrer_host: '', views: 55, human_views: 20 },
			{ date: '2026-10-30', referrer_host: 'www.google.com', views: 50, human_views: 45 },
		]);
		const totals = await env.DB.prepare("SELECT * FROM daily_totals WHERE date = '2026-10-30'").first();
		expect(totals).toEqual({ date: '2026-10-30', views: 105, visits: 84, human_views: 65, human_visits: 54 });
		const day = await env.DB.prepare("SELECT sample_interval FROM collected_days WHERE date = '2026-10-30'").first('sample_interval');
		expect(day).toBe(1.6);
	});

	it('asks for one UTC day of successful HTML page views on the configured host', async () => {
		await run(env, NOW);

		const q = queries.find((x) => x.date === '2026-10-30' && !x.human)!;
		expect(q.filter).toMatchObject({
			clientRequestHTTPHost: 'info.altinn.no',
			requestSource: 'eyeball',
			clientRequestHTTPMethodName: 'GET',
			edgeResponseContentTypeName: 'html',
			edgeResponseStatus: 200,
			datetime_geq: '2026-10-30T00:00:00Z',
			datetime_lt: '2026-10-31T00:00:00Z',
		});
		const init = vi.mocked(fetch).mock.calls[0][1]!;
		expect(new Headers(init.headers).get('Authorization')).toBe('Bearer test-token');
	});

	it('fills in the oldest missing days first, a few per run, until it has them all', async () => {
		await run(env, NOW);
		expect((await storedDays()).map((d) => d.date)).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03']);

		for (let i = 0; i < 6; i++) await run(env, NOW);
		expect(await storedDays()).toHaveLength(31);

		queries.length = 0;
		await run(env, NOW);
		expect(queries).toHaveLength(0);
	});

	it('picks up a day that has dropped out of a pass, while Cloudflare still has it', async () => {
		await env.DB.prepare("INSERT INTO collected_days (date, collected_at, sample_interval, backed_up_at) VALUES ('2026-10-30', 'x', 1, 'x')").run();
		await run(env, NOW);
		expect((await storedDays()).map((d) => d.date)).toContain('2026-11-03');
		expect(queries.some((q) => q.date === '2026-10-30')).toBe(false);
	});

	it('keeps the other days when one fails, reports the failure, and retries the day next run', async () => {
		answer = (q) => (q.date === '2026-10-31' ? new Response('upstream error', { status: 502 }) : typicalDay(q));

		await expect(run(env, NOW)).rejects.toThrow('1 step(s) failed');
		const days = (await storedDays()).map((d) => d.date);
		expect(days).toEqual(['2026-10-30', '2026-11-01', '2026-11-02', '2026-11-03']);
		const partial = await env.DB.prepare("SELECT COUNT(*) AS n FROM page_views WHERE date = '2026-10-31'").first('n');
		expect(partial).toBe(0);

		answer = typicalDay;
		await run(env, NOW);
		expect((await storedDays()).map((d) => d.date)).toContain('2026-10-31');
	});

	it('fails on errors the GraphQL API reports in its body', async () => {
		answer = () => Response.json({ data: null, errors: [{ message: 'not authorized for that zone' }] });
		await expect(run(env, NOW)).rejects.toThrow('5 step(s) failed');
		expect(await storedDays()).toHaveLength(0);
	});

	it('follows pages of results past the API limit of 10,000 rows', async () => {
		const first = Array.from({ length: 10000 }, (_, i) => page(`/p/${String(i).padStart(5, '0')}/`, 1));
		answer = (q) => {
			if (q.dimension !== 'clientRequestPath' || q.human) return [];
			return q.filter.clientRequestPath_gt === undefined ? first : [page('/zz/', 7)];
		};

		await run(env, NOW);

		const pageQueries = queries.filter((q) => q.date === '2026-10-30' && q.dimension === 'clientRequestPath' && !q.human);
		expect(pageQueries.map((q) => q.filter.clientRequestPath_gt)).toEqual([undefined, '/p/09999/']);
		const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM page_views WHERE date = '2026-10-30'").first('n');
		expect(n).toBe(10001);
	});
});

describe('backups', () => {
	it('writes each day to R2 as SQL that restores the day exactly', async () => {
		await run(env, NOW);
		const before = await env.DB.prepare("SELECT * FROM page_views WHERE date = '2026-10-30' ORDER BY path").all();
		const referrersBefore = await env.DB.prepare("SELECT * FROM referrer_views WHERE date = '2026-10-30'").all();

		const file = await env.BACKUPS.get('days/2026-10-30.sql');
		expect(file).not.toBeNull();
		const sql = await file!.text();
		await env.DB.batch(['page_views', 'referrer_views', 'collected_days'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
		for (const statement of sql.split(';\n').filter((s) => s.trim())) await env.DB.prepare(statement).run();

		expect((await env.DB.prepare("SELECT * FROM page_views WHERE date = '2026-10-30' ORDER BY path").all()).results).toEqual(
			before.results,
		);
		expect((await env.DB.prepare("SELECT * FROM referrer_views WHERE date = '2026-10-30'").all()).results).toEqual(
			referrersBefore.results,
		);
		expect(await env.DB.prepare("SELECT sample_interval FROM collected_days WHERE date = '2026-10-30'").first('sample_interval')).toBe(1.6);
	});

	it('splits a large day into statements D1 accepts', async () => {
		const many = Array.from({ length: 3000 }, (_, i) => page(`/skjemaoversikt/etat/${'x'.repeat(60)}-${i}/`, i + 1));
		answer = (q) => (q.dimension === 'clientRequestPath' ? many : []);

		await run(env, NOW);

		const sql = await (await env.BACKUPS.get('days/2026-10-30.sql'))!.text();
		const statements = sql.split(';\n').filter((s) => s.trim());
		expect(statements.length).toBeGreaterThan(1);
		for (const s of statements) expect(new TextEncoder().encode(s).length).toBeLessThan(100_000);
	});

	it('marks every collected day as backed up', async () => {
		await run(env, NOW);
		const days = await storedDays();
		expect(days.every((d) => d.backed_up_at !== null)).toBe(true);
		expect((await env.BACKUPS.list()).objects).toHaveLength(days.length);
	});

	it('leaves a backup file that is already there, since the bucket may lock it', async () => {
		await env.BACKUPS.put('days/2026-10-30.sql', 'earlier copy');
		await run(env, NOW);
		expect(await (await env.BACKUPS.get('days/2026-10-30.sql'))!.text()).toBe('earlier copy');
		expect((await storedDays())[0].backed_up_at).not.toBeNull();
	});

	it('retries a backup that failed on an earlier run', async () => {
		await env.DB.prepare("INSERT INTO collected_days (date, collected_at, sample_interval) VALUES ('2026-10-01', 'x', 1)").run();
		await env.DB.prepare("INSERT INTO page_views VALUES ('2026-10-01', '/', 1, 1, 1, 1)").run();

		await run(env, NOW);

		expect(await env.BACKUPS.head('days/2026-10-01.sql')).not.toBeNull();
	});
});
