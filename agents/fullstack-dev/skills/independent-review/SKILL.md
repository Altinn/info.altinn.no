---
name: independent-review
description: Have an info.altinn.no change reviewed by reviewers that have not seen your work, fix what holds, and repeat until a review meets the bar in REVIEW.md. Use when the checks pass, before you open a pull request, and before you push fixes to an open one.
---

# Independent review before a pull request

You know why you wrote the code as you did, so you read past what a reviewer catches. A reviewer that knows only the
change, its issue and the repository does not. Review rounds with such reviewers, before the pull request, find what
the team's reviewers would otherwise find after it.

## When

- When the checks `AGENTS.md` lists pass, before `gh pr create`.
- Before you push fixes to an open pull request, such as answers to review comments.
- For every change to code, config, the uSync document types or the agent definitions. A change to text only, such as
  docs, gets one reviewer on the whole change, and not the review command or the reviewer who tries to break it.

## A round

1. **Start fresh reviewers.** A subagent, such as Claude Code's `general-purpose` agent, or on a harness without
   subagents a new session, such as `claude -p` or `codex exec`. Never review in the session that wrote the code. Give
   a reviewer none of your reasoning, your summary of the change or the findings you fixed: a reviewer handed a
   conclusion tends to confirm it. The person's own words for the task are not your summary. The pull request's
   description and the commit messages are, until the reviewer has formed its own view of the code: a reviewer who
   reads first that "the server checks match Umbraco's" checks that they match, instead of looking for what breaks.
2. **Brief each reviewer with only this:**
   - the worktree, the branch and the diff, as `git diff origin/main...HEAD`;
   - what the change is for: the issue, or when there is none, the task as the person gave it, in their words, and
     the pull request when there is one;
   - to review the code first and form its own view, and only then read the pull request's description and the docs
     the change touches, to check that they say what the code does;
   - to read `AGENTS.md` and `REVIEW.md` in full, and follow `REVIEW.md`: its bar for a finding, its severities, at
     most three Nits, and its format;
   - to show a finding with a test or a command where it can, and to look for what goes wrong before it concludes
     that nothing does;
   - to read only: no edits, commits, pushes or comments, no servers on the ports you use, such as Astro's `4321` and
     Umbraco's `43450`, and to remove the build output it makes. Other reviewers work in the same worktree at the
     same time, so also to keep scratch files out of it, not to install or restore packages in it, and not to copy
     or link its `node_modules` into a copy, which breaks the worktree when the copy is deleted;
   - what you have declined, with the reason, so that it is not raised again, as `REVIEW.md` asks;
   - its scope, as below.
3. **Choose the scope.** A change to one part, one of the folders in the table in `AGENTS.md`, gets one reviewer on
   the whole change. A change to several parts, such as `umbraco-infoportal` and `astro-infoportal`, gets in every
   round one reviewer per part and one on the whole change, run in parallel. Tell the one on the whole change to look
   at what crosses the parts: that both sides agree on the Delivery API's shape and paths, that a page Astro renders
   from other content gets a matching cache purge rule in `umbraco-infoportal/CachePurge`, what `cache-infoportal`
   and `snapshot-infoportal` keep at the edge and for how long, what `cms-infoportal` lets through, and the order of
   deploys.

   When the change adds or changes code that takes input or depends on something that can fail, such as an endpoint,
   a form, a secret or variable, a binding or an outside service, add in every round one reviewer who tries to break
   it. Name the files, and ask, for each input and dependency, what happens when it is missing, empty, malformed,
   huge, repeated, hostile or throws: each field and file, each variable and secret, also `0` and one of several
   keys mistyped, each binding or service failing, the clock, and requests at the same time. Ask it to look for
   errors the caller can't handle, limits that are used up without effect, memory or CPU that one request can
   exhaust, injection, and where the browser and the server disagree.

   When the harness has a review command of its own, also run it in every round, alongside the reviewers. It works
   from another recipe and finds other things. Run it in a new session from the worktree, never in the session that
   wrote the code or a fork of it, and at a fixed level, so that rounds are alike: on Claude Code,
   `claude -p "/code-review high <branch or pull request number>"`. Run it without a permission flag: it then reads the
   code and `git`, but can't run tests or commands, which the reviewers above can. Check its findings like the others,
   by running what settles them, and weigh them by `REVIEW.md`'s bar, not by the command's own.
4. **Check each finding before you act on it,** as `REVIEW.md` asks of the reviewer: read the code it depends on, and
   run the test or the page that settles it. A reviewer can be wrong, and sounds as sure either way.
   - It holds: fix it at the root cause, with a test where `REVIEW.md` asks for one, and run the checks again.
   - It does not hold, or the problem was there before the change: decline it, and keep the reason.
   - A Question you cannot settle, or a choice that is the person's to make, such as a document type or the UI: ask
     them.
5. **Commit the fixes,** and start the next round with new reviewers.

## When to stop

What counts is what holds when you have checked it, not what the reviewers report.

- **Done:** a round in which no Important finding and no Question holds: you have declined each with a reason you
  checked, or the person has answered it. Fix the Nits you agree with. A Nit alone does not need another round.
- **Stuck:** after four rounds in which an Important finding or a Question still held, stop and tell the person what
  keeps coming back. That is most often a design problem, which `REVIEW.md` asks to fix in the design rather than one
  symptom at a time.

Each round reviews the whole change again, since fresh reviewers know nothing of the rounds before. Give them what you
have declined, so that a finding you checked does not keep a round from being done.

## In the pull request

Say under a heading `Review` how many rounds ran and with which scopes, what was fixed, and what was declined and why.
The team's reviewers then know what has been looked at, and do not raise a declined finding without the reason.
