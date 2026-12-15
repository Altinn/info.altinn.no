# stats-infoportal

A Cloudflare Worker that keeps daily web statistics for info.altinn.no. Cloudflare only keeps per-page traffic data for
32 days, so every hour this Worker copies each finished day into a D1 database, where it stays.

It also serves a statistics page at https://statistikk.altinn.no, in Norwegian, for the people Cloudflare Access lets in.

## What it stores

| Table | One row per | Columns |
| --- | --- | --- |
| `page_views` | day and page path | `views`, `visits`, `human_views`, `human_visits` |
| `referrer_views` | day and referring site | `views`, `human_views` |
| `collected_days` | day | `collected_at`, `sample_interval` |
| `daily_totals` (a view) | day | sums of `page_views` |
| `pages` | page in the CMS | `content_type`, `nb_path`, `nn_path`, `en_path`, as at the last sync |
| `page_addresses` | address a page has had | `page_id`, `language`, `first_seen` |
| `cms_syncs` | sync from the CMS | `pages`, `pages_changed`, `addresses_changed` |

- **Days** are UTC calendar days.
- **A page view** is a successful (200) HTML response to a GET request from a client, as Cloudflare counts them.
- **A visit** is a page view whose referrer is another site, or none. This is Cloudflare's own definition, and the
  closest it has to a number of visits. The page calls it *innganger* (entrances), since for a page or a section it is
  how many came into the site there, not how many looked at it.
- **`human_` columns** leave out what Cloudflare classes as bots (verified bots and its heuristics) and user agents
  that say they are bots, such as our own uptime monitoring (`Blackbox-Exporter`). The user agent match is
  case-sensitive, so it lists the usual spellings, such as `bot`, `Bot` and `BOT`; it also drops a few phones whose
  model name contains `bot`, such as Cubot. The zone has no bot score, which
  needs Cloudflare's Enterprise Bot Management, so bots that pass for browsers still count. See `HUMAN_FILTER` in
  `src/analytics.ts`.
- **`path`** always ends in `/`, unless it names a file such as `/robots.txt`. The site serves `/hjelp` and `/hjelp/`
  alike, so both are counted as `/hjelp/`.
- **`referrer_host`** is empty for page views without a referrer, such as typed addresses, bookmarks and most apps.
- **`pages` and `page_addresses`** say which addresses are the same page in bokmål, nynorsk and English, from the
  CMS's Delivery API, so the page can count a page's language versions together. An address is kept after its page
  moves, so earlier page views still find the page.
- **`redirect_lookups`** holds the addresses with page views that no page had, and what the CMS's redirect endpoint
  answered for them. An answer that leads to a page also adds the address to `page_addresses`, as an earlier address
  of that page.
- **`sample_interval`** says how thinly Cloudflare had sampled the day when it was collected. It keeps 1 in about
  1.5 requests for recent days, and thins this to about 1 in 13 after about three weeks. Days collected that late, as
  the first run does for the oldest days, have reliable totals but rough per-page numbers, and pages with few views
  are missing.

### How it runs

- **Collecting:** at 30 minutes past each hour, it collects the days Cloudflare still has that are not in D1 yet,
  oldest first, at most 5 a run. A day is collected two hours after it ends, once Cloudflare's numbers have settled.
  Each day is written in one transaction, so a day is either complete or absent. The first runs after a deploy fill in
  the whole 32 days within a few hours. After that, each day is collected at 02:30 UTC the night after.
- **Syncing pages from the CMS:** at 03:45 UTC, it reads every page under the site's start page from the Delivery
  API at `CMS_API_URL`, once in each of bokmål, nynorsk and English, since the Delivery API lists only the pages
  published in the language asked for. It reads 500 at a time, one request after the other with a pause between them:
  about 15 requests for bokmål, fewer for the others, and never more than 100. It writes only the rows that changed.
  If the CMS fails, the sync is tried again the next night, and the page goes on using what it has. If the Delivery API asks for a key, set it with
  `pnpm exec wrangler secret put CMS_API_KEY`.
  To run the sync at another time, for example to watch it, add a cron trigger in the dashboard (Workers & Pages →
  `stats-infoportal` → Settings → Trigger events). Any schedule but the hourly one runs the sync, and the next deploy
  removes the extra trigger again.
- **Looking up old addresses:** after the sync, it asks the CMS where the addresses with page views in the last 40
  days that no page has lead now, as the frontend does before serving a page (`/api/redirect` at `CMS_API_URL`). This
  catches pages that moved or were replaced before the sync first saw them: the CMS knows where their old addresses
  lead from Skybrud Redirects, "Enkel adresse" and Umbraco's own record of moved pages. If the answer is an address of
  a page, the old address counts under that page from then on, for every day. It asks about at most 100 addresses a
  night, the most viewed first, one after the other with a pause between them: the first nights after a deploy catch
  up on a few hundred, and after that a handful are new each night. An address is asked about again each week until
  four weeks after it was first answered, or first asked if it never was, so a redirect that is added late or
  corrected is picked up; after that, the answer stands. If the CMS gives the address to a page itself, the CMS
  decides. If the CMS fails on an address, the address waits until it is due again a week later, as if the CMS had
  given no answer, and keeps what an earlier answer found; the others are still asked. After three failures in a row,
  the CMS is taken to be down, and the rest wait for the next night. The lookups run even if the sync failed, from the
  addresses D1 already has, and either failing shows as an error in the Worker's logs.
- **Retrying:** if a day fails, the run reports an error in the Worker's logs and the next run tries again. Nothing
  is lost unless it keeps failing until Cloudflare drops the day, after 32 days.
- **Never deleting:** the Worker never deletes rows. It only changes `pages` and the page an address points to, when
  the CMS has changed or a redirect is corrected within its four weeks. A page removed from the CMS stays in `pages`,
  so its earlier page views still count under its bokmål address.

### Looking at the data

In the Cloudflare dashboard, go to Storage & Databases → D1 → `stats-infoportal` → Console, or use Wrangler:

```sh
pnpm exec wrangler d1 execute stats-infoportal --remote --command "SELECT * FROM daily_totals ORDER BY date DESC LIMIT 14"
```

```sql
-- The most viewed pages last month, without bots
SELECT path, SUM(human_views) AS views FROM page_views
WHERE date BETWEEN '2026-11-01' AND '2026-11-30'
GROUP BY path ORDER BY views DESC LIMIT 50;

-- Page views from search engines and AI assistants, per day
SELECT date, referrer_host, human_views FROM referrer_views
WHERE referrer_host IN ('www.google.com', 'www.bing.com', 'chatgpt.com', 'copilot.microsoft.com', 'gemini.google.com')
ORDER BY date, referrer_host;
```

## The statistics page

The page has three parts, with a menu at the top. The menu takes the period and the bots choice along from one part
to the next.

**Sider** (`/`) shows, for a period, with or without bots, and for one language or all of them:

- the totals, compared with the period just before when there are numbers for it;
- page views and visits per day, with the days collected late shaded as approximate;
- the sections of the site and their pages, one level at a time from the top down: a section has all its pages added
  up, and choosing a section or a page shows its development per day, in the same place, with a trail back up;
- the most viewed pages, with a search; choosing one shows it among the sections.

With all languages, a page's nynorsk and English versions are counted under its bokmål address, by `page_addresses`,
and the sections follow the bokmål structure. A page that is not published in nynorsk or English is still served
under `/nn/` or `/en/` followed by its bokmål address, with the bokmål text, since the frontend drops the prefix for an
address the CMS does not know. Those addresses count under the bokmål page too, unless the CMS gives the address to a
page of its own. An old address the CMS redirects to a page counts under that page, as described under "Looking up old
addresses". Other addresses the CMS does not know, such as mistyped addresses or contact forms that are pages in the
frontend only, stay under their own; at the top level, the ones under `/nn/` and `/en/` are shown as two rows of their own,
which open as a section, with a link to that language's own pages. The search finds a page by any of the addresses
counted under it, so `/en/help` finds the bokmål page its English version belongs to. With one language, only
addresses starting with `/nn/`, `/en/` or neither count, without merging.

**Trafikkilder** (`/trafikkilder`) shows, for a period, with or without bots and for all categories or one, where the
page views came from: grouped as search engines, AI assistants, Altinn and ID-porten, direct, and others; each
category's share or number per day over time, or per week for periods over two months; and the sites in each. The referrers are stored without the page they led to, so this part has no language filter.
Links from one page on info.altinn.no to another are no way in, so they are left out and given as a number of their
own. The CSV has them in a category of their own.

**Om tallene** (`/om-tallene`) explains the numbers.

Every chart has a table under it, and every list can be downloaded as CSV with semicolons, which Excel with Norwegian
settings opens in columns. The filters are kept in the address, so a link shows the same view.

The files are in `public/`: plain HTML, CSS and JavaScript. `common.js` has what the parts share. The page uses
[Designsystemet](https://designsystemet.no), with its default theme, like the frontend: its components are its CSS
classes on plain HTML, and its script adds their behaviour, such as linking a label to its field.
`scripts/copy-designsystemet.mjs` copies its CSS, theme and script from `node_modules` into `public/designsystemet/`,
which Git ignores. Wrangler runs it before `wrangler dev` and `wrangler deploy` (`build` in `wrangler.jsonc`), so
`pnpm install` is all that is needed first. The font, Inter, comes from Altinn's CDN, which the Content Security Policy
allows for that alone. `app.css` lays out the page with Designsystemet's tokens, and has the charts' own colours, since
the theme has too few that are not for status. The data comes from `/api/coverage`,
`/api/daily`, `/api/sections`, `/api/has-parts`, `/api/pages`, `/api/referrers` and `/api/referrers/daily` (see `src/api.ts`), which take `from` and `to` as
`YYYY-MM-DD`, and `format=csv` for the download. `/api/has-parts` tells whether a section has anything but its own page, without summing it. `/api/referrers` and `/api/referrers/daily`, its sums per day and category, also take
`category`.

### Who gets in

Cloudflare Access sits in front of the address and asks people to log in with their Digdir account (Microsoft Entra
ID), and lets in the addresses its policy lists. The Worker checks the token Access adds to each request as well (`src/access.ts`):

- **Not set up yet:** while `ACCESS_TEAM_DOMAIN` or `ACCESS_AUD` in `wrangler.jsonc` is empty, it answers 503 to
  everyone.
- **No token:** it answers 401, and 403 for one that is forged, expired or for another Access application. So the page
  stays closed even if it is reached in a way Access does not cover.
- **Locally:** `LOCAL_DEV=true` in `.dev.vars` turns the check off, and only for `localhost`.

To give someone access, or take it away, change the Access policy. Nothing in the Worker changes.

## Backups

- **Time Travel:** D1 keeps every change for 30 days, and can restore the whole database to any minute in that time:

  ```sh
  pnpm exec wrangler d1 time-travel restore stats-infoportal --timestamp 2026-12-01T12:00:00Z
  ```

  This covers mistakes found within 30 days. It does not cover deleting the database, which loses everything older than
  Cloudflare's 32 days for good. So only the few people who manage the Workers should be able to edit D1.
- **A copy outside D1:** `pnpm exec wrangler d1 export stats-infoportal --remote --output stats.sql` writes the whole
  database to a file, which `wrangler d1 execute --file` loads into a new database.

## Setting it up

Someone with access to the Digdir Cloudflare account does this once, from this folder, after `pnpm install` and
`pnpm exec wrangler login`.

1. **Create the database**, in Western Europe:

   ```sh
   pnpm exec wrangler d1 create stats-infoportal --location weur
   ```

   Put the `database_id` it prints into `wrangler.jsonc`, in place of the one there.
2. **Create the tables:**

   ```sh
   pnpm exec wrangler d1 migrations apply stats-infoportal --remote
   ```

3. **Create an API token** that can only read the analytics of the zone the traffic is logged in:
   - In the dashboard, go to Manage Account → Account API Tokens → Create Token → Create Custom Token. An account
     token keeps working when the person who made it leaves, which a token under My Profile does not.
   - Name it `stats-infoportal`.
   - Permissions: **Zone → Analytics → Read**, and nothing else.
   - Zone Resources: **Include → Specific zone → altinn.info**. Not altinn.no: the traffic to info.altinn.no is logged
     in the altinn.info zone.
   - If you give the token an expiry date, put a reminder in your calendar to renew it. Until it is renewed, collection
     stops, and days older than 32 days can no longer be fetched.
4. **Deploy the Worker, and give it the token:**

   ```sh
   pnpm exec wrangler deploy
   pnpm exec wrangler secret put CLOUDFLARE_ANALYTICS_TOKEN
   ```

   If the schedule fires between these two commands, that run fails, and the next one does the job.
5. **Check that it works**, an hour or two later:
   - Workers & Pages → `stats-infoportal` → Logs should show lines like `Collected 2026-11-03: 6350 pages, 292
     referrers`.
   - `SELECT COUNT(*) FROM collected_days` should count up to about 31 within a few hours.

### Opening the page

Do this in the Cloudflare dashboard, under **Zero Trust**, which already has Microsoft Entra ID set up as a login
method. Cloudflare moves these menus now and then, so the names may differ a little.

1. **Check the Entra login:** Integrations → Identity providers → Microsoft Entra ID → **Test**. It should say "Your
   connection works!" and show the email address you logged in with, which is the form the policy below needs.
2. **Add the application:** Access controls → Applications → **Create new application** → **Self-hosted and
   private**. If `Statistikk` is already there, use it instead, with `statistikk.altinn.no` as its public hostname.
   It was first made for `stats.altinn.info` and has since been renamed and moved, which keeps its AUD tag, the one
   `wrangler.jsonc` has. A new application gets a new AUD tag, and the page refuses everyone with 403 until
   `ACCESS_AUD` has it.
   - Name, if asked: `Statistikk`.
   - **Add public hostname**: subdomain `statistikk`, domain `altinn.no`, path empty.
   - Access policies: create a new one, `Utvalgte personer`, with action **Allow** and an **Include** rule on
     **Emails**, listing the addresses of the people who should get in.
   - Login methods: **Microsoft Entra ID** only, and **Apply instant authentication** if it is offered.
   - Session duration: 24 hours. Leave Additional settings as they are, and select **Create**.
3. **Copy two values:**
   - the **Application Audience (AUD) Tag**: Applications → **Edit** on `Statistikk` → Additional settings;
   - the team domain, `https://<team name>.cloudflareaccess.com`, with the team name from Zero Trust → Settings.

   Neither is a secret. Put them in `wrangler.jsonc` as `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN`.
4. **Deploy**, after updating the database:

   ```sh
   pnpm exec wrangler d1 migrations apply stats-infoportal --remote
   pnpm exec wrangler deploy
   ```

   The deploy connects `statistikk.altinn.no` to the Worker, as a custom domain in the altinn.no zone, and creates its DNS record.
5. **Check it:** open https://statistikk.altinn.no in a private window. It goes to Microsoft's login, and then to the
   page. Someone not on the list is stopped by Cloudflare after logging in. If you get 403 after logging in, the
   Worker's logs say why, such as `Refused an Access token: ERR_JWT_CLAIM_VALIDATION_FAILED (aud)` for an AUD tag
   that is not the application's.

If Digdir's Entra setup only lets assigned users through ("Assignment required"), a colleague may be stopped at
Microsoft's login instead. IT then gives them access to the Cloudflare app in Entra.

## Updating it

Deploy from GitHub Actions: run **Deploy Cloudflare Worker** from `main`, with the Worker `stats-infoportal` and the
environment `prod`. It applies new migrations and then deploys the Worker.

From your own machine, apply new migrations before deploying the Worker that needs them. Applying them again does
nothing:

```sh
pnpm exec wrangler d1 migrations apply stats-infoportal --remote
pnpm exec wrangler deploy
```

## Development

```sh
pnpm install
pnpm exec vitest run   # tests, against a local D1, with the GraphQL API mocked
pnpm run cf-typegen   # after changing wrangler.jsonc
```

To try a change against real data without deploying, run it locally with a token that can read the zone's
analytics, fill the local D1 by triggering the schedule by hand, and open http://localhost:8787:

```sh
pnpm exec wrangler d1 migrations apply stats-infoportal --local
pnpm exec wrangler dev --test-scheduled --local-upstream localhost:8787 \
  --var LOCAL_DEV:true --var CLOUDFLARE_ANALYTICS_TOKEN:<token>
curl "http://localhost:8787/__scheduled?cron=30+*+*+*+*"   # five days a call; seven calls fetch all 31
curl "http://localhost:8787/__scheduled?cron=45+3+*+*+*"   # the pages from the CMS
```

Production's Delivery API cannot be reached from outside Cloudflare, so for a local run, point it at a test
environment with `--var CMS_API_URL:https://infoportal.at22.dis-core.altinn.cloud/`. Its pages and addresses are not
quite production's, so some page views will not find their page.

`--local-upstream` keeps the request on localhost instead of the custom domain, which is what lets `LOCAL_DEV` skip the
login. The local D1 lives in `.wrangler/` and stays between runs, so the `curl` is only needed once. Edits to
`public/` show on reload.

A change to the tables goes in a new file in `migrations/`, applied with
`wrangler d1 migrations apply stats-infoportal --remote` before the Worker that needs it is deployed.
