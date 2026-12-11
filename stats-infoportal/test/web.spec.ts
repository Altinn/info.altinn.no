import { applyD1Migrations, env } from 'cloudflare:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { referrerCategory } from '../src/referrers';

const TEAM = 'https://digdir-test.cloudflareaccess.com';
const AUD = 'test-audience';
const accessEnv = () => ({ ...env, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD });
const unconfigured = () => ({ ...env, ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' });

let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let jwks: { keys: object[] };

async function token(claims: { aud?: string; iss?: string; exp?: string } = {}) {
	return new SignJWT({ email: 'someone@digdir.no' })
		.setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
		.setIssuer(claims.iss ?? TEAM)
		.setAudience(claims.aud ?? AUD)
		.setIssuedAt()
		.setExpirationTime(claims.exp ?? '5m')
		.sign(keys.privateKey);
}

async function get(path: string, options: { jwt?: string; env?: Env; host?: string; method?: string } = {}) {
	const headers = new Headers();
	if (options.jwt) headers.set('Cf-Access-Jwt-Assertion', options.jwt);
	const request = new Request(`https://${options.host ?? 'statistikk.altinn.no'}${path}`, { headers, method: options.method ?? 'GET' });
	return worker.fetch(request as Request<unknown, IncomingRequestCfProperties>, options.env ?? accessEnv());
}
const authed = async (path: string) => get(path, { jwt: await token() });

beforeAll(async () => {
	await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
	keys = await generateKeyPair('RS256');
	jwks = { keys: [{ ...(await exportJWK(keys.publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' }] };
});

beforeEach(async () => {
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
		const url = input instanceof Request ? input.url : String(input);
		if (url === `${TEAM}/cdn-cgi/access/certs`) return Response.json(jwks);
		return new Response('unexpected request', { status: 500 });
	});
	await env.DB.batch(['page_views', 'referrer_views', 'collected_days', 'pages', 'page_addresses'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
	await env.DB.batch([
		env.DB.prepare(`INSERT INTO collected_days VALUES ('2026-11-01', 'x', 13.2), ('2026-11-02', 'x', 1.5), ('2026-11-04', 'x', 1.4)`),
		env.DB.prepare(
			`INSERT INTO page_views VALUES
			('2026-11-01', '/', 100, 90, 60, 55),
			('2026-11-01', '/hjelp/', 10, 9, 10, 9),
			('2026-11-02', '/', 200, 180, 120, 110),
			('2026-11-02', '/skjemaoversikt/a/', 30, 25, 5, 4),
			('2026-11-04', '/hjelp/', 7, 6, 7, 6)`,
		),
		env.DB.prepare(
			`INSERT INTO referrer_views VALUES
			('2026-11-01', '', 50, 10), ('2026-11-01', 'www.google.com', 40, 39),
			('2026-11-02', 'chatgpt.com', 3, 3), ('2026-11-02', 'www.google.com', 60, 58), ('2026-11-02', 'login.idporten.no', 9, 9)`,
		),
	]);
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('access', () => {
	it('is closed to everyone until Cloudflare Access is configured', async () => {
		const response = await get('/', { env: unconfigured(), jwt: await token() });
		expect(response.status).toBe(503);
		expect(await response.text()).toContain('ikke satt opp');
	});

	it('takes the team domain with a trailing slash, and treats one that is not a URL as not configured', async () => {
		expect((await get('/', { env: { ...accessEnv(), ACCESS_TEAM_DOMAIN: `${TEAM}/` }, jwt: await token() })).status).toBe(200);
		expect((await get('/', { env: { ...accessEnv(), ACCESS_TEAM_DOMAIN: 'shiny-mouse' }, jwt: await token() })).status).toBe(503);
	});

	it('refuses requests that did not come through Cloudflare Access', async () => {
		expect((await get('/')).status).toBe(401);
		expect((await get('/api/coverage')).status).toBe(401);
		expect((await get('/app.js')).status).toBe(401);
	});

	it('refuses tokens that are forged, for another application or expired', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const otherKeys = await generateKeyPair('RS256');
		const forged = await new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'test-key' }).setIssuer(TEAM).setAudience(AUD).setExpirationTime('5m').sign(otherKeys.privateKey);
		expect((await get('/', { jwt: forged })).status).toBe(403);
		expect((await get('/', { jwt: await token({ aud: 'another-app' }) })).status).toBe(403);
		expect(warn).toHaveBeenLastCalledWith('Refused an Access token: ERR_JWT_CLAIM_VALIDATION_FAILED (aud)');
		expect((await get('/', { jwt: await token({ iss: 'https://other.cloudflareaccess.com' }) })).status).toBe(403);
		expect((await get('/', { jwt: await token({ exp: '-1m' }) })).status).toBe(403);
		expect((await get('/', { jwt: 'not-a-jwt' })).status).toBe(403);
	});

	it('serves the page and the API with a valid token', async () => {
		const page = await authed('/');
		expect(page.status).toBe(200);
		expect(await page.text()).toContain('Besøksstatistikk for info.altinn.no');
		expect((await authed('/api/coverage')).status).toBe(200);
	});

	it('serves each part of the page at its address in the menu, only with a valid token', async () => {
		for (const [path, heading] of [
			['/', '<h1 class="ds-heading" data-size="lg">Sider</h1>'],
			['/trafikkilder', '<h1 class="ds-heading" data-size="lg">Trafikkilder</h1>'],
			['/om-tallene', '<h1 class="ds-heading" data-size="lg">Om tallene</h1>'],
		]) {
			const page = await authed(path);
			expect(page.status).toBe(200);
			expect(page.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
			const html = await page.text();
			expect(html).toContain(heading);
			expect(html).toContain(`<a href="${path}" aria-current="page">`);
			for (const file of ['/designsystemet/designsystemet.css', '/designsystemet/theme.css', '/designsystemet/designsystemet.js']) {
				expect(html).toContain(`"${file}"`);
			}
			expect((await get(path)).status).toBe(401);
		}
		expect((await authed('/common.js')).status).toBe(200);
		expect((await authed('/trafikkilder.js')).status).toBe(200);
	});

	it('skips the check for local development, but only on localhost', async () => {
		const local = { ...unconfigured(), LOCAL_DEV: 'true' };
		expect((await get('/', { env: local, host: 'localhost:8787' })).status).toBe(200);
		expect((await get('/', { env: local })).status).toBe(503);
		expect((await get('/', { env: { ...local, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD } })).status).toBe(401);
	});

	it('sends security headers, also on refusals', async () => {
		for (const response of [await get('/'), await authed('/')]) {
			expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
			expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
		}
	});

	it('only answers GET and HEAD', async () => {
		expect((await get('/api/coverage', { jwt: await token(), method: 'POST' })).status).toBe(405);
	});
});

describe('api', () => {
	it('tells which days there are numbers for', async () => {
		expect(await (await authed('/api/coverage')).json()).toEqual({
			first: '2026-11-01',
			last: '2026-11-04',
			days: 3,
			lastApproximate: '2026-11-01',
		});
	});

	it('sums the days collected in the period, and marks the approximate ones', async () => {
		const body = await (await authed('/api/daily?from=2026-11-01&to=2026-11-03')).json();
		expect(body).toEqual({
			from: '2026-11-01',
			to: '2026-11-03',
			rows: [
				{ date: '2026-11-01', views: 110, visits: 99, human_views: 70, human_visits: 64, approximate: 1 },
				{ date: '2026-11-02', views: 230, visits: 205, human_views: 125, human_visits: 114, approximate: 0 },
			],
		});
	});

	it('gives one page per day, with 0 on days it had no views', async () => {
		const body = await (await authed('/api/daily?from=2026-11-01&to=2026-11-04&path=%2Fhjelp%2F')).json<{ rows: object[] }>();
		expect(body.rows).toEqual([
			{ date: '2026-11-01', views: 10, visits: 9, human_views: 10, human_visits: 9, approximate: 1 },
			{ date: '2026-11-02', views: 0, visits: 0, human_views: 0, human_visits: 0, approximate: 0 },
			{ date: '2026-11-04', views: 7, visits: 6, human_views: 7, human_visits: 6, approximate: 0 },
		]);
	});

	it('ranks pages by views without bots, or with them', async () => {
		const human = await (await authed('/api/pages?from=2026-11-01&to=2026-11-04')).json<{ total: number; rows: { path: string }[] }>();
		expect(human.total).toBe(3);
		expect(human.rows.map((r) => r.path)).toEqual(['/', '/hjelp/', '/skjemaoversikt/a/']);
		expect(human.rows[0]).toEqual({ path: '/', views: 300, visits: 270, human_views: 180, human_visits: 165 });

		const all = await (await authed('/api/pages?from=2026-11-01&to=2026-11-04&sort=all')).json<{ rows: { path: string }[] }>();
		expect(all.rows.map((r) => r.path)).toEqual(['/', '/skjemaoversikt/a/', '/hjelp/']);
	});

	it('searches page addresses without regard to case, and limits the list', async () => {
		const found = await (await authed('/api/pages?from=2026-11-01&to=2026-11-04&q=SKJEMA')).json<{ total: number; rows: object[] }>();
		expect(found.total).toBe(1);
		const limited = await (await authed('/api/pages?from=2026-11-01&to=2026-11-04&limit=1')).json<{ total: number; rows: object[] }>();
		expect(limited.rows).toHaveLength(1);
		expect(limited.total).toBe(3);
		expect((await (await authed('/api/pages?from=2026-11-01&to=2026-11-04&limit=')).json<{ rows: object[] }>()).rows).toHaveLength(3);
		for (const limit of ['-1', '0', '1.5', 'abc']) {
			expect((await authed(`/api/pages?from=2026-11-01&to=2026-11-04&limit=${limit}`)).status).toBe(400);
		}
	});

	it('answers 500 with the security headers when something fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const broken = {
			prepare() {
				throw new Error('D1 is down');
			},
		} as unknown as D1Database;
		const response = await get('/api/coverage', { jwt: await token(), env: { ...accessEnv(), DB: broken } });
		expect(response.status).toBe(500);
		expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
		expect(await response.text()).not.toContain('D1 is down');
	});

	it('sums referrers over the period and puts each in a category', async () => {
		const body = await (await authed('/api/referrers?from=2026-11-01&to=2026-11-02')).json<{ rows: object[] }>();
		expect(body.rows).toEqual([
			{ host: 'www.google.com', views: 100, human_views: 97, category: 'search' },
			{ host: '', views: 50, human_views: 10, category: 'direct' },
			{ host: 'login.idporten.no', views: 9, human_views: 9, category: 'altinn' },
			{ host: 'chatgpt.com', views: 3, human_views: 3, category: 'ai' },
		]);
	});

	it('puts links from the site itself in a category of their own', async () => {
		await env.DB.prepare(`INSERT INTO referrer_views VALUES ('2026-11-02', 'info.altinn.no', 20, 18)`).run();
		const response = await authed('/api/referrers?from=2026-11-02&to=2026-11-02');
		const body = await response.json<{ rows: { host: string; category: string }[] }>();
		expect(body.rows.find((r) => r.host === 'info.altinn.no')?.category).toBe('internal');
		const csv = await (await authed('/api/referrers?from=2026-11-02&to=2026-11-02&format=csv')).text();
		expect(csv).toContain('info.altinn.no;Lenke på nettstedet selv;18;20');
	});

	it('sums the referrers per day and category', async () => {
		const body = await (await authed('/api/referrers/daily?from=2026-11-01&to=2026-11-04')).json<{ rows: object[] }>();
		expect(body.rows).toEqual([
			{ date: '2026-11-01', approximate: 1, category: 'direct', views: 50, human_views: 10 },
			{ date: '2026-11-01', approximate: 1, category: 'search', views: 40, human_views: 39 },
			{ date: '2026-11-02', approximate: 0, category: 'ai', views: 3, human_views: 3 },
			{ date: '2026-11-02', approximate: 0, category: 'altinn', views: 9, human_views: 9 },
			{ date: '2026-11-02', approximate: 0, category: 'search', views: 60, human_views: 58 },
		]);
		await env.DB.prepare(
			`INSERT INTO referrer_views VALUES ('2026-11-02', 'www.brreg.no', 4, 4), ('2026-11-02', 'info.altinn.no', 20, 18)`,
		).run();
		const moreResponse = await authed('/api/referrers/daily?from=2026-11-02&to=2026-11-02');
		const more = await moreResponse.json<{ rows: { category: string; views: number }[] }>();
		expect(more.rows.map((r) => [r.category, r.views])).toEqual([
			['ai', 3],
			['altinn', 9],
			['internal', 20],
			['other', 4],
			['search', 60],
		]);
		const csv = await (await authed('/api/referrers/daily?from=2026-11-01&to=2026-11-02&category=search&format=csv')).text();
		expect(csv.trim().split('\r\n')).toEqual([
			'Dato;Kategori;Sidevisninger uten roboter;Sidevisninger alle;Anslått',
			'2026-11-01;Søkemotor;39;40;ja',
			'2026-11-02;Søkemotor;58;60;nei',
		]);
		expect((await authed('/api/referrers/daily?from=2026-11-01&to=2026-11-02&category=x')).status).toBe(400);
	});

	it('gives the referrers of one category, and refuses an unknown one', async () => {
		const searchResponse = await authed('/api/referrers?from=2026-11-01&to=2026-11-02&category=search');
		const search = await searchResponse.json<{ rows: { host: string }[] }>();
		expect(search.rows.map((r) => r.host)).toEqual(['www.google.com']);
		const response = await authed('/api/referrers?from=2026-11-01&to=2026-11-02&category=ai&format=csv');
		expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="henvisninger_2026-11-01_2026-11-02_ai.csv"');
		expect((await response.text()).trim().split('\r\n')).toHaveLength(2);
		expect((await authed('/api/referrers?from=2026-11-01&to=2026-11-02&category=toString')).status).toBe(400);
	});

	describe('sections', () => {
		beforeEach(async () => {
			await env.DB.prepare(
				`INSERT INTO page_views VALUES
				('2026-11-02', '/starte-og-drive/', 8, 6, 8, 6),
				('2026-11-02', '/starte-og-drive/starte/', 20, 15, 18, 14),
				('2026-11-02', '/starte-og-drive/starte/as/', 5, 4, 5, 4),
				('2026-11-04', '/starte-og-drive/starte/enk/', 3, 3, 1, 1),
				('2026-11-02', '/starte-og-drive/arbeidsforhold/', 40, 30, 2, 2),
				('2026-11-02', '/starte-og-drive-x/', 100, 100, 100, 100),
				('2026-11-02', '/starte-og-drive0/', 100, 100, 100, 100)`,
			).run();
		});

		it('sums each part one level down, and tells subsections from single pages', async () => {
			const body = await (await authed('/api/sections?from=2026-11-01&to=2026-11-04&prefix=%2Fstarte-og-drive%2F')).json();
			expect(body).toEqual({
				from: '2026-11-01',
				to: '2026-11-04',
				prefix: '/starte-og-drive/',
				rows: [
					{ path: '/starte-og-drive/starte/', views: 28, visits: 22, human_views: 24, human_visits: 19, pages: 3, section: 1 },
					{ path: '/starte-og-drive/', views: 8, visits: 6, human_views: 8, human_visits: 6, pages: 1, section: 0 },
					{ path: '/starte-og-drive/arbeidsforhold/', views: 40, visits: 30, human_views: 2, human_visits: 2, pages: 1, section: 0 },
				],
			});
		});

		it('ranks by views with bots when asked, and starts at the top of the site', async () => {
			const withBots = await (await authed('/api/sections?from=2026-11-02&to=2026-11-02&prefix=%2Fstarte-og-drive%2F&sort=all')).json<{ rows: { path: string }[] }>();
			expect(withBots.rows.map((r) => r.path)).toEqual(['/starte-og-drive/arbeidsforhold/', '/starte-og-drive/starte/', '/starte-og-drive/']);

			const top = await (await authed('/api/sections?from=2026-11-01&to=2026-11-04')).json<{ rows: { path: string; pages: number; section: number }[] }>();
			expect(top.rows.map((r) => [r.path, r.pages, r.section])).toEqual([
				['/', 1, 0],
				['/starte-og-drive-x/', 1, 0],
				['/starte-og-drive0/', 1, 0],
				['/starte-og-drive/', 5, 1],
				['/hjelp/', 1, 0],
				['/skjemaoversikt/', 1, 1],
			]);
		});

		it('gives a section per day, with all its pages added up', async () => {
			const body = await (await authed('/api/daily?from=2026-11-02&to=2026-11-04&section=%2Fstarte-og-drive%2Fstarte%2F')).json<{ rows: object[] }>();
			expect(body.rows).toEqual([
				{ date: '2026-11-02', views: 25, visits: 19, human_views: 23, human_visits: 18, approximate: 0 },
				{ date: '2026-11-04', views: 3, visits: 3, human_views: 1, human_visits: 1, approximate: 0 },
			]);
		});

		it('rejects sections that are not a path ending in a slash', async () => {
			for (const prefix of ['starte-og-drive/', '/starte-og-drive', '']) {
				expect((await authed(`/api/sections?from=2026-11-01&to=2026-11-04&prefix=${encodeURIComponent(prefix)}`)).status).toBe(400);
			}
			expect((await authed('/api/daily?from=2026-11-01&to=2026-11-04&path=%2F&section=%2F')).status).toBe(400);
		});

		it('exports the section as CSV', async () => {
			const text = await (await authed('/api/sections?from=2026-11-01&to=2026-11-04&prefix=%2Fstarte-og-drive%2F&format=csv')).text();
			expect(text.split('\r\n')[1]).toBe('/starte-og-drive/starte/;seksjon;3;24;19;28;22');
		});
	});

	describe('languages', () => {
		beforeEach(async () => {
			await env.DB.batch([
				env.DB.prepare(
					`INSERT INTO pages VALUES ('login', 'helpPage', '/hjelp/logg-inn/', '/nn/hjelp/logg-inn/', '/en/help/log-in/'),
					('english-only', 'newsArticlePage', NULL, NULL, '/en/news/x/')`,
				),
				env.DB.prepare(
					`INSERT INTO page_addresses VALUES ('/hjelp/logg-inn/', 'login', 'nb', 'x'), ('/nn/hjelp/logg-inn/', 'login', 'nn', 'x'),
					('/en/help/log-in/', 'login', 'en', 'x'), ('/hjelp/gammel-innlogging/', 'login', 'nb', 'x'), ('/en/news/x/', 'english-only', 'en', 'x')`,
				),
				env.DB.prepare(
					`INSERT INTO page_views VALUES
					('2026-11-02', '/hjelp/logg-inn/', 10, 9, 10, 9),
					('2026-11-02', '/nn/hjelp/logg-inn/', 4, 4, 4, 4),
					('2026-11-04', '/en/help/log-in/', 3, 3, 2, 2),
					('2026-11-01', '/hjelp/gammel-innlogging/', 6, 6, 6, 6),
					('2026-11-02', '/nn/hjelp/ukjend/', 2, 2, 2, 2),
					('2026-11-02', '/en/news/x/', 1, 1, 1, 1)`,
				),
			]);
		});
		const paths = async (query: string) =>
			(await (await authed(`/api/pages?from=2026-11-01&to=2026-11-04&${query}`)).json<{ rows: { path: string; human_views: number }[] }>()).rows
				.filter((r) => /hjelp|help|news/.test(r.path))
				.map((r) => [r.path, r.human_views]);

		it('counts every language version and earlier address of a page under its bokmål address', async () => {
			expect(await paths('')).toEqual([
				['/hjelp/logg-inn/', 22],
				['/hjelp/', 17],
				['/nn/hjelp/ukjend/', 2],
				['/en/news/x/', 1],
			]);
			const sections = await (await authed('/api/sections?from=2026-11-01&to=2026-11-04&prefix=%2Fhjelp%2F')).json<{ rows: { path: string; human_views: number }[] }>();
			expect(sections.rows.map((r) => [r.path, r.human_views])).toEqual([
				['/hjelp/logg-inn/', 22],
				['/hjelp/', 17],
			]);
			const page = await (await authed('/api/daily?from=2026-11-01&to=2026-11-04&path=%2Fhjelp%2Flogg-inn%2F')).json<{ rows: { date: string; human_views: number }[] }>();
			expect(page.rows.map((r) => [r.date, r.human_views])).toEqual([
				['2026-11-01', 6],
				['2026-11-02', 14],
				['2026-11-04', 2],
			]);
		});

		it('finds a page under all languages by any of its addresses', async () => {
			expect(await paths('q=%2Fen%2Fhelp')).toEqual([['/hjelp/logg-inn/', 22]]);
			expect(await paths('q=GAMMEL')).toEqual([['/hjelp/logg-inn/', 22]]);
			expect(await paths('q=logg-inn')).toEqual([['/hjelp/logg-inn/', 22]]);
		});

		it('charts a section or an address under all languages from the addresses that count toward it', async () => {
			const daily = async (query: string) => {
				const response = await authed(`/api/daily?from=2026-11-01&to=2026-11-04&${query}`);
				const body = await response.json<{ rows: { date: string; human_views: number }[] }>();
				return body.rows.map((r) => [r.date, r.human_views]);
			};
			expect(await daily('section=%2Fnn%2F')).toEqual([
				['2026-11-01', 0],
				['2026-11-02', 2],
				['2026-11-04', 0],
			]);
			expect(await daily('section=%2Fhjelp%2F')).toEqual([
				['2026-11-01', 16],
				['2026-11-02', 14],
				['2026-11-04', 9],
			]);
			expect(await daily('path=%2Fnn%2Fhjelp%2Fukjend%2F')).toEqual([
				['2026-11-01', 0],
				['2026-11-02', 2],
				['2026-11-04', 0],
			]);
			// An earlier address of a page counts under the page's bokmål address, not its own.
			expect((await daily('path=%2Fhjelp%2Fgammel-innlogging%2F')).every(([, views]) => views === 0)).toBe(true);
		});

		describe('a page only in bokmål, served under /nn/ and /en/', () => {
			beforeEach(async () => {
				await env.DB.batch([
					env.DB.prepare(
						`INSERT INTO pages VALUES ('form', 'schemaPage', '/hjelp/skjema/', NULL, NULL), ('news', 'newsArticlePage', '/news/x/', NULL, NULL)`,
					),
					env.DB.prepare(
						`INSERT INTO page_addresses VALUES ('/hjelp/skjema/', 'form', 'nb', 'x'), ('/skjema-gammel/', 'form', 'nb', 'x'), ('/news/x/', 'news', 'nb', 'x')`,
					),
					env.DB.prepare(
						`INSERT INTO page_views VALUES
						('2026-11-01', '/nn/skjema-gammel/', 2, 2, 2, 2),
						('2026-11-02', '/hjelp/skjema/', 1, 1, 1, 1),
						('2026-11-02', '/nn/hjelp/skjema/', 3, 3, 3, 3),
						('2026-11-04', '/en/hjelp/skjema/', 5, 5, 5, 5),
						('2026-11-04', '/en/hjelp/gammel-innlogging/', 7, 7, 7, 7),
						('2026-11-04', '/nn/en/help/log-in/', 8, 8, 8, 8)`,
					),
				]);
			});

			it('counts those addresses under the bokmål page, unless the CMS gives them to a page of their own', async () => {
				expect(await paths('')).toEqual([
					['/hjelp/logg-inn/', 22 + 7],
					['/hjelp/', 17],
					['/hjelp/skjema/', 11],
					['/nn/en/help/log-in/', 8],
					['/nn/hjelp/ukjend/', 2],
					['/en/news/x/', 1],
				]);
				expect(await paths('q=%2Fen%2Fhjelp%2Fskjema')).toEqual([['/hjelp/skjema/', 11]]);
			});

			it('charts the page and its section with them, and leaves them out of what is not linked', async () => {
				const daily = async (query: string) =>
					(await (await authed(`/api/daily?from=2026-11-01&to=2026-11-04&${query}`)).json<{ rows: { human_views: number }[] }>()).rows.map(
						(r) => r.human_views,
					);
				expect(await daily('path=%2Fhjelp%2Fskjema%2F')).toEqual([2, 4, 5]);
				expect(await daily('path=%2Fhjelp%2Flogg-inn%2F')).toEqual([6, 14, 2 + 7]);
				// The page moved into the section from an address outside it.
				expect(await daily('section=%2Fhjelp%2F')).toEqual([16 + 2, 18, 9 + 5 + 7]);
				expect(await daily('section=%2Fen%2F')).toEqual([0, 1, 0]);
				expect(await daily('section=%2Fnn%2F')).toEqual([0, 2, 8]);
				const top = await (await authed('/api/sections?from=2026-11-01&to=2026-11-04')).json<{ rows: { path: string; human_views: number }[] }>();
				expect(top.rows.filter((r) => ['/nn/', '/en/'].includes(r.path)).map((r) => [r.path, r.human_views])).toEqual([
					['/nn/', 10],
					['/en/', 1],
				]);
			});

			it('tells whether a section has more than its own page, as the sections list does', async () => {
				// Only views under /nn/ in front of the bokmål address give /news/ a part.
				await env.DB.prepare(`INSERT INTO page_views VALUES ('2026-11-02', '/nn/news/x/', 1, 1, 1, 1)`).run();
				const prefixes = ['/', '/hjelp/', '/hjelp/logg-inn/', '/hjelp/skjema/', '/news/', '/nn/', '/nn/hjelp/', '/en/', '/en/hjelp/', '/skjema-gammel/'];
				const checked = [];
				for (const lang of ['alle', 'nb', 'nn', 'en']) {
					for (const [from, to] of [['2026-11-01', '2026-11-04'], ['2026-11-01', '2026-11-01'], ['2026-11-03', '2026-11-03']]) {
						for (const prefix of prefixes) {
							const query = `from=${from}&to=${to}&lang=${lang}&prefix=${encodeURIComponent(prefix)}`;
							const { rows } = await (await authed(`/api/sections?${query}`)).json<{ rows: { path: string }[] }>();
							const { hasParts } = await (await authed(`/api/has-parts?${query}`)).json<{ hasParts: boolean }>();
							expect([lang, from, to, prefix, hasParts]).toEqual([lang, from, to, prefix, rows.some((r) => r.path !== prefix)]);
							checked.push(hasParts);
						}
					}
				}
				expect(checked).toContain(true);
				expect(checked).toContain(false);
				const has = async (lang: string, prefix: string) =>
					(await (await authed(`/api/has-parts?from=2026-11-01&to=2026-11-04&lang=${lang}&prefix=${encodeURIComponent(prefix)}`)).json<{ hasParts: boolean }>())
						.hasParts;
				expect(await has('alle', '/news/')).toBe(true);
				expect(await has('alle', '/hjelp/logg-inn/')).toBe(false);
				expect(await has('alle', '/')).toBe(true);
				expect((await authed('/api/has-parts?from=2026-11-01&to=2026-11-04&prefix=hjelp')).status).toBe(400);
			});

			it('still counts them as nynorsk or English when one language is chosen', async () => {
				expect(await paths('lang=en')).toEqual([
					['/en/hjelp/gammel-innlogging/', 7],
					['/en/hjelp/skjema/', 5],
					['/en/help/log-in/', 2],
					['/en/news/x/', 1],
				]);
			});
		});

		it('shows one language by the start of the address, without merging', async () => {
			expect(await paths('lang=nn')).toEqual([
				['/nn/hjelp/logg-inn/', 4],
				['/nn/hjelp/ukjend/', 2],
			]);
			expect(await paths('lang=en')).toEqual([
				['/en/help/log-in/', 2],
				['/en/news/x/', 1],
			]);
			expect(await paths('lang=nb')).toEqual([
				['/hjelp/', 17],
				['/hjelp/logg-inn/', 10],
				['/hjelp/gammel-innlogging/', 6],
			]);
		});

		it('gives the daily totals for one language, and for all of them unchanged', async () => {
			const daily = async (query: string) =>
				(await (await authed(`/api/daily?from=2026-11-02&to=2026-11-02${query}`)).json<{ rows: { human_views: number }[] }>()).rows[0].human_views;
			expect(await daily('&lang=nn')).toBe(6);
			expect(await daily('&lang=en')).toBe(1);
			expect(await daily('&lang=nb')).toBe(5 + 120 + 10);
			expect(await daily('')).toBe(5 + 120 + 10 + 6 + 1);
			expect((await authed('/api/daily?from=2026-11-02&to=2026-11-02&lang=se')).status).toBe(400);
		});
	});

	it('exports CSV that Excel with Norwegian settings opens in columns', async () => {
		const response = await authed('/api/daily?from=2026-11-01&to=2026-11-04&format=csv');
		expect(response.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
		expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="sidevisninger-per-dag_2026-11-01_2026-11-04.csv"');
		const bytes = new Uint8Array(await response.arrayBuffer());
		expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
		const lines = new TextDecoder().decode(bytes.slice(3)).split('\r\n');
		expect(lines[0]).toBe('Dato;Sidevisninger uten roboter;Innganger uten roboter;Sidevisninger alle;Innganger alle;Anslått');
		expect(lines[1]).toBe('2026-11-01;70;64;110;99;ja');
	});

	it('quotes CSV cells that would break the columns or be read as formulas', async () => {
		await env.DB.prepare(`INSERT INTO page_views VALUES ('2026-11-02', '/a;b"c', 1, 1, 1, 1), ('2026-11-02', '=HYPERLINK("x")', 1, 1, 1, 1)`).run();
		const text = await (await authed('/api/pages?from=2026-11-02&to=2026-11-02&format=csv')).text();
		expect(text).toContain('"/a;b""c";1;1;1;1');
		expect(text).toContain(`"'=HYPERLINK(""x"")";1;1;1;1`);
	});

	it('rejects periods that are not valid dates', async () => {
		for (const query of ['', '?from=2026-11-01', '?from=2026-13-01&to=2026-11-02', '?from=2026-11-05&to=2026-11-01', "?from=2026-11-01'&to=2026-11-02"]) {
			expect((await authed(`/api/daily${query}`)).status).toBe(400);
		}
	});

	it('answers 404 for unknown API paths', async () => {
		expect((await authed('/api/nothing')).status).toBe(404);
	});
});

describe('referrerCategory', () => {
	it.each([
		['', 'direct'],
		['www.google.com', 'search'],
		['www.google.no', 'search'],
		['no.search.yahoo.com', 'search'],
		['www.bing.com', 'search'],
		['com.google.android.googlequicksearchbox', 'search'],
		['search.brave.com', 'search'],
		['yandex.com', 'search'],
		['www.yandex.no', 'search'],
		['com.google.android.gm', 'other'],
		['chatgpt.com', 'ai'],
		['gemini.google.com', 'ai'],
		['www.perplexity.ai', 'ai'],
		['login.idporten.no', 'altinn'],
		['af.altinn.no', 'altinn'],
		['info.altinn.no', 'internal'],
		['altinn.no', 'altinn'],
		['www.brreg.no', 'other'],
		['notgoogle.com', 'other'],
		['google.com.evil.example', 'other'],
	])('%s is %s', (host, category) => {
		expect(referrerCategory(host, 'info.altinn.no')).toBe(category);
	});
});
