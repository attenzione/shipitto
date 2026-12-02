---
name: dependency-fragment
description: "Write the changelog fragment for a dependency update, in the format the Dependabot workflow writes: a counted headline with one sorted sub-bullet per package, or one line when exactly one package changed. Use when: a change only bumps dependencies in a manifest or a lockfile, of any package manager. Enforces the entry format (name (old → new)), byte-order sorting, and the single-package shape. Trigger words: dependency fragment, dependency update fragment, dependency bump, update dependencies, single package bump, changelog dependencies."
---

# Dependency update fragment

A dependency bump gets a fragment under `.changelog/unreleased/` that lists the updated packages
in one fixed format. `shipitto dependabot` writes the same format for Dependabot pull requests,
so a fragment written by hand and one written by the workflow read alike in the changelog.

For any other change, use the `changelog-fragment` skill.

## Which packages to list

Build the list from two sources:

1. The manifest diff: every direct dependency whose version changed. Take the old and the new
   version from it, without range prefixes such as `^` or `~`.
2. Major bumps in the lockfile: a transitive dependency that crossed a major version shows only
   there. Add every package whose major version changed, and ignore minor and patch changes
   that appear in the lockfile alone.

Merge both into one list. A package found in both is listed once.

## Format

The shape depends on how many packages changed.

### Several packages

One headline that ends in the number of packages, and one sub-bullet per package. A package with
no previous version in the diff lists its new version alone:

```markdown
- chore: update dependencies (3)
  - <package-name> (<old-version> → <new-version>)
  - <package-name> (<old-version> → <new-version>)
  - <package-name> (<new-version>)
```

A repository with several kinds of dependency may name the kind in the headline, such as
`- chore: update build tools (2)`, as long as the headline starts with `chore: update`. Each
headline then has its own sorted list.

### One package

When the bump touches exactly one package, the fragment is one top-level line that names it,
with no sub-bullets:

```markdown
- chore: update <package-name> (<old-version> → <new-version>)
```

Only top-level bullets reach `CHANGELOG.md`. A generic headline over a single sub-bullet would
ship as `update dependencies (1)` and drop the one fact worth keeping: which package moved.

## Sorting

Sort the entries under a headline by package name in byte order, as `LC_ALL=C sort` does and
as `shipitto validate` checks. In byte order:

- `@` comes before letters, so scoped names such as `@scope/name` lead the list;
- uppercase letters come before lowercase ones;
- `_` comes after `-`, digits and uppercase letters, and before lowercase letters.

## Example

```markdown
- chore: update dependencies (4)
  - @scope/parser (5.90.0 → 5.91.0)
  - Formatter (2.1.0)
  - linter (10.7.0 → 10.8.0)
  - test-runner (3.9.0 → 4.0.3)
```

## Validate

```bash
pnpm exec shipitto validate .changelog/unreleased/<file>.md
```

## Checklist

- Every direct dependency from the manifest diff is listed, plus every transitive package with a
  major bump in the lockfile.
- Several packages: a headline with their count, and one sub-bullet each.
- One package: a single top-level line that names it.
- Versions sit in parentheses: `name (old → new)`, or `name (version)` with no old one.
- The entries are in byte order, and the list holds no prose.
