# stats-infoportal

A Cloudflare Worker that keeps daily web statistics for info.altinn.no. Cloudflare only keeps per-page traffic data for
32 days, so every hour this Worker copies each finished day into a D1 database, where it stays, and backs each day up to
R2.

It has no web address. It only runs on its schedule.

## What it stores

| Table | One row per | Columns |
| --- | --- | --- |
| `page_views` | day and page path | `views`, `visits`, `human_views`, `human_visits` |
| `referrer_views` | day and referring site | `views`, `human_views` |
| `collected_days` | day | `collected_at`, `sample_interval`, `backed_up_at` |
| `daily_totals` (a view) | day | sums of `page_views` |

- **Days** are UTC calendar days.
- **A page view** is a successful (200) HTML response to a GET request from a client, as Cloudflare counts them.
- **A visit** is a page view whose referrer is another site, or none. This is Cloudflare's own definition, and the
  closest it has to a number of visits.
- **`human_` columns** leave out what Cloudflare classes as bots (verified bots and its heuristics) and user agents
  that say they are bots, such as our own uptime monitoring (`Blackbox-Exporter`). The zone has no bot score, which
  needs Cloudflare's Enterprise Bot Management, so bots that pass for browsers still count. See `HUMAN_FILTER` in
  `src/analytics.ts`.
- **`referrer_host`** is empty for page views without a referrer, such as typed addresses, bookmarks and most apps.
- **`sample_interval`** says how thinly Cloudflare had sampled the day when it was collected. It keeps 1 in about
  1.5 requests for recent days, and thins this to about 1 in 13 after about three weeks. Days collected that late, as
  the first run does for the oldest days, have reliable totals but rough per-page numbers, and pages with few views
  are missing.

### How it runs

- **Collecting:** at 30 minutes past each hour, it collects the days Cloudflare still has that are not in D1 yet,
  oldest first, at most 5 a run. A day is collected two hours after it ends, once Cloudflare's numbers have settled.
  Each day is written in one transaction, so a day is either complete or absent. The first runs after a deploy fill in
  the whole 32 days within a few hours. After that, each day is collected at 02:30 UTC the night after.
- **Retrying:** if a day fails, the run reports an error in the Worker's logs and the next run tries again. Nothing
  is lost unless it keeps failing until Cloudflare drops the day, after 32 days.
- **Never deleting:** the Worker only adds rows. It never changes or deletes them.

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

## Backups

- **One file per day:** each collected day is written to the R2 bucket `stats-infoportal-backups` as
  `days/<date>.sql`. A file is never overwritten, so a lock on the bucket can keep them from being deleted.
- **Restoring a day:**

  ```sh
  pnpm exec wrangler r2 object get stats-infoportal-backups/days/2026-11-24.sql --remote --file 2026-11-24.sql
  pnpm exec wrangler d1 execute stats-infoportal --remote --file 2026-11-24.sql
  ```

  The files use `INSERT OR REPLACE`, so they can be loaded into a database that still has some of the data. To rebuild
  the whole database, create it, apply the migrations and load every file.
- **Point-in-time restore:** D1's Time Travel can also restore the whole database to any minute in the last 30 days:
  `pnpm exec wrangler d1 time-travel restore stats-infoportal --timestamp <time>`.

## Setting it up

Someone with access to the Digdir Cloudflare account does this once, from this folder, after `pnpm install` and
`pnpm exec wrangler login`.

1. **Create the database**, in Western Europe:

   ```sh
   pnpm exec wrangler d1 create stats-infoportal --location weur
   ```

   Put the `database_id` it prints into `wrangler.jsonc`, in place of the zeros.
2. **Create the tables:**

   ```sh
   pnpm exec wrangler d1 migrations apply stats-infoportal --remote
   ```

3. **Create the backup bucket**, and lock what is in it against deletion:

   ```sh
   pnpm exec wrangler r2 bucket create stats-infoportal-backups --location weur
   pnpm exec wrangler r2 bucket lock add stats-infoportal-backups keep-days days/ --retention-indefinite
   ```

   The lock stops anyone from deleting or overwriting the files. Someone with admin access to R2 can still remove the
   rule itself, so it guards against mistakes rather than against an administrator.
4. **Create an API token** that can only read the analytics of the zone the traffic is logged in:
   - In the dashboard, go to Manage Account → Account API Tokens → Create Token → Create Custom Token. An account
     token keeps working when the person who made it leaves, which a token under My Profile does not.
   - Name it `stats-infoportal`.
   - Permissions: **Zone → Analytics → Read**, and nothing else.
   - Zone Resources: **Include → Specific zone → altinn.info**. Not altinn.no: the traffic to info.altinn.no is logged
     in the altinn.info zone.
   - If you give the token an expiry date, put a reminder in your calendar to renew it. Until it is renewed, collection
     stops, and days older than 32 days can no longer be fetched.
5. **Deploy the Worker, and give it the token:**

   ```sh
   pnpm exec wrangler deploy
   pnpm exec wrangler secret put CLOUDFLARE_ANALYTICS_TOKEN
   ```

   If the schedule fires between these two commands, that run fails, and the next one does the job.
6. **Check that it works**, an hour or two later:
   - Workers & Pages → `stats-infoportal` → Logs should show lines like `Collected 2026-11-03: 6350 pages, 292
     referrers`.
   - `SELECT COUNT(*) FROM collected_days` should count up to about 31 within a few hours.

## Development

```sh
pnpm install
pnpm exec vitest run   # tests, against a local D1 and R2, with the GraphQL API mocked
pnpm exec wrangler types   # after changing wrangler.jsonc
```

To try it against real data without touching Cloudflare's D1 or R2, run it locally with a token that can read the
zone's analytics, and trigger the schedule by hand:

```sh
pnpm exec wrangler d1 migrations apply stats-infoportal --local
CLOUDFLARE_ANALYTICS_TOKEN=<token> pnpm exec wrangler dev --test-scheduled
curl "http://localhost:8787/__scheduled?cron=30+*+*+*+*"
pnpm exec wrangler d1 execute stats-infoportal --local --command "SELECT * FROM daily_totals"
```

A change to the tables goes in a new file in `migrations/`, applied with
`wrangler d1 migrations apply stats-infoportal --remote` before the Worker that needs it is deployed.
