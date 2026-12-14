import { chunks, ROWS_PER_STATEMENT } from './store';

// Reads which addresses belong to the same page from the CMS's Delivery API, so the page views of a page's
// language versions can be counted together.

const PAGE_SIZE = 500;
// About 7,000 pages today take 15 requests in bokmål, and fewer in the other languages; this stops a mistake from
// turning into a flood.
const MAX_REQUESTS = 100;
const PAUSE_MS = 500;
export const LANGUAGES = ['nb', 'nn', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export interface CmsConfig {
	url: string;
	apiKey?: string;
	pauseMs?: number;
}

export interface CmsPage {
	id: string;
	contentType: string;
	paths: Partial<Record<Language, string>>;
}

interface Item {
	id: string;
	contentType: string;
	cultures?: Record<string, { path?: string } | null>;
}

export async function fetchPages(config: CmsConfig): Promise<CmsPage[]> {
	let requests = 0;
	const get = async (query: Record<string, string>, language: Language) => {
		if (requests >= MAX_REQUESTS) throw new Error(`Stopped after ${MAX_REQUESTS} requests to the CMS`);
		if (requests > 0) await new Promise((resolve) => setTimeout(resolve, config.pauseMs ?? PAUSE_MS));
		requests++;
		const url = new URL('/umbraco/delivery/api/v2/content', config.url);
		for (const [name, value] of Object.entries({ ...query, fields: '' })) url.searchParams.set(name, value);
		const headers: Record<string, string> = { 'Accept-Language': language, 'User-Agent': 'stats-infoportal' };
		if (config.apiKey) headers['Api-Key'] = config.apiKey;
		const response = await fetch(url, { headers });
		if (!response.ok) throw new Error(`The CMS answered ${response.status} to ${url.pathname}${url.search}`);
		return (await response.json()) as { total: number; items: Item[] };
	};

	// The CMS also has a root of shared blocks, whose addresses overlap the site's, so only the site is read.
	const start = await get({ filter: 'contentType:startPage', take: '10' }, 'nb');
	if (start.items.length !== 1) throw new Error(`Expected one start page in the CMS, found ${start.items.length}`);
	const items = [...start.items];
	const root = start.items[0].id;
	// The Delivery API lists only the pages published in the language asked for, so a page without bokmål is only
	// found by asking in its own language.
	for (const language of LANGUAGES) {
		for (let skip = 0; ; skip += PAGE_SIZE) {
			// Without an order, the CMS's index decides, and the order can change between requests. Creation dates don't
			// change when a page is edited or moved, and new pages come last, so the pages already read stay put.
			const page = await get(
				{ fetch: `descendants:${root}`, sort: 'createDate:asc', take: String(PAGE_SIZE), skip: String(skip) },
				language,
			);
			items.push(...page.items);
			// A page can hold fewer items than asked for, when the CMS leaves some out, so only the total says when to stop.
			if (page.items.length === 0 || skip + PAGE_SIZE >= page.total) break;
		}
	}

	// A page comes once for each of its languages, and again if a page before it is unpublished during the sync and
	// the ones after it move up.
	const pages = new Map<string, CmsPage>();
	for (const item of items) {
		const page = pages.get(item.id) ?? { id: item.id, contentType: item.contentType, paths: {} };
		for (const language of LANGUAGES) {
			const path = item.cultures?.[language]?.path;
			if (path?.startsWith('/')) page.paths[language] = path;
		}
		pages.set(item.id, page);
	}
	return [...pages.values()].filter((page) => Object.keys(page.paths).length > 0);
}

export interface SyncResult {
	pages: number;
	pagesChanged: number;
	addressesChanged: number;
}

// Rows are only written when something changed, so a night where nothing did costs reads only.
export async function savePages(db: D1Database, pages: CmsPage[], now: Date): Promise<SyncResult> {
	const statements: D1PreparedStatement[] = [];
	for (const chunk of chunks(pages, ROWS_PER_STATEMENT)) {
		statements.push(
			db
				.prepare(
					`INSERT INTO pages (page_id, content_type, nb_path, nn_path, en_path)
					SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4 FROM json_each(?1) WHERE true
					ON CONFLICT (page_id) DO UPDATE SET
						content_type = excluded.content_type, nb_path = excluded.nb_path, nn_path = excluded.nn_path, en_path = excluded.en_path
					WHERE content_type IS NOT excluded.content_type OR nb_path IS NOT excluded.nb_path
						OR nn_path IS NOT excluded.nn_path OR en_path IS NOT excluded.en_path`,
				)
				.bind(JSON.stringify(chunk.map((p) => [p.id, p.contentType, p.paths.nb ?? null, p.paths.nn ?? null, p.paths.en ?? null]))),
		);
	}
	const addresses = pages.flatMap((p) => LANGUAGES.flatMap((language) => (p.paths[language] ? [[p.paths[language], p.id, language]] : [])));
	for (const chunk of chunks(addresses, ROWS_PER_STATEMENT)) {
		statements.push(
			db
				.prepare(
					`INSERT INTO page_addresses (path, page_id, language, first_seen)
					SELECT value ->> 0, value ->> 1, value ->> 2, ?2 FROM json_each(?1) WHERE true
					ON CONFLICT (path) DO UPDATE SET page_id = excluded.page_id, language = excluded.language
					WHERE page_id IS NOT excluded.page_id OR language IS NOT excluded.language`,
				)
				.bind(JSON.stringify(chunk), now.toISOString()),
		);
	}
	const results = await db.batch(statements);
	const changed = (from: number, to: number) => results.slice(from, to).reduce((t, r) => t + (r.meta.changes ?? 0), 0);
	const pageStatements = Math.ceil(pages.length / ROWS_PER_STATEMENT);
	const result = {
		pages: pages.length,
		pagesChanged: changed(0, pageStatements),
		addressesChanged: changed(pageStatements, results.length),
	};
	await db
		.prepare('INSERT OR REPLACE INTO cms_syncs (synced_at, pages, pages_changed, addresses_changed) VALUES (?, ?, ?, ?)')
		.bind(now.toISOString(), result.pages, result.pagesChanged, result.addressesChanged)
		.run();
	return result;
}

export async function syncPages(db: D1Database, config: CmsConfig, now: Date): Promise<SyncResult> {
	const pages = await fetchPages(config);
	if (pages.length === 0) throw new Error('The CMS listed no pages');
	return savePages(db, pages, now);
}
