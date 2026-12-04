---
name: changelog-fragment
description: "Write the changelog fragment for a change: a file under .changelog/unreleased/ holding typed entries (feat:, fix:, refactor:, …) that a release folds into CHANGELOG.md. Use when: adding the fragment a pull request or a direct commit needs, or restructuring an existing one. Covers the file name, the valid types, the breaking-change marker, and the one-headline-per-idea rule (fold fixes and refactors made in service of a change into sub-bullets; merge same-topic headlines under the higher-priority type). For a plain dependency bump use dependency-fragment. Trigger words: changelog fragment, changelog entry, unreleased fragment, add a changelog, write a fragment."
---

# Changelog fragment

Every change that ships adds one file under `.changelog/unreleased/`. A release lifts the
top-level bullets of every fragment into `CHANGELOG.md` and files the fragments under
`.changelog/releases/<version>/`. Sub-bullets stay in the fragment and never reach
`CHANGELOG.md`. Every rule below follows from that.

For a plain dependency bump, use the `dependency-fragment` skill. The repository's `AGENTS.md`
may add rules of its own; read it too.

## File

- On a branch: `.changelog/unreleased/<branch-name>.md`, with every `/` of the branch name
  flattened to `-`. Branch `feat/bulk-export` gives `feat-bulk-export.md`.
  `pnpm exec shipitto fragment` prints the path.
- For a commit made straight to the default branch: `.changelog/unreleased/<type>-<short-kebab-summary>.md`.
- One fragment per pull request. Because each pull request writes its own file, two pull
  requests never conflict over the changelog.

## Format

A fragment holds at least one top-level bullet: a line that starts with a dash and a space at
the left margin, then a type, a colon, a space and the description.

```markdown
- feat: export every report of a project in one archive
```

- The types are `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`,
  `style` and `test`.
- A scope in parentheses may follow the type: `fix(api): …`.
- An exclamation mark before the colon marks a breaking change: `feat!: …` or
  `refactor(api)!: …`. The `release-it` skill reads it when it suggests the next version.
- Sub-bullets are indented by two spaces and carry no type.
- A headline does not carry its pull request's number. A release appends it, as `(#12)`, from the
  squash merge that added the fragment.
- A headline may wrap onto indented lines, up to its first sub-bullet or blank line. A release
  joins them into the one line the changelog shows.
- Nothing else sits at the left margin: no heading, no prose, no `*` bullet.

## One headline per idea

A top-level bullet is a promise that the line stands alone as a change worth a line in the
release. Push the specifics down into sub-bullets, and keep each headline about the outcome.

1. A fix or a refactor made in service of a change is not a headline of its own. When one
   piece of work delivers a feature and fixes or refactors its neighbours on the way, that is one
   headline with the incidental work nested under it.
2. Two headlines about the same thing merge under the type of higher priority: `feat` over
   `fix` over `perf` over `refactor` over the rest. The absorbed items become sub-bullets.
3. Several headlines are right for changes that are independent and happened to ship
   together. When in doubt, write fewer headlines.

Before:

```markdown
- feat: export every report of a project in one archive
- feat: build the archive in the background, so the request returns at once
- fix: skip reports that are already archived
```

After:

```markdown
- feat: export every report of a project in one archive
  - build the archive in the background, so the request returns at once
  - skip reports that are already archived
```

## Writing style

- Write for a person reading release notes. State the outcome, and the reason where it is not
  obvious.
- A fragment may name code identifiers in code spans (a command, a setting, a function), since
  its readers are technical. Keep it readable; it is not a summary of the diff.
- One idea per bullet. A bullet that joins several changes with semicolons has sub-bullets
  waiting in it.
- A headline does not enumerate. When it would list specifics after a colon or in a comma
  series, end the headline at the outcome and give each item its own sub-bullet, or leave the
  items out.
- Describe what the change does now, not the path the work took.

## Validate

```bash
pnpm exec shipitto validate .changelog/unreleased/<file>.md
```

The command exits with an error for a top-level bullet without a valid type, a fragment with no
top-level bullet, a line at the left margin that is not an entry, and a dependency list out of
order. It does not judge the one-headline-per-idea rule; that one is yours.

When the repository formats or lints Markdown, run that check on the fragment too.

## Checklist

- The file is under `.changelog/unreleased/` and named for the branch.
- Every top-level bullet starts with a valid type, and a breaking change carries `!`.
- Work done in service of a change sits in sub-bullets, and same-topic headlines are merged.
- No headline lists its specifics inline; they are sub-bullets or omitted.
- `shipitto validate` reports nothing.
