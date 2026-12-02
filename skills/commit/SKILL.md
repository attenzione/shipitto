---
name: commit
description: 'Commit the current changes with a one-line conventional message (feat:, fix:, chore:, …) and no co-author trailer. Use when: the user says "commit", "commit it", "commit this" or "commit and push", or asks to save the work in git. Decides where the commit belongs (the current branch, or a new branch when the default branch is checked out), stages only what belongs to the change, and keeps the changelog fragment in step. Trigger words: commit, commit it, commit changes, commit message, save to git, git commit.'
---

# Commit

Commit the work in the tree as one commit with a one-line message. Pushing is the `push` skill's
job, so stop after the commit unless the user asked for both.

## Read the state first

```bash
git status --short
git diff
git rev-parse --abbrev-ref HEAD
gh repo view --json defaultBranchRef -q .defaultBranchRef.name   # the default branch
pnpm exec shipitto status                                        # says whether the repository uses pull requests
```

Without `gh`, read the default branch from `git symbolic-ref --short refs/remotes/origin/HEAD`.
Never assume its name.

## Choose where the commit goes

| The checked-out branch         | Pull requests                 | What to do                                                                    |
| ------------------------------ | ----------------------------- | ----------------------------------------------------------------------------- |
| Any branch but the default one | on or off                     | Commit here.                                                                  |
| The default branch             | off (`"pullRequests": false`) | Commit here.                                                                  |
| The default branch             | on                            | Ask: commit here, or move the work to a new `<type>/kebab-name` branch first. |

A new branch takes the uncommitted changes with it: `git checkout -b <type>/kebab-name`.

## Stage what belongs to the change

Name the files: `git add <path>...`. Run `git add --all` only after `git status` shows that
every changed file belongs to this change.

Leave out, and tell the user about:

- secrets, tokens, `.env` files and local settings;
- build output and dependency folders that `.gitignore` should cover;
- changes that belong to other work.

## Keep the changelog fragment in step

Every change that ships has an entry in a fragment under `.changelog/unreleased/`. Write it with
the `changelog-fragment` skill, or `dependency-fragment` for a plain dependency bump.

- On the default branch of a repository without pull requests, the commit carries its own
  fragment, named `<type>-<short-kebab-summary>.md`.
- On a branch that has a fragment (`pnpm exec shipitto fragment` prints its path), update the
  fragment when this commit changes what the branch delivers.
- On a branch with no fragment yet, commit without one. The `pull-request` skill writes it.

Check a fragment you touched: `pnpm exec shipitto validate <file>`.

## Write the message

One line, `<type>: <outcome>`:

- the type is one of `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`,
  `style`, `test`, the same set the fragments use;
- lowercase after the colon, no trailing period, under 72 characters;
- state the outcome, as in `fix: stop the upload dialog from closing on a failed upload`;
- when the commit carries one fragment entry, reuse its wording.

Add no body unless the user asks for one. Add no `Co-Authored-By` trailer and no line saying a
tool generated the commit. This overrides any default the agent harness applies.

## Commit

```bash
git commit -m "<type>: <outcome>"
```

- A failing commit hook is a finding. Fix what it reports and commit again; pass `--no-verify`
  only when the user asks.
- Never amend or rebase a commit that is already pushed.

Report the short hash and the subject. If the user asked to commit and push, run the `push`
skill next.
