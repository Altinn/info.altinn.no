# Umbraco Infoportal Backend

This is the Umbraco CMS backend for the Altinn infoportal, built with .NET.

## Prerequisites
- [.NET SDK](https://dotnet.microsoft.com/download)

## Development

To run the application locally from this folder:

```bash
cd umbraco-infoportal
dotnet add package SQLitePCLRaw.bundle_e_sqlite3
dotnet restore
dotnet build
dotnet run
```

Alternatively, if you are using an IDE like Visual Studio or VS Code, you can use the built-in run configuration (`launchSettings.json`).

Once running, navigate to the default port indicated in your console output to view the site, or append `/umbraco` to access the Umbraco CMS backoffice.

## Project structure

The code is organised by **functional area**: one folder per feature, holding everything that feature needs. To find the code for a feature, open its folder.

| Area                   | What it does                                                                 |
|------------------------|------------------------------------------------------------------------------|
| `Hosting/`             | Key Vault, Kestrel, reverse proxy headers and BackOfficeHost override         |
| `Telemetry/`           | OpenTelemetry tracing                                                        |
| `MediaStorage/`        | Media files and image cache in Azure Blob Storage                            |
| `Authentication/`      | Microsoft Entra ID login to the backoffice, service owner user groups, alert on new administrators |
| `Search/`              | Elasticsearch indexing on publish, full reindex, search queries              |
| `CachePurge/`          | Purges Cloudflare cache for affected URLs when content changes               |
| `PropertyConversions/` | Turns stored property values (rich text, block lists) into the JSON Astro gets |
| `ContentFilters/`      | Delivery API filters, e.g. `?filter=industry:...`                            |
| `Preview/`             | Preview URLs to the Astro frontend, shown in an iframe in the backoffice     |
| `Siteimprove/`         | Siteimprove Content Assistant in the document editor, for user groups with its permission |
| `Redirects/`           | `/api/redirect`, used by Astro to resolve redirects and moved pages          |
| `ContactForm/`         | `/api/contactform`, sends contact forms by email, rate limited               |
| `MaintenanceBanner/`   | Maintenance message shown in the backoffice header                           |
| `ArticleExport/`       | Backoffice export of articles to Word                                        |
| `FormChanges/`         | Backoffice dashboard of changes in the form catalogue                        |
| `MetaImport/`          | Import of form metadata                                                      |
| `OperationalMessages/` | Backoffice dashboard "Ny driftsmelding": creates, publishes and puts a driftsmelding on the start page |
| `EditorGuides/`        | Guides for editors, written in Umbraco and read on the dashboard "Veiledninger" and from the help menu (?) |
| `AlphabeticalSorting/` | Nightly job that keeps the children of the nodes `SortingRules` matches, such as the folders of "Delte blokker" and the form catalogue, in alphabetical order. Administrators can also run it from the dashboard "Alphabetical Sorting" under Settings, even when `AlphabeticalSorting:Enabled` turns the nightly run off |

Inside an area, classes are sorted by **what kind of class** they are:

| Location                   | Holds                                                    | Recognised by                          |
|----------------------------|----------------------------------------------------------|----------------------------------------|
| `<Area>Composer.cs`        | All DI and notification registrations for the area       | `: IComposer`                          |
| `<Name>Options.cs`         | Strongly-typed config sections                           | Bound with `Configure<T>()`            |
| `Controllers/`             | HTTP endpoints (public API and Management API)           | `: ControllerBase` / `ManagementApiControllerBase` |
| `Services/`                | Business logic and clients for external systems          | Plain classes, injected through DI     |
| `Models/`                  | DTOs, request/response records                           | Data only, no logic                    |
| `NotificationHandlers/`    | Reactions to Umbraco events (publish, move, startup ...) | `: INotificationHandler<T>`            |
| `Jobs/`                    | Long-running background work, and scheduled jobs that run on one server | `: IHostedService` / `BackgroundService` / `IDistributedBackgroundJob` |
| `PropertyValueConverters/` | Delivery API property converters                         | `: IPropertyValueConverter`            |
| `Filters/`                 | Delivery API query filters and index fields              | `: IFilterHandler, IContentIndexHandler` |
| `Resources/`               | Embedded files (word lists, ...)                         | `<EmbeddedResource>` in the csproj     |

Rules:

- **Registrations go in the area's composer.** Umbraco finds and runs every `IComposer` automatically.
  `Program.cs` only holds what must run before Umbraco starts.
- **The namespace matches the folder**, e.g. `Infoportal.Cms.Search.Services`.
- **One public type per file**, and the file is named after the type.
- **External integrations are ordinary services in the area that uses them.** There are no separate adapter projects.
- **Backoffice UI for an area lives in `App_Plugins/<Area>/`**, e.g. `App_Plugins/Search/`.
- **Tests mirror the folders:** `umbraco-infoportal.Tests/<Area>/...`.

To add a new area, create the folder, add an `<Area>Composer.cs` if it registers anything, and put classes in the subfolders above.

### Database migrations

There are currently no custom database migrations. Each environment's `umbracoKeyValue` table still has the row
`Umbraco.Core.Upgrader.State+Infoportal = normalize-legacy-block-udis-20260813`, left by a one-off repair for the
Umbraco 18 upgrade that has since been removed (see [PR 688](https://github.com/Altinn/info.altinn.no/pull/688)). If you add a migration plan, either give it a different
name than `Infoportal`, or start it with `From("normalize-legacy-block-udis-20260813")`. A plan named `Infoportal`
that starts from an empty state can't resolve that stored state, and startup migrations fail in every environment.

## Database
The project utilizes a local SQLite database by default, housed within the `umbraco/Data/` directory.

To work against real content instead, copy an environment's database to your machine and run
Umbraco against it — see [scripts/db/README.md](../scripts/db/README.md). That writes
`appsettings.Local.json`, which is loaded automatically in Development and takes precedence
over the SQLite default.

## Elasticsearch (Search)

Search is powered by Elasticsearch. For local development, run Elasticsearch in Docker:

```
docker run -d --name elasticsearch -p 9200:9200 -e "discovery.type=single-node" -e "xpack.security.enabled=false" docker.elastic.co/elasticsearch/elasticsearch:9.0.1
```

After starting Umbraco, trigger a full reindex to populate the search index. The endpoint is part of the Umbraco Management API and requires a backoffice admin user (bearer JWT):

```
POST http://localhost:43450/umbraco/management/api/v1/search/reindex
GET  http://localhost:43450/umbraco/management/api/v1/search/reindex/status
```

The reindex builds new versioned indices (`infoportal-<guid>-nb` etc.) while search keeps using the current ones, then atomically points the `infoportal-nb`/`-nn`/`-en` aliases at the new indices and deletes the old ones. Publishes made during the reindex are written to both.

Visible under the "Search" group in `/umbraco/swagger`. To call from Postman, copy the `Authorization: Bearer ...` header from a logged-in backoffice session (DevTools → Network → any management API request).

## Cache purge

On publish, unpublish, move, sort and trash, `CachePurge/` purges the pages the change affects from the Cloudflare
cache, under this environment's host only, as the zone is shared between the environments. When a change affects more
than `Cloudflare:AffectedUrlThreshold` addresses, it purges them a batch at a time.

A move, which can break links on any page, and a published page without an address or a rule purge the whole site section
by section: a step of at most `Cloudflare:FullPurgeMaxPagesPerStep` pages every `Cloudflare:FullPurgeStepIntervalSeconds`
seconds, so Umbraco does not have to rebuild every page at once. The pages that changed are purged right away. Admins
start the same purge from **Settings → Cache Purge** in the backoffice, for instance after a deploy that changes every
page, such as a new banner. The steps are kept in memory, so a restart drops what is left, and those pages expire from
the cache within 24 hours instead.

A page whose section is split over several steps, such as the start page, is purged by its exact address. Its copies with
a query string, such as `/?utm_source=x`, expire within 24 hours.

To see the purge requests locally without Cloudflare, run `tools/MockCloudflare` and set `Cloudflare:ApiHost` to
`localhost:5099`, with any `ZoneId` and `ApiToken`, and the site address that "Shared blocks and the cache" describes.

## Editor guides

Guides and routine descriptions for editors are content in Umbraco, under a root node of the document type
`editorGuideFolder` ("Redaktørveiledninger"). Each guide (`editorGuide`) has an audience, and the backoffice shows a
user the published guides for their user groups, on the dashboard "Veiledninger" and in a panel that "Veiledninger" in
the help menu (?) opens on the right. Like Umbraco AI Copilot's panel, it pushes the backoffice aside instead of covering
it, so editors can read a guide while they edit a page. With Copilot open too, the guides move to the left of it. The
panel is as wide as the room beside the backoffice's minimum width, up to 640 px, and at least 360 px. Editors can drag
its left edge, or use the arrow keys on it, to make it narrower or wider, and the browser keeps their width. The panel
pushes the backoffice aside as far as its minimum width allows, and covers the page with the rest. Wide tables scroll
on their own:

| Audience             | User groups                                       |
|----------------------|---------------------------------------------------|
| Tjenestekatalogen    | Every group whose alias starts with `tjenester` (Tjenester_*) |
| Interne redaktører   | `editor` (Editors)                                |
| Both                 | `admin` (Administrators)                          |

The guides are read through `/umbraco/management/api/v1/editor-guides`, so users read them whatever their start
nodes are. They are kept out of the Delivery API (`DeliveryApi:DisallowedContentTypeAliases`), search and Cloudflare
cache purging. They have no page on the site, so the Preview plugin's "Forhåndsvisning" view and "Lagre og forhåndsvis"
are hidden on them, with the condition `Infoportal.Condition.IsNotEditorGuide`. A guide has a "Forhåndsvisning" view of
its own instead, which shows it as the dashboard and the panel do, from what is in the editor, saved or not. Its body is
sent to `/umbraco/management/api/v1/editor-guides/preview`, which resolves its links and images as for the published
guides. As a guide never has a URL, Umbraco
would warn on every publish that it has none, so `Umbraco:CMS:Content:ShowUnroutableContentWarnings` is off. That
turns the warning off for all content, including pages whose URL collides with another page's.

A guide can show a table of contents, with the toggle "Vis innholdsfortegnelse". The backoffice builds it from the
guide's H2 and H3 headings, with each H3 under the H2 before it, and gives the headings ids from their text. As the
guide is in a shadow root and Umbraco's router handles every link click that reaches the window, the reader follows
the table of contents' links itself.

## Removed pages and the cache

When a page is deleted or unpublished, `CachePurge/` purges its addresses, those of the pages below it, and the pages
that the rules in `AffectedUrlResolver` say list them. The addresses are looked up before the change (`RemovedUrls`),
since a removed page has none.

What can't be looked up is left to expire within 24 hours, and never purges the whole site. This is a deliberate choice.
It applies to pages that link to a page of a type without a rule, to the pages below one that is deleted for good
without the recycle bin, such as with its document type, and to a lookup that fails, which is logged.

A section with more than `Cloudflare:AffectedUrlThreshold` addresses is purged by the prefixes of its addresses, as
looking up every page would keep the editor waiting. Pages elsewhere that list a page in it may then expire instead.

## Pages that come back and the cache

When a page, or a language of it, is published without having been on the site, `CachePurge/` purges the pages that list
it, also when nothing on it has changed (`ReturnedUrls`). The pages below it come back with it, so the pages that list
those are purged too. Below a page restored from the recycle bin, each page only comes back when it is published itself. In a section with more than `Cloudflare:AffectedUrlThreshold` addresses, the rest of the section is
purged a step at a time instead, and pages elsewhere that list a page in it may expire within 24 hours.

## Shared blocks and the cache

Pages show the content of the blocks under "Delte blokker" that are picked on them. When editors change such a block,
they also publish the pages that use it, which purges those pages from the Cloudflare cache, also when the page itself
has no changes. This is a deliberate choice, so `CachePurge/` has no rules for blocks, and a change to one does not look
for the pages that use it. Pages that are not published can show the old block until they expire from the cache, within
24 hours. Publishing a page also purges its `/nn/` and `/en/` addresses when it has no version of its own there,
since the site shows the bokmål version at them.

A change to a shared block therefore purges nothing, whether the block is published, unpublished, sorted, deleted, or
moved within "Delte blokker". The site shows no page at a block's own address, so nothing goes stale there. Editors who
unpublish or delete a block also publish the pages that used it, which can otherwise show it for up to 24 hours. Moving
a block out of "Delte blokker", or into it from elsewhere, still purges the whole site.

Don't judge what a change purges from a local run without a site address. No content has a URL then, so nothing is
purged, where an environment with a site address purges the page or the whole site. Set these to give local content
URLs, and open the backoffice at `http://cms.local.altinn.localhost:43450/umbraco`. Nothing is sent to Cloudflare
without `ZoneId` and `ApiToken`:

```
Umbraco__CMS__Global__UseHttps=false
Umbraco__CMS__Security__BackOfficeHost=http://cms.local.altinn.localhost:43450
Cloudflare__SiteBaseUrls__local=https://local.example
```
