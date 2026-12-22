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

Inside an area, classes are sorted by **what kind of class** they are:

| Location                   | Holds                                                    | Recognised by                          |
|----------------------------|----------------------------------------------------------|----------------------------------------|
| `<Area>Composer.cs`        | All DI and notification registrations for the area       | `: IComposer`                          |
| `<Name>Options.cs`         | Strongly-typed config sections                           | Bound with `Configure<T>()`            |
| `Controllers/`             | HTTP endpoints (public API and Management API)           | `: ControllerBase` / `ManagementApiControllerBase` |
| `Services/`                | Business logic and clients for external systems          | Plain classes, injected through DI     |
| `Models/`                  | DTOs, request/response records                           | Data only, no logic                    |
| `NotificationHandlers/`    | Reactions to Umbraco events (publish, move, startup ...) | `: INotificationHandler<T>`            |
| `Jobs/`                    | Long-running background work                             | `: IHostedService` / `BackgroundService` |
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

## Backoffice users and groups

Users sign in with Microsoft Entra ID, and their app roles decide their user groups. `umbraco-redaktor` gives
`editor`, `umbraco-admin`, `umbraco-beredskapsvakt` and `umbraco-servicedesk` give the group of the same name, and any
other `umbraco-<acronym>` gives the service owner's group `tjenester<Acronym>`. Groups that don't exist are left out,
and a user left with no group is refused, with Umbraco's "unauthorized" sign-in error.

To onboard a service owner, nobody needs to be an administrator in Umbraco:

1. An editor creates the service owner's page in Skjemaoversikt, fills in "Tjenesteeier akronym" with the acronym,
   such as `brg`, and publishes it.
2. The app role `umbraco-brg` is created in Entra ID and given to the service owner's editors. Use only letters and
   digits after `umbraco-`: Umbraco would store any other character in the group's alias differently, so sign-in
   could never find the group.

When the first of them signs in, Umbraco creates the group `tjenesterBrg`, "Tjenester BRG", like the groups made by hand
before: the sections Content and Media, start node the service owner's page, all languages, and the permissions to
edit and publish. It creates no group, and logs why, when:

- the role has other characters than letters and digits, which is an error;
- not exactly one published page has the acronym, which is a warning;
- the page with the acronym is already the start node of a group or a user, which is a warning. A service owner's
  editors can publish any acronym on their own page, and this keeps them from pointing another service owner's group
  at it. They
  can still block another service owner's group by publishing the same acronym, which the warning shows.

Each problem with a role, errors included, is logged once until Umbraco restarts, or until the problem changes. Any
error while creating the group is logged, and the sign-in goes on without the group. Existing groups are never changed, so some keep names
that differ from their page's acronym today, and an existing service owner that gets a second role needs its group
made by an administrator.

Only DevOps should be administrators. Whenever a user joins the Administrators group, through the backoffice or the
role `umbraco-admin`, Umbraco logs an error, which alerts.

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
