# shipitto

A Node CLI (`bin/`, `src/`), agent skills (`skills/`), the files `shipitto init` writes and the
publish workflow the `shipitto-setup` skill copies (`templates/`), two reusable GitHub workflows
(`.github/workflows/changelog.yml`, `dependabot.yml`) and the composite action the Dependabot
workflow commits with (`.github/actions/signed-commit`). [`README.md`](README.md) describes what each does for a
repository that adopts it.

## Working here

- Run `pnpm install`, then the tests with `node --test`. A test builds a throwaway git
  repository under the system's temporary folder (`test/helpers.js`).
- The package has one run-time dependency, strip-json-comments, which lets the config hold
  comments and trailing commas. `loadConfig` imports it inside the function, so the commands that
  read no config run from a checkout with no install, as this repository's own `changelog.yml` and
  `dependabot.yml` run them. Everything else uses Node's own modules. The development
  dependencies are dprint and its plugins.
- Format with `pnpm format`. `dprint.jsonc` holds the settings; JavaScript prefers single quotes.
- Lint the workflows with [actionlint](https://github.com/rhysd/actionlint), which has no npm
  package: install it from the system's package manager, such as `brew install actionlint`, and
  shellcheck beside it to check the `run:` scripts. CI runs it through `raven-actions/actionlint`.
- Run the CLI from the checkout as `node bin/shipitto.js <command>`. This repository cannot depend
  on itself, so where a skill says `pnpm exec shipitto`, use that form here.
- `.claude/skills` links to `skills/`, so the skills in this repository are the ones an agent
  session here runs.
- A reusable workflow resolves `./` against the repository that calls it, so `dependabot.yml`
  calls `.github/actions/signed-commit` as
  `attenzione/shipitto/.github/actions/signed-commit@v1`. A change to the action reaches this
  repository's own Dependabot runs only once a release moves `v1`.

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
actionlint .github/workflows/*.yml templates/workflows/*.yml
```

### Release steps

None beyond what `shipitto release` writes. Publishing the GitHub Release starts
`.github/workflows/publish.yml`, which publishes to npm through trusted publishing, with no token,
and moves the `v1` tag.

The first release is `1.0.0`. Name it as the version, `shipitto release 1.0.0`, and not as a bump
level: from `0.0.0` every level gives a `0.x` version. The templates and the README call the
reusable workflows as `@v1`, and the publish workflow moves the tag of the major it releases, so
a `0.x` release would move `v0` and leave `@v1` pointing at nothing. `test/major-tag.test.js`
fails when those references and the package's major disagree.

Before `1.0.0`, the package has to exist on npm, as `0.0.0` published once from a terminal,
with a trusted publisher for this repository and `publish.yml` in its settings on npmjs.com.
Release `1.0.0` within 2 days of adding the trusted publisher: npm drops one that has not
published by then.
