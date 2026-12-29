# Astro Infoportal Frontend

The new frontend for Altinn infoportal is built with [Astro](https://astro.build/) and [Rspack](https://www.rspack.dev/).

## Prerequisites
- Node.js (v18 or higher recommended)
- pnpm (`corepack enable` picks up the version pinned in the root `package.json`)

## Development

To start the development server:

This repo is a pnpm workspace (each project keeps its own lockfile, since they are built separately on Cloudflare). Install from the repo root or this folder; scripts can be run from the root or from this folder:

```bash
pnpm install
pnpm dev
```

This will start the Rspack dev build and the Astro development server.

### Using a local Umbraco

By default the frontend fetches content from the AT22 Umbraco (`UMBRACO_API_URL` in `wrangler.jsonc`). To use a locally running Umbraco instead, create `astro-infoportal/.dev.vars`:

```
UMBRACO_API_URL=http://localhost:43450/
```

`.dev.vars` is git-ignored and overrides `vars` from `wrangler.jsonc` during local development only. Restart `pnpm dev` after changing it.

### The banner and the header and footer links

The banner's text is `banner.message` (HTML) in `src/i18n/locales/*.json`, next to the other texts.
`src/Constants/banner.ts` turns the banner on or off and sets its color. The header
and footer links are in `src/Constants/siteLinks.ts`. Change them with a pull request. Pages already in the Cloudflare cache show the old
banner until the cache is purged or expires, which takes up to a day.

## Building for Production

To create a production build and preview it locally:

```bash
pnpm build
pnpm preview
```

## Deploying

Each environment has its own Worker, configured under `env` in `wrangler.jsonc` (`name` and `vars`).

### From GitHub

Deploy from GitHub Actions: open **Deploy Cloudflare Worker**, choose **Run workflow**, pick the branch under "Use
workflow from", the Worker (`astro-infoportal`, `cache-infoportal`, `cms-infoportal`, `snapshot-infoportal` or `stats-infoportal`) and the
environment, and run it. The workflow installs, tests, builds and deploys, and tags the Worker version with the commit.
`tt02` and `prod` are only deployed from `main`. `stats-infoportal` has only `prod`, and its D1 migrations are applied
before it is deployed. `snapshot-infoportal` has only the environments with fallback mode, `at22` and `tt02`.

To add a Worker, add it to the `worker` options and to the `case` in the first step, which says which environments it
has, whether it is built first, whether Wrangler gets `--env` and which D1 database's migrations to apply.

It deploys with the repository secret `CLOUDFLARE_API_TOKEN`, an account API token in Cloudflare, and the repository
variable `CLOUDFLARE_ACCOUNT_ID` (Settings → Secrets and variables → Actions). See `.github/workflows/deploy-worker.yml`.
The same token deploys to every environment, so the `main` check for `tt02` and `prod` guards against mistakes only:
anyone who can push a branch can change it.

`cache-infoportal` calls `astro-infoportal-<env>` through a service binding, so when both change, deploy
`astro-infoportal` first.

### From your own machine

Only when GitHub cannot be used. Deploy with one command from the repo root (or `pnpm run deploy:<env>` from this folder):

```bash
pnpm run frontend:deploy:at22
pnpm run frontend:deploy:at23
pnpm run frontend:deploy:tt02
pnpm run frontend:deploy:prod
```

Do not edit `name` or `vars` at the top of `wrangler.jsonc` to pick an environment. The top level is only used for local development.

What the scripts do:

1. Stop if the working tree has uncommitted changes.
2. For `tt02` and `prod` only: switch to `main` and stop if it is not in sync with `origin/main`. `at22` and `at23` can be deployed from any branch, for example a `test/*` merge branch.
3. Build with `CLOUDFLARE_ENV=<env>`, then run `wrangler deploy --env <env>`.

The environment is chosen when building, not when deploying. The Astro Cloudflare adapter writes the selected environment's config to `dist/server/wrangler.json`, and `wrangler deploy` uses that file. It ignores the `--env` flag, so a `tt02` build deploys to `astro-infoportal-tt02` even with `--env prod`. Always use the scripts, which use the same environment for both steps. A plain `pnpm build` followed by `wrangler deploy` deploys to at22.

If you are not logged in to Cloudflare, Wrangler asks you to log in (`pnpm wrangler login`).

### Cache after a deploy

The deploy does not purge any cache. `cache-infoportal` keeps pages in Cloudflare's edge cache for up to 24 hours (`s-maxage`), so pages that are already cached keep showing the previous version until they expire or Umbraco purges them on publish. Pages that are not cached show the new version right away.

When a deploy changes every page, purge the site from **Settings → Cache Purge** in the Umbraco backoffice of that environment. It purges one section at a time, so Umbraco does not have to rebuild every page at once. Do not use purge everything in Cloudflare: every page would then be rebuilt against Umbraco at the same time, in every environment, as they share the zone.

To check that the new version is running, request a page with a cache buster and look for something you know is new:

```bash
curl -s "https://info.altinn.no/?cb=$RANDOM" | grep -o "something-you-know-is-new"
```

## Contact form

The contact forms (`/hjelp/skriv-til-oss/altinn/` and `/hjelp/skriv-til-oss/bedrift/`, also in nn and en) post to
`/api/contactform/send`. Where `SEND_CONTACT_FORM_VIA_CLOUDFLARE` is `"true"`, Astro sends the email itself with
[Cloudflare Email Service](https://developers.cloudflare.com/email-service/), so the form works when Umbraco is down,
also from the snapshot in fallback mode. Otherwise Astro passes the post on to Umbraco's `ContactForm`, as before.

The support address comes from the `supportEmail` of the `contactFormBlock` in Umbraco. When Astro renders the page, it
encrypts the address into a token in the page (`src/Services/ContactForm/recipientToken.ts`), and the endpoint sends
only to the address in a valid token. So no one can use the endpoint to send to an address of their own, and the address
is not shown in the page. Umbraco purges the contact pages when the `contactFormPage` is published. As with other shared
blocks, editors who change a `contactFormBlock` also publish that page, so the changed address reaches the contact
pages; otherwise it does within the 24 hours a page can stay in the edge cache. While Umbraco can't be reached, a render
uses the contact forms the isolate last read, so the page still shows the form. With the flag on, a page that gets no
contact form from Umbraco fails rather than be cached with a form that can't send.

A token also carries when it was made, and the endpoint sends only within a week of that (`TOKEN_MAX_AGE_MS` in
`src/pages/api/contactform/send.ts`). So after an editor changes a support address, a page saved or cached with the old
address stops sending to it within a week. The age has to cover a page that is a day old in the edge cache, and in
fallback mode a snapshot that is as old as the outage: with a week, the form keeps working from the snapshot through an
outage of about six days. A visitor whose token has expired gets the form's error message, and reloading the page fixes
it. To stop an old address at once, change the key and drop the old one (see below), then purge the contact pages and
take a new snapshot, since the forms in the old snapshot stop working too.

The endpoint checks the fields and the attachment with the same rules as the form. To keep an attack from sending a
flood of email, the environment sends at most 3 emails a minute: `CONTACT_FORM_RATE_LIMITER` in `wrangler.jsonc`, a
Workers [rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) with the
same key for every post, so changing IP addresses does not get past it. Its `"scope": "global"` counts across all
Cloudflare locations. Wrangler accepts it, but Cloudflare's docs don't describe it yet, so check after the first deploy
that the deploy went through; if Cloudflare ignores it, each location counts on its own, and only roughly, so an attack
spread over many countries can get 3 a minute in each. Since a token only sends to a support address in Umbraco, a flood
fills a support mailbox; it can't send to anyone else. The binding's period can only be 10 or 60 seconds, so it can't
count per hour.

A post counts once it has passed the checks of the fields, the attachment and the token, also when Email Service then
fails to send it. When the limit is reached, the form shows its error message, and the Worker logs `email limit
reached`; a minute later, the form sends again. When the limit can't be checked, nothing is sent, and the Worker logs
`failed to check the email limit`. To stop email from Cloudflare at once, set `SEND_CONTACT_FORM_VIA_CLOUDFLARE` to
`"false"` and deploy: the form then goes to Umbraco again.

The `send_email` and `ratelimits` bindings are repeated in each env in `wrangler.jsonc`, since Wrangler does not pass
bindings on to envs. Each environment has a `namespace_id` of its own, so they don't share a count.

### Turn it on in an environment

1. Onboard the sender domain of `noreply@altinn.no` (`FROM_ADDRESS` in `src/pages/api/contactform/send.ts`) to Email
   Service in the Cloudflare account. If it changes, change `allowed_sender_addresses` of `CONTACT_FORM_EMAIL` in
   `wrangler.jsonc` too.
2. Add each support address as a
   [verified destination address](https://developers.cloudflare.com/email-service/configuration/destination-addresses/).
   Mail to verified addresses may be up to 25 MiB, which an attachment of 15 MB needs once it is base64 encoded, and
   does not count toward the daily sending limit.
3. Make a key and store it as a secret:

   ```bash
   openssl rand -base64 32 | pnpm wrangler secret put CONTACT_FORM_TOKEN_KEYS --env at22
   ```

4. Check that the environment runs an Umbraco image built from this change or later: only its cache purge rules purge
   the contact pages when a support address changes, and a cached page sends to the address in its token.
5. Deploy, and wait until the contact pages carry a token. Pages cached before the secret existed have none, so purge
   the six contact page URLs. Where fallback mode can be turned on, take a new snapshot too: the contact pages of an
   older one have no token.
6. Set `SEND_CONTACT_FORM_VIA_CLOUDFLARE` to `"true"` for the environment in `wrangler.jsonc`, deploy, and send a test
   message from each form. Send one with an attachment of close to 15 MB too, and check that it arrives and that the
   Worker's logs show no memory error: an isolate has 128 MB, and the attachment is in memory more than once while the
   email is sent. That is also why an isolate handles one post at a time: a post that comes while another is being
   sent gets the form's error message at once (503, `another post is being sent` in the logs), and the visitor sends
   it again. A post that has run for a minute no longer blocks the next, in case Cloudflare cancelled it, and a body
   that has not arrived after 50 seconds is refused, so it is no longer in memory by then.

To change the key, put the new key first and keep the old one after a comma, `new,old`, for at least 24 hours and
until a new snapshot is current, so pages cached or snapshotted with the old key keep working. Then remove the old key.
A new key that is not a base64 AES key is skipped, and the Worker logs `token key 1 is not a base64 AES key`, so check
the logs before you remove the old key.

Locally, put both `CONTACT_FORM_TOKEN_KEYS` and `SEND_CONTACT_FORM_VIA_CLOUDFLARE="true"` in `.dev.vars`. Then
`astro dev` delivers no email: Wrangler's local simulator logs it instead. Without the flag, the form posts to the
Umbraco in `UMBRACO_API_URL`, at22 by default, which sends the email for real.
