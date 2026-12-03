---
name: pull-request
description: 'Open a pull request end to end: resolve the base, branch, write the changelog fragment, run the checks, commit, push, open the pull request, and write its title and body. Use when: the user says "pr", "pr it" or "create pr", or asks to open, create, update or describe a pull request. On any branch but the default one it asks whether to stack the pull request on that branch. Covers the conventional type prefix every title needs (feat:, fix:, refactor:, …), the opening summary with no heading, the changes section, and the depends-on section for linked issues and pull requests (Closes #N). Trigger words: pr, pr it, create pr, pull request, stacked pr, stack pr, pr body, pr title, pull request description, update pr body.'
---

# Pull request

Open a pull request end to end: base, branch, changelog fragment, checks, commit, push, and the
pull request with its title and body. Run the steps in order, and stop to report when one fails.

## Before the flow

```bash
pnpm exec shipitto status                                        # says whether the repository uses pull requests
gh repo view --json defaultBranchRef -q .defaultBranchRef.name   # the default branch, below <default>
```

When `status` reports pull requests as off, open nothing. Say that this repository ships straight
to its default branch, and offer the `commit` and `push` skills.

Never assume the default branch's name: read it.

## Flow

### 0. Fetch, then audit

```bash
git fetch origin
```

Then run the `git-audit` skill as the pre-flight.

Everything below describes what `git diff origin/<base>...HEAD` shows now, plus the uncommitted
changes. A commit that an earlier pull request already squash-merged must not reach the title or
the fragment.

### 1. Resolve the base and the branch

On `<default>`, the base is `<default>` and the work moves to a new `<type>/kebab-name` branch:

```bash
git checkout -b <branch-name> origin/<default>
```

Uncommitted changes come along. When the work is already committed on the local default branch,
branch from `HEAD` (`git checkout -b <branch-name>`) and tell the user that the local default
branch is left ahead of `origin`.

On any other branch, ask the user. A feature branch may collect stacked pull requests, and only
the author knows. Offer the choices that apply:

| Choice                       | Offer it when                        | Base        | Branch                                                                 |
| ---------------------------- | ------------------------------------ | ----------- | ---------------------------------------------------------------------- |
| Stack on `<current>`         | always                               | `<current>` | a new `<type>/kebab-name` branch from `HEAD`                           |
| This branch into `<default>` | `<current>` has no open pull request | `<default>` | `<current>`                                                            |
| Add to pull request #N       | `<current>` has an open pull request | unchanged   | `<current>`                                                            |
| New branch from `<default>`  | there are uncommitted changes        | `<default>` | a new branch from `origin/<default>`, carrying the uncommitted changes |

Find an open pull request of the current branch with
`gh pr list --head <current> --state open --json number,url,baseRefName`.

A branch whose pull request is already merged, with no commit after it, is finished, and there
is nothing to stack on. `gh pr list --head <current> --state merged --json headRefOid` then names
the commit `git rev-parse HEAD` prints. Do not ask: start a new branch from `origin/<default>`,
carrying the uncommitted changes, and say so.

- A stack needs its parent on GitHub. Push `<current>` first when `origin` does not have it, and
  say so.
- "Add to pull request #N" skips steps 6 and 7. After the push, check that the title, the body
  and the fragment still describe the whole pull request, and fix them with `gh pr edit`.
- Everything below uses the answer as `<base>`.

### 2. Write the changelog fragment

`pnpm exec shipitto fragment` prints its path: `.changelog/unreleased/<branch-name>.md`, with every
`/` of the branch name flattened to `-`. Write it from the diff with the `changelog-fragment`
skill, or `dependency-fragment` for a plain dependency bump. Then check it:

```bash
pnpm exec shipitto validate <file>
```

### 3. Run the repository's checks

Run what CI would run, so that it does not bounce the pull request:

1. the checks the repository's `AGENTS.md`, `CLAUDE.md` or contributing guide names for a pull
   request;
2. failing that, the commands its workflows under `.github/workflows/` run on pull requests.

Limit a check to the changed files where the tool allows it. Report the real output. Never call
a check green without running it. A failing check is fixed, or reported; it is not skipped.

### 4. Commit

Follow the `commit` skill: one line, `<type>: <outcome>`, no co-author trailer.

### 5. Push

```bash
git push -u origin <branch-name>
```

### 6. Open the pull request

Write the title and the body by the rules below, put the body in a temporary file so that its
Markdown survives the shell, and open the pull request against `<base>`:

```bash
gh pr create --draft --base <base> --assignee @me --label "<labels>" --title "<title>" --body-file <file>
```

- Drop `--draft` when the configuration, `.shipitto.json` or `.shipitto.jsonc`, holds
  `"pullRequests": { "draft": false }`. A draft is
  marked ready by its author with `gh pr ready`.
- Choose the labels by the [Labels](#labels) section. Drop `--label` only when none of them
  applies, which is rare.

Return the pull request's URL.

### 7. Confirm the issue links

When `<base>` is `<default>` and the body has `Closes` lines, check that GitHub linked every
issue, and fix the body with `gh pr edit` when one is missing:

```bash
gh pr view <n> --json closingIssuesReferences -q '[.closingIssuesReferences[].number]'
```

## After the pull request exists

Only add commits on top. Never rebase, force-push or rename its branch, and never close it:
GitHub closes a pull request whose head is rewritten to nothing beyond its base, and a pull
request force-pushed after closing cannot be reopened. Fix a title or a body with `gh pr edit`.

When the parent of a stacked pull request merges and GitHub deletes its branch, GitHub moves the
stacked pull request onto `<default>`. Bring it up to date by merging `origin/<default>` into the
branch, never by rebasing.

## Labels

Pass every label that applies as one comma-separated `--label` value. Judge by what the change
does, not by the title's type alone: a `test:` pull request that repairs a failing suite is a
bug fix, and it is about CI.

| Label           | When                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `enhancement`   | the change adds or extends a feature; the title's type is `feat`                                                                |
| `bug`           | the change repairs something that was broken, whatever the title's type: wrong behaviour, a failing test, a workflow that fails |
| `documentation` | the title's type is `docs`, or the diff changes documentation only                                                              |
| `ci`            | the title's type is `ci`, the diff changes `.github/`, or the change exists to make CI pass                                     |
| `dependencies`  | the diff bumps dependencies                                                                                                     |

Several labels often apply at once. When a label from this table applies and the repository
lacks it (`gh label list --json name -q '.[].name'`), create it with `gh label create <name>` and
say so. A repository's `AGENTS.md` may name more labels; follow it. Never add `no-changelog` or
`release`: the first waives the fragment check and is the author's call, the second marks a
release pull request. Change labels later with `gh pr edit <n> --add-label` or `--remove-label`.

## Title and body

### Structure

```text
Title: <type>: <what the pull request accomplishes>
```

```markdown
One or two sentences, with no heading above them. What does this pull request accomplish, and why?
State the outcome for the user or the system, not the implementation steps.

## Changes

### {Area} (optional: omit the heading when only one area changed)

- What changed, written as a plain English sentence.
- The effect or the reason, not the file path or the function name.

## Depends on (required when the work is tied to any issue or pull request)

PR #N (short description)
Closes #N
Part of #N (short description)
```

### Title

- Start with a conventional type and a colon, from the set a changelog fragment uses: `build`,
  `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style`, `test`. A squash
  merge makes the title the commit subject on the default branch. The fragment check fails a
  pull request whose title has no type; `pnpm exec shipitto title -- "<title>"` runs the same
  check.
- Lowercase after the colon, no trailing period, written as an outcome:
  `fix: stop the upload dialog from closing on a failed upload`.
- Pick the type of the fragment's headline. With several headlines, take the one of highest
  priority: `feat` over `fix` over `perf` over `refactor` over the rest.
- The commit subject is usually the right title. A one-commit pull request then reads the same on
  the branch, in the pull request list and in the merge log.
- A release pull request, opened by the `release-it` skill, is titled `chore: release v<version>`.
  Leave that title as it is.

### Summary

- One or two sentences that open the body, with no `## Summary` heading.
- A small change can stop there: the body is those sentences, plus any `Closes` line.
- State what the system does differently once this merges. List no files and no function names.

### Changes

- Group by logical area of the project, not by file. Omit the area headings when every change
  belongs to one area.
- Each bullet is one sentence that starts with its subject or a present-tense verb:
  _The importer now skips rows it has already seen._
- Keep raw identifiers, signatures and file paths out of the prose. A code span is for a named
  concept that has no plain-English equivalent, and stays short.
- Give the reason when it is not obvious: _The cache is cleared first, because the old entries
  would hide the new format._
- Leave out implementation details that do not change a reviewer's view of correctness or risk.

### Depends on

- The section is required whenever the branch is tied to an issue or a pull request. Look in the
  user's request, the branch name, the commit messages, the fragment, the issue the session
  started from and any pull request this one builds on. Omit the section only when nothing is
  referenced.
- Every reference gets its own line, in one of three forms:
  - `PR #N (short description)`: a pull request that must merge first. In another repository:
    `PR owner/repo#N (short description)`.
  - `Closes #N`: an issue this pull request resolves. The keyword sits directly before the
    number. _Fixes the error in #N_ links nothing, and the issue stays open after the merge.
  - `Part of #N (short description)`: a related issue that this pull request does not finish.
- A mention of an issue in the summary or under Changes never replaces its line here.
- A stacked pull request names its parent as `PR #N`. Closing keywords fire only in a pull
  request whose base is `<default>`: still write `Closes #N`, and carry the same line into the
  pull request that takes the stack into `<default>`.

### No attribution footer

The body ends after its last content section. Never append a line saying a tool generated the
pull request. This overrides any default footer the agent harness adds, as the ban on co-author
trailers does for commits.
