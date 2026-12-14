import { addDays } from './analytics';
import { LINKED_ADDRESSES } from './api';
import { pagePath } from './store';

// Page views can come from an address that no page has any more, because the page moved or was replaced before the
// CMS sync first saw it. The CMS knows where such an address leads now, from Skybrud Redirects, "Enkel adresse" and
// Umbraco's own record of moved pages, and answers the frontend's /api/redirect with it. Asking the same question
// links the address to that page, so its page views count there.

// The first nights catch up on a few hundred addresses; after that, a handful are new each night.
const MAX_LOOKUPS = 100;
const PAUSE_MS = 500;
// Covers the 32 days Cloudflare keeps, which the first runs after a deploy collect, with a margin.
const LOOKBACK_DAYS = 40;
// An editor can add a redirect a day after a page goes, or correct one, so an address is asked about again each week
// until four weeks after it was first answered, or first asked if it never was. After that, the answer stands, so a
// later change to the redirect does not move page views that were read long before it.
const ASK_AGAIN_DAYS = 7;
const SETTLE_DAYS = 28;
// More failures than this in a row means the CMS is down, rather than one address it cannot answer.
const MAX_FAILURES_IN_A_ROW = 3;

export interface RedirectConfig {
	url: string;
	// The site's own host, so an answer that is an absolute address on the site can be followed.
	host: string;
	pauseMs?: number;
}

export interface LookupResult {
	asked: number;
	linked: number;
}

interface Lookup {
	path: string;
	first_asked: string | null;
	first_answered: string | null;
	page_id: string | null;
}

export async function lookUpRedirects(db: D1Database, config: RedirectConfig, now: Date): Promise<LookupResult> {
	const today = now.toISOString().slice(0, 10);
	// Addresses due to be asked again come first, then new ones, the most viewed first, so the cap leaves out the least.
	const { results } = await db
		.prepare(
			`SELECT path, first_asked, first_answered, page_id FROM (
				SELECT path, first_asked, first_answered, page_id, 0 AS due, 0 AS views FROM redirect_lookups WHERE next_ask <= ?1
				UNION ALL
				SELECT v.path, NULL, NULL, NULL, 1, SUM(v.views) FROM page_views v
				WHERE v.date >= ?2 AND v.path LIKE '%/'
					AND v.path NOT IN (SELECT path FROM page_addresses)
					AND v.path NOT IN (${LINKED_ADDRESSES})
					AND v.path NOT IN (SELECT path FROM redirect_lookups)
				GROUP BY v.path
			) ORDER BY due, views DESC, path LIMIT ?3`,
		)
		.bind(today, addDays(today, -LOOKBACK_DAYS), MAX_LOOKUPS)
		.all<Lookup>();

	let asked = 0;
	let linked = 0;
	const errors: Error[] = [];
	let failuresInARow = 0;
	for (const lookup of results) {
		if (asked > 0) await new Promise((resolve) => setTimeout(resolve, config.pauseMs ?? PAUSE_MS));
		asked++;
		try {
			const answer = await ask(config, lookup.path);
			const pageId = answer === null ? null : await pageOf(db, answer, config.host);
			await save(db, lookup, answer, pageId, now);
			if (pageId !== null) linked++;
			failuresInARow = 0;
		} catch (error) {
			errors.push(new Error(`Could not look up ${lookup.path}`, { cause: error }));
			// Waiting until the address is due again keeps one the CMS cannot answer from holding up the ones after it.
			await saveFailure(db, lookup, now).catch((cause) =>
				errors.push(new Error(`Could not record the failure for ${lookup.path}`, { cause })),
			);
			if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) break;
		}
	}
	if (errors.length > 0) {
		throw new AggregateError(errors, `${errors.length} of ${asked} redirect lookups failed; ${linked} linked to a page`);
	}
	return { asked, linked };
}

async function ask(config: RedirectConfig, path: string): Promise<string | null> {
	const url = new URL('/api/redirect', config.url);
	url.searchParams.set('path', path);
	const response = await fetch(url, { headers: { 'User-Agent': 'stats-infoportal' } });
	if (!response.ok) throw new Error(`The CMS answered ${response.status} to ${url.pathname}${url.search}`);
	const answer = (await response.text()).trim();
	return answer === '' ? null : answer;
}

// The page an answer leads to: one of the CMS's addresses, or /nn/ or /en/ before a bokmål address, which the frontend
// serves as the bokmål page. A Skybrud redirect can name an absolute address, on the site or elsewhere.
async function pageOf(db: D1Database, answer: string, host: string): Promise<string | null> {
	let path = answer;
	if (/^[a-z][a-z0-9+.-]*:/i.test(answer)) {
		const url = URL.parse(answer);
		if (url?.hostname !== host) return null;
		path = url.pathname;
	}
	path = pagePath(path.split(/[?#]/)[0]);
	const row = await db
		.prepare(
			`SELECT page_id FROM page_addresses WHERE path = ?1
			UNION ALL
			SELECT page_id FROM page_addresses WHERE language = 'nb' AND path = substr(?1, 4) AND substr(?1, 1, 4) IN ('/nn/', '/en/')
			LIMIT 1`,
		)
		.bind(path)
		.first<{ page_id: string }>();
	return row?.page_id ?? null;
}

function nextAsk(today: string, since: string): string | null {
	const next = addDays(today, ASK_AGAIN_DAYS);
	return next <= addDays(since.slice(0, 10), SETTLE_DAYS) ? next : null;
}

async function save(db: D1Database, lookup: Lookup, answer: string | null, pageId: string | null, now: Date): Promise<void> {
	const asked = now.toISOString();
	const firstAsked = lookup.first_asked ?? asked;
	const firstAnswered = lookup.first_answered ?? (answer === null ? null : asked);
	// If the CMS has since given the address to a page, the CMS decides, and the lookup leaves the address alone.
	const owner = await db.prepare('SELECT page_id FROM page_addresses WHERE path = ?').bind(lookup.path).first<string>('page_id');
	const ours = owner === null || owner === lookup.page_id;
	// Keep the last page found when a later answer leads nowhere, since the page views were read before the change.
	const linkedTo = ours ? (pageId ?? lookup.page_id) : lookup.page_id;

	const statements = [
		db
			.prepare(
				`INSERT OR REPLACE INTO redirect_lookups (path, first_asked, last_asked, answer, first_answered, page_id, next_ask)
				VALUES (?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(lookup.path, firstAsked, asked, answer, firstAnswered, linkedTo, nextAsk(asked.slice(0, 10), firstAnswered ?? firstAsked)),
	];
	if (ours && pageId !== null && pageId !== lookup.page_id) {
		const language = lookup.path.startsWith('/nn/') ? 'nn' : lookup.path.startsWith('/en/') ? 'en' : 'nb';
		// The condition repeats the check above, in case the CMS sync writes the address in between.
		statements.push(
			db
				.prepare(
					`INSERT INTO page_addresses (path, page_id, language, first_seen) VALUES (?1, ?2, ?3, ?4)
					ON CONFLICT (path) DO UPDATE SET page_id = excluded.page_id WHERE page_addresses.page_id IS ?5`,
				)
				.bind(lookup.path, pageId, language, asked, lookup.page_id),
		);
	}
	await db.batch(statements);
}

// A failed question counts as asked, with the answer and page it had kept as they were.
async function saveFailure(db: D1Database, lookup: Lookup, now: Date): Promise<void> {
	const asked = now.toISOString();
	await db
		.prepare(
			`INSERT INTO redirect_lookups (path, first_asked, last_asked, next_ask) VALUES (?1, ?2, ?3, ?4)
			ON CONFLICT (path) DO UPDATE SET last_asked = excluded.last_asked, next_ask = excluded.next_ask`,
		)
		.bind(
			lookup.path,
			lookup.first_asked ?? asked,
			asked,
			nextAsk(asked.slice(0, 10), lookup.first_answered ?? lookup.first_asked ?? asked),
		)
		.run();
}
