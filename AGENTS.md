# shipitto

A zero-dependency Node CLI (`bin/`, `src/`), agent skills (`skills/`), the files `shipitto init`
writes (`templates/`) and two reusable GitHub workflows (`.github/workflows/changelog.yml`,
`dependabot.yml`). [`README.md`](README.md) describes what each does for a repository that adopts it.

## Working here

- Run the tests with `node --test`. A test builds a throwaway git repository under the system's
  temporary folder (`test/helpers.js`).
- The package has no run-time dependencies. Keep it that way: use Node's own modules. Its only
  development dependencies are dprint and its plugins.
- Format with `pnpm format`, after a `pnpm install` that fetches dprint. `dprint.jsonc` holds the
  settings; JavaScript prefers single quotes.
- Run the CLI from the checkout as `node bin/shipitto.js <command>`. This repository cannot depend
  on itself, so where a skill says `pnpm exec shipitto`, use that form here.
- `.claude/skills` links to `skills/`, so the skills in this repository are the ones an agent
  session here runs.

## Rules for the content

- The CLI, the skills and the templates name no programming language, framework or package
  ecosystem. An example may name one; a rule may not depend on one.
- A skill is written for an agent in someone else's repository. It reads the repository's
  default branch, checks and release steps from that repository, and assumes none.
- A change to the fragment format or to a command's output changes `README.md`, the skills that
  quote it and the tests in the same pull request.
- Prose follows the `technical-writing` skill where it is available: no em or en dashes,
  headings in sentence case, the conclusion first.

## Shipping

This repository ships with its own skills.

- Every change adds a fragment under `.changelog/unreleased/` (the `changelog-fragment` skill).
- "commit", "push" and "pr" run the `commit`, `push` and `pull-request` skills.
- "release it" runs the `release-it` skill.

### Checks before a pull request

```bash
node --test
node bin/shipitto.js validate
pnpm install --frozen-lockfile
pnpm format:check
```

### Release steps

None beyond what `shipitto release` writes. Publishing the GitHub Release starts
`.github/workflows/publish.yml`, which publishes to npm and moves the `v1` tag.
