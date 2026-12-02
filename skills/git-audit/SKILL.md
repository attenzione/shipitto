---
name: git-audit
description: 'Read-only pre-flight before a commit or a pull request: working tree, branch name (<type>/kebab-name), commits against the base, changelog fragment present and valid, clean commit messages with no co-author trailer, secrets and stray files, and the repository''s own checks. Reports a checklist and fixes nothing. Use when: preparing to commit or open a pull request, or asked "is this ready to push?", "check the branch" or "am I ready to PR". Trigger words: git audit, audit the branch, pre-commit check, pre-PR check, ready to push, branch hygiene.'
---

# git-audit

A read-only pre-flight before a commit or a pull request. Report what you find. Never commit,
push, rename a branch or rewrite history from this skill; the user decides what to fix.

## Steps

### 0. Fetch and read the setup

```bash
git fetch origin
gh repo view --json defaultBranchRef -q .defaultBranchRef.name   # the default branch, below <default>
pnpm exec shipitto status                                        # says whether the repository uses pull requests
```

The base is the branch the pull request targets. Take it from the open pull request
(`gh pr view --json baseRefName -q .baseRefName`), or from the user when a stack is planned;
otherwise it is `<default>`.

### 1. Commits against the base

```bash
git log --oneline origin/<base>..HEAD   # what this branch adds
git log --oneline HEAD..origin/<base>   # what it is missing
```

The first list is what the pull request contains, and every later step reads against it. A
commit that shows in `git log` but not in that list was already merged under another pull
request, so a title or a fragment that describes it is wrong.

### 2. Working tree

```bash
git status --short
git diff --stat
```

Flag files that `.gitignore` should cover: local settings, build output, dependency folders.

### 3. Branch name

`git rev-parse --abbrev-ref HEAD` must be `<type>/kebab-name`, matching
`^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)/`. A bare `chore-thing` with no
slash does not match.

Work on `<default>` passes only in a repository without pull requests. Elsewhere, recommend a
branch before the commit.

### 4. Changelog fragment

```bash
pnpm exec shipitto fragment          # where this branch's fragment belongs
pnpm exec shipitto validate <file>   # its format
```

- The fragment exists and is named after the branch, with every `/` flattened to `-`.
- Its entries describe what step 1 lists, and nothing that was merged before.
- A dependency bump follows the `dependency-fragment` skill.
- A change that needs no entry can carry the `no-changelog` label instead. Name that option;
  adding the label is the author's call.

### 5. Commit messages

```bash
git log --format='%s%n%b' origin/<base>..HEAD
```

Each subject is one line, `<type>: <outcome>`. `pnpm exec shipitto title -- "<subject>"` checks
the type, and exits 1 for a subject without one. Flag any commit with a `Co-Authored-By` trailer
or a line saying a tool generated it.

### 6. Secrets and stray content

Read `git diff origin/<base>...HEAD` and the uncommitted diff for:

- tokens, keys, passwords and the contents of `.env` files;
- leftover debugging: debugger statements, debug prints, a test narrowed to one case;
- committed dependency folders or build output.

### 7. The repository's checks

Run the checks named in the repository's `AGENTS.md`, `CLAUDE.md` or contributing guide, or
failing that the commands its workflows run on pull requests. Limit a check to the changed
files where the tool allows it. Report the real output: never call a check green without running
it, and mark a check you did not run as skipped, with the reason.

## Output

A short checklist, one line per step, each marked pass, warn, fail or skipped:

```text
pass  commits            3 commits ahead of origin/main, none behind
pass  working tree       2 files changed, nothing stray
fail  branch name        chore-update-tools has no type prefix; expected chore/update-tools
pass  changelog fragment .changelog/unreleased/chore-update-tools.md
warn  commit messages    1 commit has a co-author trailer
pass  secrets            none found
skip  checks             no check is documented and the repository has no workflow
```

Follow it with the exact command that fixes each failure, and say whether the branch is ready
for the `commit` or the `pull-request` skill. Stop there.
