# Guidelines for info.altinn.no

These apply to everyone who changes this repository, people and coding agents alike. How to install, run and deploy
each part is in its README; read the README of a part before you change it.

## The parts

| Folder | What it is | Stack |
| --- | --- | --- |
| `astro-infoportal` | The frontend | Astro and React on Cloudflare Workers |
| `cache-infoportal` | Edge cache in front of the frontend | Cloudflare Worker |
| `cms-infoportal` | Proxy in front of Umbraco, which keeps the Delivery API private | Cloudflare Worker |
| `snapshot-infoportal` | Copy of the site in R2, served when Azure or Umbraco is down | Cloudflare Worker and Workflow |
| `umbraco-infoportal` | The CMS and its Delivery API | Umbraco on .NET 10 |
| `umbraco-infoportal.Tests` | Tests for the CMS | xUnit |
| `infrastructure` | Azure and Elastic Cloud | Terraform |
| `agents` | Coding agent definitions | agentctl |

The pnpm projects form a workspace, but each keeps its own lockfile because Cloudflare builds them separately. Run
`pnpm install` in the folder of the project you change.

## Before you open a pull request

No CI runs the tests, so run them yourself for each part your change touches, and say in the pull request what you
ran and what it gave:

| Part | Run |
| --- | --- |
| `astro-infoportal` | `pnpm install`, `pnpm exec biome check <changed files>`, `pnpm test`, `pnpm build` |
| `cache-infoportal`, `cms-infoportal` | `pnpm install`, `pnpm exec vitest run` (`pnpm test` starts watch mode) |
| `snapshot-infoportal` | `pnpm install`, `pnpm exec vitest run`, `pnpm typecheck` |
| `umbraco-infoportal` | `dotnet build`, then `dotnet test` in `umbraco-infoportal.Tests` |

- Biome already reports many errors on `main`. Check the files you change, and fix only what you introduce.
- On a machine where ASP.NET has no data protection key yet, the first `dotnet test` run fails
  `Other_token_errors_are_not_retried_and_log_exactly_one_error`, because it sees the warning ASP.NET logs when it
  creates the key. Run it again before you look into it.
- When a change can be seen, in a page or in the backoffice, add screenshots to the pull request: before and after
  when the difference matters, and at phone width too when the layout changes. Show test content only.
- **A coding agent has its change reviewed before it opens the pull request,** and before it pushes fixes to an open
  one. The reviewers are agents that have not seen its work, such as subagents or new sessions, and follow
  [REVIEW.md](REVIEW.md). The agent checks each finding, fixes what holds, and repeats with fresh reviewers until a
  review of the whole change leaves no Important finding and no Question that holds. The pull request says how many
  rounds ran, what was fixed, and what was declined and why.
  [`agents/fullstack-dev/skills/independent-review`](agents/fullstack-dev/skills/independent-review/SKILL.md)
  describes how.

## Code style

- **Formatting follows the tools.** `astro-infoportal` uses Biome (2 spaces, double quotes). The Workers follow their
  `.editorconfig` (tabs, LF). Don't reformat code you don't otherwise change.
- **Keep nesting shallow.** Within a function or method, nest blocks (`if`, loops, `try`, `switch`, callbacks and
  lambdas) at most three levels deep. Return early instead of wrapping the rest of a function in a condition, and move
  an inner block into a function whose name says what it does.
- **In TSX, nesting of elements is fine; logic inside markup is what to keep shallow.** Work out values and
  conditions before `return`, so the markup reads as a template. When a `map` callback or a conditional block grows
  beyond a few lines, give it a name: a component when it is a distinct part of the page, often in the same file,
  or a function otherwise. Don't move markup into a component only to reduce its depth.
- **Make the top level read as a summary.** Someone who reads only the exported functions of a module, or the public
  methods of a class, should understand what it does. Keep those short, and leave the details to well-named private
  functions below them. Choose names that explain the code, so it needs few comments.
- These three are guidelines for code you write or change. Don't restructure code you don't otherwise touch.
- **Comment only what the code cannot say:** a reason that is not obvious, a constraint or a workaround, in a line or
  two. Don't describe what the code does.
- **Don't refer to issues or pull requests in code or tests.** That belongs in the commit message and the pull
  request. The exception is a workaround that should go once a specific issue is fixed.

### Umbraco

The code is organised by functional area, as the [Umbraco README](umbraco-infoportal/README.md#project-structure)
describes. In short:

- One folder per feature, with `Controllers/`, `Services/`, `Models/`, `NotificationHandlers/` and so on inside it.
- DI and notification registrations go in the area's `<Area>Composer.cs`. `Program.cs` holds only what must run before
  Umbraco starts.
- The namespace matches the folder, and each file holds one public type named after the file.
- External integrations are ordinary services in the area that uses them.
- Backoffice UI for an area lives in `App_Plugins/<Area>/`.
- Tests mirror the folders, in `umbraco-infoportal.Tests/<Area>/`.
- A new migration plan must not be named `Infoportal` unless it starts from
  `normalize-legacy-block-udis-20260813`. The README says why.

### Astro

- Tests sit next to the code they test, as `*.test.ts` or `*.test.tsx`, and run with Vitest.
- Keep test files out of `src/pages`: Astro treats every file there as a route, and the Worker then fails to deploy.

### Frontend UI

- **Use `@altinn/altinn-components` as much as you can.** It builds on Designsystemet and gives pages the look of the
  rest of Altinn. Don't use components it tags `@experimental` or `@deprecated`.
- **When it has no fitting component, use Designsystemet:** its `Ds*` re-export in altinn-components, which is adapted
  to Altinn, or else `@digdir/designsystemet-react`.
- **Follow a Designsystemet pattern when one fits the task,** such as for error messages, required fields or button
  placement. Don't make up a UI pattern: when neither library documents one that fits, ask before you build it.
- **Style custom components and basic UI with Designsystemet's CSS:**
  - unnamed color variables, such as `--ds-color-text-default` or `--ds-color-surface-hover`, which follow the nearest
    `data-color`, rather than named ones, such as `--ds-color-neutral-text-default`, or colors of your own;
  - `data-color` to change a color, rather than other variables;
  - its CSS classes and helpers, such as `ds-sr-only` and `ds-focus`, rather than your own.
- **Keep accessibility in mind.** Read a component's Accessibility page before you use it, and keep semantic HTML,
  keyboard use, labels and focus working.

Where to look things up:

- **altinn-components:** the [Storybook](https://altinn.github.io/altinn-components) shows each component and its
  variants. It is built from the library's `main`, so it can be ahead of the version in `package.json`. The props of
  the installed version are in `node_modules/@altinn/altinn-components/dist/types/lib/components/<Name>/`, and its
  stories in the [repository](https://github.com/Altinn/altinn-components) at the tag `v<version>`, under
  `lib/components/<Name>/`.
- **Designsystemet:** [designsystemet.no/llms.txt](https://designsystemet.no/llms.txt) links to its components,
  patterns, colors and accessibility guidance. Add `.md` to a page's URL to read it without a browser. The site
  describes the latest release, so check the installed version against its changelog.

## Commits and pull requests

- Branch from the current `origin/main`. Pull requests are squash merged.
- Write the title as a sentence in the imperative that says what changes for the user or the system, such as
  "Hide the old Altinn roles on schema pages behind HIDE_ALTINN_ROLES". The title becomes the commit message.
- Say in the description why the change is needed, what you ran, and what it gave.
- Write GitHub issues and comments on them in Norwegian bokmål, and pull requests and commit messages in English.
- Give an issue a short title in plain language, that says what it is about without technical terms, such as
  "Ekstra sikring av innholds-API-et" rather than "Krev API-nøkkel fra Key Vault for alle kall til Content Delivery
  API". Leave the technical details to the description.
- Start an issue with a non-technical introduction where you can, so that product owners, designers and others
  without a programming background quickly understand what it is for. Put the technical description after it, under
  the heading `Forslag til teknisk løsning`, so they know where they can stop reading.
- End the introduction with an estimate under the heading `Estimat`, before the technical description, so that those
  who prioritise see it. Estimate the work as Claude Code doing it, supervised by a senior developer: a range in hours
  or days, from start to a pull request ready to merge, and what would make it take longer.
- When a coding agent creates an issue, it starts the issue with a line that names the agent, so readers know who
  wrote it, such as `> _Denne saken er laget av Claude Code._`
- Keep personal data out of GitHub issues, pull requests, comments on them and commit messages, such as real names,
  email addresses, home addresses and phone numbers. Refer to colleagues by their GitHub handle.
- Merging a pull request must not close an issue. Refer to an issue as `Related to #123`, never with a keyword that
  closes it, such as `Closes`, `Fixes` or `Resolves`, in the description or a commit message.

## Code review

When you review a change, also with `/code-review` or another review command or skill, read [REVIEW.md](REVIEW.md)
first and follow it. Where the instructions of a review tool differ from it, on what to report, how many findings to
give, how sure a finding must be or how to present the review, REVIEW.md holds: report only what meets its bar, at
most three Nits, and a review with no findings is a good result. Give the review as the markdown message REVIEW.md
describes, with a severity on each finding and the most severe first.

## Secrets

Never put a secret of any environment in a file, a commit or a pull request. Local overrides go in git-ignored files,
such as `astro-infoportal/.dev.vars` and `umbraco-infoportal/appsettings.Local.json`.
