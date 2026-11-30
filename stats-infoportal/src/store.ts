import type { DayCounts } from './analytics';

// Rows go in as one JSON parameter per statement, since D1 allows only 100 bound parameters per query.
const ROWS_PER_STATEMENT = 500;
// D1 rejects SQL statements over 100 KB, which also applies when a backup file is restored.
const MAX_BACKUP_STATEMENT_BYTES = 50_000;
const encoder = new TextEncoder();

export async function collectedDays(db: D1Database, from: string): Promise<Set<string>> {
	const { results } = await db
		.prepare('SELECT date FROM collected_days WHERE date >= ?')
		.bind(from)
		.all<{ date: string }>();
	return new Set(results.map((r) => r.date));
}

export async function daysWithoutBackup(db: D1Database): Promise<string[]> {
	const { results } = await db
		.prepare('SELECT date FROM collected_days WHERE backed_up_at IS NULL ORDER BY date')
		.all<{ date: string }>();
	return results.map((r) => r.date);
}

export async function saveDay(db: D1Database, date: string, counts: DayCounts, now: Date): Promise<void> {
	const pages = new Map<string, [number, number, number, number]>();
	for (const p of counts.pages) pages.set(p.path, [p.views, p.visits, 0, 0]);
	for (const p of counts.humanPages) {
		const row = pages.get(p.path) ?? [0, 0, 0, 0];
		row[2] = p.views;
		row[3] = p.visits;
		pages.set(p.path, row);
	}
	const referrers = new Map<string, [number, number]>();
	for (const r of counts.referrers) referrers.set(r.referrerHost, [r.views, 0]);
	for (const r of counts.humanReferrers) {
		const row = referrers.get(r.referrerHost) ?? [0, 0];
		row[1] = r.views;
		referrers.set(r.referrerHost, row);
	}

	const statements: D1PreparedStatement[] = [];
	for (const chunk of chunks([...pages], ROWS_PER_STATEMENT)) {
		statements.push(
			db
				.prepare(
					`INSERT INTO page_views (date, path, views, visits, human_views, human_visits)
					SELECT ?1, value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4 FROM json_each(?2)`,
				)
				.bind(date, JSON.stringify(chunk.map(([path, n]) => [path, ...n]))),
		);
	}
	for (const chunk of chunks([...referrers], ROWS_PER_STATEMENT)) {
		statements.push(
			db
				.prepare(
					`INSERT INTO referrer_views (date, referrer_host, views, human_views)
					SELECT ?1, value ->> 0, value ->> 1, value ->> 2 FROM json_each(?2)`,
				)
				.bind(date, JSON.stringify(chunk.map(([host, n]) => [host, ...n]))),
		);
	}
	statements.push(
		db
			.prepare('INSERT INTO collected_days (date, collected_at, sample_interval) VALUES (?, ?, ?)')
			.bind(date, now.toISOString(), counts.sampleInterval),
	);
	// A batch runs as one transaction, so a day is either stored in full or not at all.
	await db.batch(statements);
}

// One SQL file per day, which `wrangler d1 execute --file` loads back as it is.
export async function backupDay(db: D1Database, bucket: R2Bucket, date: string, now: Date): Promise<void> {
	const key = `days/${date}.sql`;
	// The bucket may lock objects against overwriting, so a file left by an earlier run counts as done.
	if (!(await bucket.head(key))) {
		const [pages, referrers, day] = await db.batch<Record<string, unknown>>([
			db.prepare('SELECT date, path, views, visits, human_views, human_visits FROM page_views WHERE date = ? ORDER BY path').bind(date),
			db.prepare('SELECT date, referrer_host, views, human_views FROM referrer_views WHERE date = ? ORDER BY referrer_host').bind(date),
			db.prepare('SELECT date, collected_at, sample_interval FROM collected_days WHERE date = ?').bind(date),
		]);
		const sql = [
			...insertStatements('page_views', ['date', 'path', 'views', 'visits', 'human_views', 'human_visits'], pages.results),
			...insertStatements('referrer_views', ['date', 'referrer_host', 'views', 'human_views'], referrers.results),
			...insertStatements('collected_days', ['date', 'collected_at', 'sample_interval'], day.results),
		].join('\n');
		await bucket.put(key, `${sql}\n`, { httpMetadata: { contentType: 'application/sql' } });
	}
	await db.prepare('UPDATE collected_days SET backed_up_at = ? WHERE date = ?').bind(now.toISOString(), date).run();
}

function insertStatements(table: string, columns: string[], rows: Record<string, unknown>[]): string[] {
	const statements: string[] = [];
	const head = `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES\n`;
	let values: string[] = [];
	let size = encoder.encode(head).length;
	for (const row of rows) {
		const value = `(${columns.map((c) => sqlLiteral(row[c])).join(', ')})`;
		const valueSize = encoder.encode(value).length + 2;
		if (values.length > 0 && size + valueSize > MAX_BACKUP_STATEMENT_BYTES) {
			statements.push(`${head}${values.join(',\n')};`);
			values = [];
			size = encoder.encode(head).length;
		}
		values.push(value);
		size += valueSize;
	}
	if (values.length > 0) statements.push(`${head}${values.join(',\n')};`);
	return statements;
}

function sqlLiteral(value: unknown): string {
	if (value === null || value === undefined) return 'NULL';
	if (typeof value === 'number') return String(value);
	return `'${String(value).replaceAll("'", "''")}'`;
}

function chunks<T>(items: T[], size: number): T[][] {
	const result: T[][] = [];
	for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
	return result;
}
