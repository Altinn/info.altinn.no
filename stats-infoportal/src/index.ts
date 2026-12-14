import { checkAccess } from './access';
import { addDays, fetchDay } from './analytics';
import { handleApi } from './api';
import { syncPages } from './cms';
import { lookUpRedirects } from './redirects';
import { collectedDays, saveDay } from './store';

// How long Cloudflare keeps httpRequestsAdaptiveGroups for the zone (its notOlderThan setting).
const RETENTION_MS = 2_764_800_000;
// Leave room for the run itself, so the oldest day is still there when its queries arrive.
const RETENTION_MARGIN_MS = 3_600_000;
// Cloudflare's analytics lag behind the traffic, so a day is left until its data has settled.
const SETTLE_MS = 2 * 3_600_000;
// Keeps the first run, which fills in the whole retention period, well within a Worker's limits.
// The hourly schedule fetches the rest within a few hours.
const MAX_DAYS_PER_RUN = 5;

// Must match the hourly schedule in wrangler.jsonc. Any other schedule syncs from the CMS, so a one-off schedule
// added in the dashboard can run the sync at a chosen time.
const COLLECT_CRON = '30 * * * *';

const SECURITY_HEADERS = {
	// Altinn's CDN serves Inter, the font of Designsystemet's theme.
	'Content-Security-Policy':
		"default-src 'self'; style-src 'self' https://altinncdn.no; font-src https://altinncdn.no; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'no-referrer',
};

export default {
	async fetch(request, env) {
		let response: Response;
		try {
			response = await serve(request, env);
		} catch (error) {
			console.error(error);
			response = new Response('Noe gikk galt. Prøv igjen litt senere.', {
				status: 500,
				headers: { 'Content-Type': 'text/plain; charset=utf-8' },
			});
		}
		return withHeaders(response, SECURITY_HEADERS);
	},
	async scheduled(controller, env) {
		const now = new Date(controller.scheduledTime);
		if (controller.cron === COLLECT_CRON) {
			await run(env, now);
		} else {
			await syncFromCms(env, now);
		}
	},
} satisfies ExportedHandler<Env>;

async function serve(request: Request, env: Env): Promise<Response> {
	const access = await checkAccess(request, env);
	if (!access.ok) {
		return new Response(access.reason, { status: access.status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
	}
	if (request.method !== 'GET' && request.method !== 'HEAD') {
		return new Response('Metoden er ikke tillatt', { status: 405, headers: { Allow: 'GET, HEAD' } });
	}
	if (new URL(request.url).pathname.startsWith('/api/')) return handleApi(request, env);
	return env.ASSETS.fetch(request);
}

function withHeaders(response: Response, headers: Record<string, string>): Response {
	const copy = new Response(response.body, response);
	for (const [name, value] of Object.entries(headers)) copy.headers.set(name, value);
	return copy;
}

export async function run(env: Env, now: Date): Promise<void> {
	const config = { token: env.CLOUDFLARE_ANALYTICS_TOKEN, zoneId: env.ANALYTICS_ZONE_ID, host: env.ANALYTICS_HOST };
	const errors: unknown[] = [];

	const days = collectableDays(now);
	const collected = days.length > 0 ? await collectedDays(env.DB, days[0]) : new Set<string>();
	const missing = days.filter((d) => !collected.has(d)).slice(0, MAX_DAYS_PER_RUN);
	for (const date of missing) {
		try {
			const counts = await fetchDay(config, date);
			await saveDay(env.DB, date, counts, now);
			console.log(`Collected ${date}: ${counts.pages.length} pages, ${counts.referrers.length} referrers`);
		} catch (error) {
			errors.push(new Error(`Could not collect ${date}`, { cause: error }));
		}
	}

	if (errors.length > 0) {
		for (const error of errors) console.error(error);
		throw new AggregateError(errors, `${errors.length} day(s) failed`);
	}
}

// The lookups only need the addresses already in D1, so they run even when the sync fails. They come after it, so
// they don't ask about the addresses of pages the sync is about to add.
export async function syncFromCms(env: Env, now: Date): Promise<void> {
	const errors: unknown[] = [];
	try {
		const result = await syncPages(env.DB, { url: env.CMS_API_URL, apiKey: env.CMS_API_KEY }, now);
		console.log(`Synced ${result.pages} pages from the CMS: ${result.pagesChanged} pages and ${result.addressesChanged} addresses changed`);
	} catch (error) {
		errors.push(new Error('Could not sync the pages from the CMS', { cause: error }));
	}
	try {
		const lookups = await lookUpRedirects(env.DB, { url: env.CMS_API_URL, host: env.ANALYTICS_HOST }, now);
		console.log(`Asked the CMS where ${lookups.asked} unknown addresses lead: ${lookups.linked} linked to a page`);
	} catch (error) {
		errors.push(error);
	}

	if (errors.length > 0) {
		for (const error of errors) console.error(error);
		throw new AggregateError(errors, `${errors.length} of the CMS jobs failed`);
	}
}

// UTC days, oldest first, from the oldest Cloudflare still has to the last one that has settled.
export function collectableDays(now: Date): string[] {
	const oldestStart = new Date(now.getTime() - RETENTION_MS + RETENTION_MARGIN_MS);
	let date = oldestStart.toISOString().slice(0, 10);
	if (`${date}T00:00:00.000Z` < oldestStart.toISOString()) date = addDays(date, 1);

	const days: string[] = [];
	while (new Date(`${addDays(date, 1)}T00:00:00Z`).getTime() + SETTLE_MS <= now.getTime()) {
		days.push(date);
		date = addDays(date, 1);
	}
	return days;
}
