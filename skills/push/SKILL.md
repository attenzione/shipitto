---
name: push
description: 'Push the current branch to GitHub without ever forcing. Use when: the user says "push", "push it" or "commit and push", or asks to send the branch to the remote. Sets the upstream on the first push, asks before pushing the default branch of a repository that uses pull requests, and reports a rejected push without rewriting history. Trigger words: push, push it, git push, send to github, publish branch.'
---

# Push

Push the commits of the current branch to `origin`. A push changes the remote, so read the
state first and never rewrite what is already there.

## Read the state first

```bash
git fetch origin
git status --short --branch       # the upstream, and how far ahead or behind the branch is
gh repo view --json defaultBranchRef -q .defaultBranchRef.name
pnpm exec shipitto status         # says whether the repository uses pull requests
```

- With nothing ahead of the upstream, say so and stop.
- Uncommitted changes are not pushed. Name them, and offer the `commit` skill.

## Push

| The checked-out branch         | Pull requests                 | What to do                                                    |
| ------------------------------ | ----------------------------- | ------------------------------------------------------------- |
| Any branch but the default one | on or off                     | Push.                                                         |
| The default branch             | off (`"pullRequests": false`) | Push.                                                         |
| The default branch             | on                            | Ask first: this sends commits straight to the default branch. |

```bash
git push -u origin <branch>   # the first push of a branch
git push                      # every push after it
```

## When the remote rejects the push

The remote holds commits the local branch lacks. Report that, show them with
`git log --oneline HEAD..origin/<branch>`, and let the user choose:

- merge them in with `git pull --no-rebase`, the only choice once the branch has an open pull
  request;
- rebase onto them with `git pull --rebase`, for a branch that has no pull request yet.

Never pass `--force` or `--force-with-lease` unless the user asks for exactly that. Never rebase a
branch that has an open pull request: GitHub closes a pull request whose head is rewritten to
nothing beyond its base, and a pull request force-pushed after closing cannot be reopened.

## Report

Say which branch went where and how many commits. When the branch has a pull request, add its
URL: `gh pr view --json url -q .url`.
