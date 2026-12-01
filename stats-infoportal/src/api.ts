import { LANGUAGES, type Language } from './cms';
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
				const path = url.searchParams.get('path');
				const section = url.searchParams.get('section');
				if (path !== null && section !== null) throw new BadRequest('Bruk enten path eller section, ikke begge');
				const rows = await daily(env.DB, from, to, language(url), path === null ? (section === null ? null : sectionRange(section)) : { from: path, to: path });
				return csv
					? csvResponse(`besok-per-dag_${from}_${to}.csv`, DAILY_COLUMNS, rows)
					: json({ from, to, rows });
			}
			case '/api/pages': {
				const { from, to } = period(url);
				const search = url.searchParams.get('q')?.trim() ?? '';
				const withBots = url.searchParams.get('sort') === 'all';
				const lang = language(url);
				if (csv) return csvResponse(`sider_${from}_${to}.csv`, PAGE_COLUMNS, (await pages(env.DB, from, to, lang, search, withBots)).rows);
				const limit = Math.min(Number(url.searchParams.get('limit')) || DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT);
				return json({ from, to, ...(await pages(env.DB, from, to, lang, search, withBots, limit)) });
			}
			case '/api/sections': {
				const { from, to } = period(url);
				const prefix = url.searchParams.get('prefix') ?? '/';
				const rows = await sections(env.DB, from, to, language(url), sectionRange(prefix), url.searchParams.get('sort') === 'all');
				return csv
					? csvResponse(`seksjoner_${from}_${to}.csv`, SECTION_COLUMNS, rows)
					: json({ from, to, prefix, rows });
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

type LanguageChoice = Language | 'alle';

function language(url: URL): LanguageChoice {
	const value = url.searchParams.get('lang') ?? 'alle';
	if (value !== 'alle' && !(LANGUAGES as readonly string[]).includes(value)) throw new BadRequest('lang må være alle, nb, nn eller en');
	return value as LanguageChoice;
}

const NYNORSK = "path >= '/nn/' AND path < '/nn0'";
const ENGLISH = "path >= '/en/' AND path < '/en0'";

// The page views in the period (?1 to ?2), as rows of date, path and counts. One language is told by the start of
// the address. All languages together count each address under its page's bokmål address, from the CMS, so a
// page's language versions add up; addresses the CMS does not know keep their own.
function viewsIn(lang: LanguageChoice, merged = true): string {
	const counts = 'views, visits, human_views, human_visits';
	if (lang === 'alle') {
		return merged
			? `SELECT p.date, COALESCE(g.nb_path, p.path) AS path, p.views, p.visits, p.human_views, p.human_visits
				FROM page_views p LEFT JOIN page_addresses a ON a.path = p.path LEFT JOIN pages g ON g.page_id = a.page_id
				WHERE p.date BETWEEN ?1 AND ?2`
			: `SELECT date, path, ${counts} FROM page_views WHERE date BETWEEN ?1 AND ?2`;
	}
	const only = lang === 'nn' ? NYNORSK : lang === 'en' ? ENGLISH : `NOT (${NYNORSK}) AND NOT (${ENGLISH})`;
	return `SELECT date, path, ${counts} FROM page_views WHERE date BETWEEN ?1 AND ?2 AND ${only}`;
}

interface PathRange {
	from: string;
	to: string;
	// Set for a section: the part of the path before what is grouped.
	prefix?: string;
}

// A section is every path that starts with its prefix. Paths end in '/', so ending the range just below the next
// character after '/' ('0') covers them all and lets SQLite use the index on path.
function sectionRange(prefix: string): PathRange {
	if (!prefix.startsWith('/') || !prefix.endsWith('/') || prefix.length > 2000) {
		throw new BadRequest('En seksjon må begynne og slutte med /');
	}
	return { from: prefix, to: `${prefix.slice(0, -1)}0`, prefix };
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
async function daily(db: D1Database, from: string, to: string, lang: LanguageChoice, paths: PathRange | null): Promise<DailyRow[]> {
	const which = paths === null ? '' : paths.prefix === undefined ? 'AND p.path = ?4' : 'AND p.path >= ?4 AND p.path < ?5';
	const { results } = await db
		.prepare(
			`SELECT c.date, COALESCE(SUM(p.views), 0) AS views, COALESCE(SUM(p.visits), 0) AS visits,
				COALESCE(SUM(p.human_views), 0) AS human_views, COALESCE(SUM(p.human_visits), 0) AS human_visits,
				c.sample_interval > ?3 AS approximate
			FROM collected_days c LEFT JOIN (${viewsIn(lang, paths !== null)}) p ON p.date = c.date ${which}
			WHERE c.date BETWEEN ?1 AND ?2 GROUP BY c.date ORDER BY c.date`,
		)
		.bind(from, to, APPROXIMATE_SAMPLE_INTERVAL, ...(paths === null ? [] : paths.prefix === undefined ? [paths.from] : [paths.from, paths.to]))
		.all<DailyRow>();
	return results;
}

interface PageRow {
	path: string;
	views: number;
	visits: number;
	human_views: number;
	human_visits: number;
}

async function pages(db: D1Database, from: string, to: string, lang: LanguageChoice, search: string, withBots: boolean, limit?: number) {
	const order = withBots ? 'views DESC, human_views DESC' : 'human_views DESC, views DESC';
	const matching = `FROM (${viewsIn(lang)}) WHERE ?3 = '' OR instr(lower(path), lower(?3)) > 0`;
	const [rows, count] = await db.batch<Record<string, unknown>>([
		db
			.prepare(
				`SELECT path, SUM(views) AS views, SUM(visits) AS visits, SUM(human_views) AS human_views, SUM(human_visits) AS human_visits
				${matching}
				GROUP BY path ORDER BY ${order}, path ${limit === undefined ? '' : 'LIMIT ?4'}`,
			)
			.bind(...[from, to, search, ...(limit === undefined ? [] : [limit])]),
		db.prepare(`SELECT COUNT(DISTINCT path) AS n ${matching}`).bind(from, to, search),
	]);
	return { total: Number(count.results[0]?.n ?? 0), rows: rows.results as unknown as PageRow[] };
}

interface SectionRow extends PageRow {
	pages: number;
	section: number;
}

// One row per part of the section one level down: a subsection with all its pages, a single page, or the
// section's own page, which has the prefix as its path.
async function sections(db: D1Database, from: string, to: string, lang: LanguageChoice, range: PathRange, withBots: boolean): Promise<SectionRow[]> {
	const order = withBots ? 'views DESC, human_views DESC' : 'human_views DESC, views DESC';
	const { results } = await db
		.prepare(
			`WITH p AS (
				SELECT substr(path, ?5) AS rest, SUM(views) AS views, SUM(visits) AS visits,
					SUM(human_views) AS human_views, SUM(human_visits) AS human_visits
				FROM (${viewsIn(lang)})
				WHERE path >= ?3 AND path < ?4
				GROUP BY path
			)
			SELECT substr(?3, 1, ?5 - 1) || CASE instr(rest, '/') WHEN 0 THEN rest ELSE substr(rest, 1, instr(rest, '/')) END AS path,
				SUM(views) AS views, SUM(visits) AS visits, SUM(human_views) AS human_views, SUM(human_visits) AS human_visits,
				COUNT(*) AS pages, MAX(instr(rest, '/') BETWEEN 1 AND length(rest) - 1) AS section
			FROM p GROUP BY 1 ORDER BY ${order}, path`,
		)
		.bind(from, to, range.from, range.to, (range.prefix ?? range.from).length + 1)
		.all<SectionRow>();
	return results;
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
const SECTION_COLUMNS: Column<SectionRow>[] = [
	['Seksjon eller side', (r) => r.path],
	['Type', (r) => (r.section ? 'seksjon' : 'side')],
	['Antall sider', (r) => r.pages],
	...PAGE_COLUMNS.slice(1),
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
