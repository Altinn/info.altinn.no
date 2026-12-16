# Code review guidelines

These guide a review of a change to this repository. The code style, the checks to run and the rules for pull
requests are in [AGENTS.md](AGENTS.md); this file says what a review should report, and what it should leave out.

## The goal

A review should tell the author what must change before the pull request can merge, and nothing more. The author
reads and acts on every finding, so a finding that does not matter costs more than it gives.

A review with no findings is a good result. When the change is ready, say so in a sentence. Don't lower the bar to
have something to report, and don't search longer or wider because the first pass found nothing.

The same change reviewed twice should give the same findings. The bar below is meant to make that so: it depends on
what the code does, not on how hard the reviewer looks.

## The bar for a finding

Report a finding only when all of these hold:

1. **You can describe the failure.** Name the input, state or sequence of events, and what the user or the system
   then sees: the wrong page, lost data, a stale cache entry, an error, a failed deploy. "This could be a problem
   if ..." without such a path is not a finding.
2. **It can happen here.** The input or state occurs in this system as it is deployed and used. Follow the callers
   before you say a value can be null, empty or malformed.
3. **You have checked it.** Read the code that the finding depends on, outside the diff too: the caller, the helper,
   the config, the test. If a test or a quick run can settle it, run it. Something you could not check is a
   question to the author, not a finding, and there should be few of those.
4. **The change causes it, or makes it worse.** A problem that was there before belongs in an issue, unless the
   change relies on the broken behaviour.
5. **The fix is worth more than it costs.** The author would agree that the pull request is better with the fix
   than without it.

Report one finding per root cause, at the place to fix it. When several symptoms come from one design problem, say
so and propose the change to the design, rather than one patch per symptom.

## What to report

**Important** is what would make you stop the merge, and nothing else:

- Behaviour that is wrong: data loss, wrong or stale content served, a broken page, a cache entry that is never
  purged, a deploy or migration that fails or cannot be rolled back.
- Security problems, and secrets of any environment in code, config, tests or text.
- New behaviour without a test that would fail if the behaviour broke, where a test is practical.
- A test that passes whether or not the code works.
- Docs or a pull request description that say something the code does not do, where someone would act on it.

**Nit** is what makes the changed code clearly better and is cheap to do now. Report at most three Nits per review:
when there are more, keep those that matter most.

- Logic that already exists elsewhere in the repository. Name the helper or component to use instead.
- The same block copied within the change with small variations, where one function or component would do.
- A name or structure that says something other than what the code does, so the next developer is misled.
- A code style rule in AGENTS.md that the changed code breaks.

**Do not report:**

- What a formatter or Biome handles, and Biome errors that already exist on `main`.
- Preferences: another name that is as good, another structure that is equivalent, "consider using X" without a
  gain you can name.
- Defensive code for cases that cannot occur, and optimisations that save nothing measurable.
- Code the change does not touch.
- More tests for behaviour that is already covered, and comments or docs for code that reads well without them.
- Praise, summaries of what the change does, and remarks that ask for nothing.

## A review after fixes

When the change has been reviewed before and the author has pushed fixes:

- Check that each earlier finding is fixed, and that the fix is right.
- Review what changed since the last review with the same bar as above.
- Don't go over the unchanged parts again to look for more. The exception is an Important finding you see
  on the way: report
  it, and say that the earlier review missed it.
- Don't raise again what the author has answered or declined with a reason, unless the reason is wrong.

A fix seldom needs a new round of Nits. If the second review of a change is as long as the first,
something is wrong with the review.

## Where to look harder in this repository

These are the places where a mistake reaches users, and where it is hard to see from the diff alone:

- **Edge cache (`cache-infoportal`, `snapshot-infoportal`).** What ends up in the cache, under which key and for how
  long. What is served when Astro, Umbraco, KV or R2 fails or is slow. Fallback mode must not serve stale or wrong
  content after it is turned off.
- **Cache purge (`umbraco-infoportal/CachePurge`, `AffectedUrlResolver`).** When a page renders data from other
  content, a change to that content must purge the page. A new such dependency in Astro needs a matching rule here.
- **Astro transformers and Umbraco calls.** What the page shows when a call to Umbraco fails. An empty list that
  gets cached is worse than an error, because the error is not cached.
- **`cms-infoportal`.** It keeps the Delivery API private. A change must not open a path, a header or a preview
  token to the public.
- **Cloudflare Workflows.** Code outside `step.do()` runs again on every resume, so it must be deterministic. A step
  name must not change while a run may be in flight, and a step result must stay small.
- **Database changes.** Umbraco migrations and the D1 migrations in `stats-infoportal` run before or during a
  deploy: the old code must work against the new schema, and the migration must be safe to run on production data.
- **Deploy workflows and `infrastructure`.** Which environment a change reaches, with which secrets, and what
  happens on a failure half way.

A change outside these areas gets the same bar, but seldom needs the same depth.

## How to write a finding

Say what goes wrong and how it happens, as a concrete case with the file and line it depends on, and then the change
you suggest. Write what you know as a fact, and what you only suspect as a question.
