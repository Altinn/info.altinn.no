import { referrerCategory } from './referrers';

// Days Cloudflare had already thinned out when they were collected (about 1 in 13 against about 1.5 for fresh days).
const APPROXIMATE_SAMPLE_INTERVAL = 5;
const DEFAULT_PAGE_LIMIT = 100;
const MAX_PAGE_LIMIT = 1000;

class BadRequest extends Error {}

export async function handleApi(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url);
	const csv = url.searchParams.get('format') === 'csv';
	try {
		switch (url.pathname) {
			case '/api/coverage':
				return json(await coverage(env.DB));
			case '/api/daily': {
				const { from, to } = period(url);
				const rows = await daily(env.DB, from, to, url.searchParams.get('path'));
				return csv
					? csvResponse(`besok-per-dag_${from}_${to}.csv`, DAILY_COLUMNS, rows)
					: json({ from, to, rows });
			}
			case '/api/pages': {
				const { from, to } = period(url);
				const search = url.searchParams.get('q')?.trim() ?? '';
				const withBots = url.searchParams.get('sort') === 'all';
				if (csv) return csvResponse(`sider_${from}_${to}.csv`, PAGE_COLUMNS, (await pages(env.DB, from, to, search, withBots)).rows);
				const limit = Math.min(Number(url.searchParams.get('limit')) || DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT);
				return json({ from, to, ...(await pages(env.DB, from, to, search, withBots, limit)) });
			}
			case '/api/referrers': {
				const { from, to } = period(url);
				const rows = await referrers(env.DB, from, to);
				return csv ? csvResponse(`henvisninger_${from}_${to}.csv`, REFERRER_COLUMNS, rows) : json({ from, to, rows });
			}
			default:
				return new Response('Ikke funnet', { status: 404 });
		}
	} catch (error) {
		if (error instanceof BadRequest) return new Response(error.message, { status: 400 });
		throw error;
	}
}

function period(url: URL): { from: string; to: string } {
	const from = url.searchParams.get('from') ?? '';
	const to = url.searchParams.get('to') ?? '';
	if (!isDate(from) || !isDate(to)) throw new BadRequest('from og to må være datoer på formen ÅÅÅÅ-MM-DD');
	if (from > to) throw new BadRequest('from må være før to');
	return { from, to };
}

function isDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const time = Date.parse(`${value}T00:00:00Z`);
	return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

async function coverage(db: D1Database) {
	const row = await db
		.prepare(
			`SELECT MIN(date) AS first, MAX(date) AS last, COUNT(*) AS days,
			MAX(CASE WHEN sample_interval > ?1 THEN date END) AS lastApproximate
			FROM collected_days`,
		)
		.bind(APPROXIMATE_SAMPLE_INTERVAL)
		.first<{ first: string | null; last: string | null; days: number; lastApproximate: string | null }>();
	return row ?? { first: null, last: null, days: 0, lastApproximate: null };
}

interface DailyRow {
	date: string;
	views: number;
	visits: number;
	human_views: number;
	human_visits: number;
	approximate: number;
}

// Days that were collected but where the page had no views count as 0; days not collected are left out.
async function daily(db: D1Database, from: string, to: string, path: string | null): Promise<DailyRow[]> {
	const sums = `COALESCE(SUM(p.views), 0) AS views, COALESCE(SUM(p.visits), 0) AS visits,
		COALESCE(SUM(p.human_views), 0) AS human_views, COALESCE(SUM(p.human_visits), 0) AS human_visits,
		c.sample_interval > ?3 AS approximate`;
	const statement =
		path === null
			? db.prepare(
					`SELECT c.date, ${sums} FROM collected_days c LEFT JOIN page_views p ON p.date = c.date
					WHERE c.date BETWEEN ?1 AND ?2 GROUP BY c.date ORDER BY c.date`,
				)
			: db.prepare(
					`SELECT c.date, ${sums} FROM collected_days c LEFT JOIN page_views p ON p.path = ?4 AND p.date = c.date
					WHERE c.date BETWEEN ?1 AND ?2 GROUP BY c.date ORDER BY c.date`,
				);
	const { results } = await statement.bind(from, to, APPROXIMATE_SAMPLE_INTERVAL, ...(path === null ? [] : [path])).all<DailyRow>();
	return results;
}

interface PageRow {
	path: string;
	views: number;
	visits: number;
	human_views: number;
	human_visits: number;
}

async function pages(db: D1Database, from: string, to: string, search: string, withBots: boolean, limit?: number) {
	const order = withBots ? 'views DESC, human_views DESC' : 'human_views DESC, views DESC';
	const where = `date BETWEEN ?1 AND ?2 AND (?3 = '' OR instr(lower(path), lower(?3)) > 0)`;
	const [rows, count] = await db.batch<Record<string, unknown>>([
		db
			.prepare(
				`SELECT path, SUM(views) AS views, SUM(visits) AS visits, SUM(human_views) AS human_views, SUM(human_visits) AS human_visits
				FROM page_views WHERE ${where}
				GROUP BY path ORDER BY ${order}, path ${limit === undefined ? '' : 'LIMIT ?4'}`,
			)
			.bind(...[from, to, search, ...(limit === undefined ? [] : [limit])]),
		db.prepare(`SELECT COUNT(DISTINCT path) AS n FROM page_views WHERE ${where}`).bind(from, to, search),
	]);
	return { total: Number(count.results[0]?.n ?? 0), rows: rows.results as unknown as PageRow[] };
}

async function referrers(db: D1Database, from: string, to: string) {
	const { results } = await db
		.prepare(
			`SELECT referrer_host AS host, SUM(views) AS views, SUM(human_views) AS human_views
			FROM referrer_views WHERE date BETWEEN ? AND ?
			GROUP BY referrer_host ORDER BY human_views DESC, views DESC, referrer_host`,
		)
		.bind(from, to)
		.all<{ host: string; views: number; human_views: number }>();
	return results.map((r) => ({ ...r, category: referrerCategory(r.host) }));
}

function json(body: unknown): Response {
	return Response.json(body, { headers: { 'Cache-Control': 'no-store' } });
}

type Column<T> = [header: string, value: (row: T) => string | number];

const DAILY_COLUMNS: Column<DailyRow>[] = [
	['Dato', (r) => r.date],
	['Sidevisninger uten roboter', (r) => r.human_views],
	['Besøk uten roboter', (r) => r.human_visits],
	['Sidevisninger alle', (r) => r.views],
	['Besøk alle', (r) => r.visits],
	['Anslått', (r) => (r.approximate ? 'ja' : 'nei')],
];
const PAGE_COLUMNS: Column<PageRow>[] = [
	['Side', (r) => r.path],
	['Sidevisninger uten roboter', (r) => r.human_views],
	['Besøk uten roboter', (r) => r.human_visits],
	['Sidevisninger alle', (r) => r.views],
	['Besøk alle', (r) => r.visits],
];
const CATEGORY_NAMES = { direct: 'Direkte eller ukjent', search: 'Søkemotor', ai: 'KI-assistent', altinn: 'Altinn og ID-porten', other: 'Andre' };
const REFERRER_COLUMNS: Column<{ host: string; category: keyof typeof CATEGORY_NAMES; views: number; human_views: number }>[] = [
	['Henvisende nettsted', (r) => r.host || '(ingen)'],
	['Kategori', (r) => CATEGORY_NAMES[r.category]],
	['Sidevisninger uten roboter', (r) => r.human_views],
	['Sidevisninger alle', (r) => r.views],
];

// Semicolons and a byte order mark, so Excel with Norwegian settings opens the file in columns and reads æøå right.
function csvResponse<T>(filename: string, columns: Column<T>[], rows: T[]): Response {
	const cell = (value: string | number) => {
		// A leading = + - or @ would make Excel read the cell as a formula; paths and hosts come from the requests.
		const text = typeof value === 'string' && /^[=+\-@]/.test(value) ? `'${value}` : String(value);
		return /[";\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
	};
	const lines = [columns.map(([h]) => cell(h)).join(';'), ...rows.map((r) => columns.map(([, v]) => cell(v(r))).join(';'))];
	return new Response(`﻿${lines.join('\r\n')}\r\n`, {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${filename}"`,
			'Cache-Control': 'no-store',
		},
	});
}
