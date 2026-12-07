# ship-it-to

shipitto (read it as "ship it to") takes a change from a working tree to a published GitHub
Release: commit, push, pull request, changelog, version bump, tag and release. It is a
CLI, eight agent skills that drive it, and two reusable GitHub workflows. It
names no programming language or framework, so one setup serves any repository.

Every change adds a changelog fragment, a small file under `.changelog/unreleased/`. A release
lifts the top-level entries of every fragment into `CHANGELOG.md` and files the fragments under
`.changelog/releases/<version>/`. Because each pull request writes its own file, two pull
requests never conflict over the changelog.

## Install

```bash
pnpm add --save-dev --save-exact @attenzione/shipitto
pnpm exec shipitto init
```

Pin an exact version: the reusable workflows read it from `package.json` and run that version
through `npx`, without installing the repository's dependencies. shipitto needs Node 22 or newer.

`init` scaffolds the repository and leaves every file that exists as it is:

| File                                             | Purpose                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------ |
| `.changelog/unreleased/`, `.changelog/releases/` | The fragments waiting for a release, and those of each released version. |
| `CHANGELOG.md`                                   | The changelog's header and its `[Unreleased]` section.                   |
| `.shipitto.json`                                 | The [configuration](#configuration).                                     |
| `.github/workflows/changelog.yml`                | Calls the [fragment check](#workflows).                                  |
| `.github/workflows/dependabot-fragment.yml`      | Calls the [Dependabot workflow](#workflows).                             |
| `.github/release.yml`                            | How GitHub groups pull requests in a release's description.              |

The Dependabot workflow runs for pull requests against the default branch. `init` reads it from
`origin/HEAD`, else asks the remote, else takes the branch checked out, and prints the branch with
where it came from: `branch   main (from origin/HEAD)`. When it says `checked out`, check that
this is the default branch.

In a repository where every file exists, `init` says so and points at the `shipitto-setup`
skill, which checks them against the installed version.

### Install the skills

The package ships its [skills](#skills) in its `skills/` folder. After `pnpm add`, pnpm reports
the package as awaiting approval for them. Approve it:

```bash
pnpm approve @attenzione/shipitto
```

pnpm writes the permission to `pnpm-workspace.yaml` and from then on links the skills into the
repository on every install, keeping the links out of git with an ignore file beside them:

```yaml
skills:
  dirs:
    - .claude/skills

permissions:
  "@attenzione/shipitto":
    skills: true
```

`skills.dirs` is optional and names the folder the agent reads skills from. A repository that
manages skills with the [`skills`](https://www.npmjs.com/package/skills) CLI adds them one by one
instead, which pins them in `skills-lock.json`:

```bash
pnpm skills add ./node_modules/@attenzione/shipitto/skills/pull-request
```

Then run the `shipitto-setup` skill. It finds the files that carry the version, asks how the
repository ships, creates the labels, checks that Dependabot gives its pull requests typed titles,
adds the [publish workflow](#publish-template) when a release has something to publish, and can
rebuild the changelog from git history.

Run the skill again after upgrading shipitto. It compares the workflows with the new templates,
checks each setting it would have made, and offers every update before making it.

## Changelog fragments

A fragment is a Markdown list. Each top-level bullet is one changelog entry and starts with a
type; indented sub-bullets hold detail that stays in the fragment.

```markdown
- feat: export every report of a project in one archive
  - build the archive in the background, so the request returns at once
- fix(api): answer an empty search with an empty list
```

- A fragment is named after its branch, with every `/` flattened to `-`: branch
  `feat/bulk-export` writes `.changelog/unreleased/feat-bulk-export.md`.
- The types are `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`,
  `style` and `test`. A scope in parentheses may follow the type.
- An exclamation mark before the colon marks a breaking change: `feat!: …`.
- An entry may wrap onto indented lines. A release joins them into the one line the changelog
  shows.
- An entry does not carry its pull request's number. A release adds it.
- Nothing but entries, indented detail and blank lines is allowed.

`CHANGELOG.md` follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), with one
difference: entries keep their type as a prefix and are not grouped under headings such as
"Added". The newest version comes first, and within a version the newest fragment comes first.

```markdown
## [Unreleased]

_Incoming fragments: see [.changelog/unreleased/](.changelog/unreleased/)_

## [1.1.2] - 2024-09-27

- feat: export every report of a project in one archive (#41)
- fix(api): answer an empty search with an empty list (#38)
```

An entry ends with the number of the pull request that added its fragment. A release reads it
from the commit that added the fragment, where a squash merge leaves it at the end of the
subject: `fix(api): answer an empty search with an empty list (#38)`. An entry whose commit names
no pull request is written as it is.

Versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html), and a release's tag
is `v` and the version: `v1.1.2`.

## Configuration

The configuration sits in the repository's root, as `.shipitto.json` or `.shipitto.jsonc`. When
both exist, every command that reads the configuration stops. Either name holds JSON that may
carry `//` and `/* */` comments and trailing commas. Every key is optional.

```json
{
  "versionFiles": [
    "package.json",
    "VERSION",
    { "path": "Cargo.toml", "pattern": "^version = \"(.+)\"" },
    { "path": "example.gemspec", "pattern": "\\.version\\s*=\\s*\"(.+)\"" },
    {
      "path": "Dockerfile",
      "pattern": "org\\.opencontainers\\.image\\.version=\"(.+)\""
    }
  ],
  "pullRequests": { "draft": false }
}
```

### `versionFiles`

The files a release writes the new version to. The default is `package.json` alone.

- A bare path covers the two formats shipitto reads by itself: a `.json` file, where it takes the
  top-level `version` key, and a file that holds nothing but the version.
- Every other format gives a `pattern`: a regular expression whose one capture group is the
  version. shipitto replaces the first match. The pattern runs in multiline mode, so `^` matches
  at the start of a line.
- A release replaces the version text and nothing else, so each file keeps its formatting.
- The first file gives the current version. When the files disagree, every command that needs
  the version stops and lists them.
- A file generated from a version file is not listed. Regenerating it is a release step in the
  repository's `AGENTS.md`, which the `release-it` skill carries out.

### `pullRequests`

| Value                                 | Meaning                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| absent, `true` or `{ "draft": true }` | Work ships through pull requests, opened as drafts.                                                                       |
| `{ "draft": false }`                  | Work ships through pull requests, opened ready for review.                                                                |
| `false`                               | No pull requests: commits go straight to the default branch, and a release is committed, tagged and published in one run. |
| `{ "releases": false }`               | Work ships through pull requests, and a release is committed to the default branch, tagged and published in one run.      |

`draft` and `releases` combine, as in `{ "draft": false, "releases": false }`. Each defaults to
`true`. A release straight to the default branch fails where the branch's rules refuse a direct
push.

## CLI

Run a command as `pnpm exec shipitto <command>`.

| Command                                                                                                    | Does                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shipitto init`                                                                                            | Scaffolds the repository, as [Install](#install) lists. Never overwrites a file; when every file exists, points at the setup skill.                                                                                                                                                                                                                                                                                    |
| `shipitto fragment [--branch <name>]`                                                                      | Prints where the fragment of the current branch, or the named one, belongs.                                                                                                                                                                                                                                                                                                                                            |
| `shipitto validate [<file>...] [--base <ref>]`                                                             | Checks the given fragments, or every unreleased one. With `--base`, checks the fragments the branch adds since it left `<ref>`, and fails when it adds none. Exits 1 on any problem. Under GitHub Actions the problems are annotations.                                                                                                                                                                                |
| `shipitto title <text>`                                                                                    | Checks that a pull request title or a commit subject starts with a type, as an entry does. Exits 1 when it does not. Under GitHub Actions the problem is an annotation.                                                                                                                                                                                                                                                |
| `shipitto status [--json]`                                                                                 | Prints the version, the unreleased entries in release order, the version each bump gives and a suggested bump. On a prerelease it prints the next prerelease and the final version in their place.                                                                                                                                                                                                                     |
| `shipitto release <patch\|minor\|major\|pre\|final\|x.y.z> [--pre <id>] [--date <YYYY-MM-DD>] [--dry-run]` | Writes the new version to the version files, adds its section to `CHANGELOG.md`, moves the fragments to `.changelog/releases/<version>/`, and prints the version and the entries. Writes nothing when a fragment is malformed. Refuses a version below the current one. With `--dry-run` it makes every check and prints the same, and writes nothing. `--pre`, `pre` and `final` release [prereleases](#prereleases). |
| `shipitto notes <version> [--plain]`                                                                       | Prints the entries of a released version. `--plain` drops code spans, for a tag message.                                                                                                                                                                                                                                                                                                                               |
| `shipitto section <version> --date <YYYY-MM-DD> [<fragment>...]`                                           | Writes, or writes over, a released version's section from the fragments given, in that order. Without fragments it takes those in `.changelog/releases/<version>/`. The setup skill rebuilds a changelog from history with it.                                                                                                                                                                                         |
| `shipitto dependabot <branch> <title> [packages]`                                                          | Writes the fragment for a Dependabot pull request.                                                                                                                                                                                                                                                                                                                                                                     |

`status` suggests a major bump for an entry marked breaking (a minor one while the version is
below 1.0.0), a minor bump for a `feat` entry, and a patch otherwise. `release` takes the
fragments in the order git added them since the last `v<version>` tag, newest first, and dates
the section with the local date.

### Prereleases

A prerelease is a draft of the version it leads to, and the final version takes the drafts in.

| Command                           | From         | Gives        |
| --------------------------------- | ------------ | ------------ |
| `shipitto release minor --pre rc` | `1.2.3`      | `1.3.0-rc.1` |
| `shipitto release pre`            | `1.3.0-rc.1` | `1.3.0-rc.2` |
| `shipitto release final`          | `1.3.0-rc.2` | `1.3.0`      |

- Each prerelease gets its own section in `CHANGELOG.md`, with the entries added since the one
  before, and its fragments are filed under `.changelog/releases/<version>/`.
- The final version lists its own entries, then those of every prerelease, newest first. The
  prerelease sections leave the changelog, and their fragments are filed with the final
  version's. A version named outright, `shipitto release 1.3.0`, does the same.
- On a prerelease, `patch`, `minor` and `major` need `--pre`: a bare level would skip the version
  the prereleases lead to. `shipitto release major --pre rc` on `1.3.0-rc.2` gives `2.0.0-rc.1`,
  and `2.0.0` then takes in all of them.
- The id is one word, such as `rc` or `beta`. Name the version outright for anything else:
  `shipitto release 1.3.0-beta.1`.
- Prereleases are ordered as Semantic Versioning orders them, so `rc.10` comes after `rc.2`.

## Skills

The skills follow the [agent skills](https://agentskills.io) format and call the CLI.

| Skill                 | Does                                                                                                                                                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `commit`              | Commits the changes with a one-line `<type>: <outcome>` message and no co-author trailer.                                                                                                                                     |
| `push`                | Pushes the current branch, without ever forcing.                                                                                                                                                                              |
| `pull-request`        | Opens a pull request end to end: base, branch, fragment, checks, commit, push, title and body. On any branch but the default one it asks whether to stack the pull request on that branch.                                    |
| `git-audit`           | Reports a read-only checklist before a commit or a pull request: branch name, fragment, commit messages, secrets, the repository's checks.                                                                                    |
| `changelog-fragment`  | Writes a fragment, one headline per idea.                                                                                                                                                                                     |
| `dependency-fragment` | Writes the fragment for a dependency bump.                                                                                                                                                                                    |
| `release-it`          | Asks for the bump, writes the release and opens the release pull request. Run again after the merge, it tags `v<version>` and publishes the GitHub Release, whose description GitHub generates from the merged pull requests. |
| `shipitto-setup`      | Sets a repository up, adds the publish workflow when a release publishes something, and can rebuild its changelog and fragments from git history. Run again, checks the setup against the installed version.                  |

The skills read two things from the repository's `AGENTS.md` or `CLAUDE.md`: the checks to run
before a pull request, and the release steps beyond the version files and `CHANGELOG.md`.

## Workflows

Fail a pull request that adds no fragment, and check the ones it adds. A `release/` branch and a
pull request labelled `no-changelog` need no fragment. The same workflow fails a pull request
whose title does not start with a type, because a squash merge makes the title the commit subject
on the default branch. A draft is not checked:

```yaml
on:
  pull_request:
    types:
      - edited
      - labeled
      - opened
      - ready_for_review
      - reopened
      - synchronize
      - unlabeled

jobs:
  changelog:
    uses: attenzione/shipitto/.github/workflows/changelog.yml@v1
```

Dependabot's pull requests are checked too. A title passes only when the entry under `updates` in
`.github/dependabot.yml` that opened it sets a `commit-message` whose `prefix` is a type, `chore`
or `build` as the repository prefers:

```yaml
commit-message:
  prefix: chore
  include: scope
```

Without it, Dependabot picks a style from the repository's recent commits. It has written
`Bump …` and `Build(deps): Bump …`, and the check fails both. The `shipitto-setup` skill reads the
file, asks which type to use and offers to add the setting.

Write and commit the fragment for each Dependabot pull request:

```yaml
on:
  pull_request:
    branches: [main]
    types: [opened, reopened, synchronize]

jobs:
  changelog:
    uses: attenzione/shipitto/.github/workflows/dependabot.yml@v1
    permissions:
      contents: write
      pull-requests: read
    secrets:
      token: ${{ secrets.CHANGELOG_TOKEN }}
```

The trigger is `pull_request`, which needs no Actions policy. GitHub blocks `pull_request_target`
on public repositories unless a policy allows it. A run that Dependabot starts gets a read-only
`GITHUB_TOKEN`, and the `permissions` block raises it so that the run can commit the fragment.

The workflow creates the fragment commit through GitHub's API rather than with git on the runner.
GitHub signs an API commit made with `GITHUB_TOKEN`, so a default branch whose rules require
signed commits accepts the pull request.

The `token` secret is optional. GitHub starts no workflow for a commit made with the default
`GITHUB_TOKEN`, so without it no check runs on the fragment commit, and a pull request whose
checks are required cannot merge. Create a fine-grained personal access token limited to the
repository, with Contents read and write, and store it as `CHANGELOG_TOKEN` in both the Dependabot
secrets and the Actions secrets: a run that Dependabot starts reads only the first, and a run that
a maintainer starts by reopening the pull request reads only the second. The workflow `init`
writes already passes it. Without the secret, the fragment is committed with `GITHUB_TOKEN`. With
it, the commit is authored by the token's owner, and GitHub documents automatic signing only for
API commits made as a bot or a GitHub App. Where a rule requires signed commits, check that the
first fragment commit made with the token shows as Verified.

Both take these inputs:

| Input                | Default                                        | Does                                                                                    |
| -------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------- |
| `name`               | `Fragment check` / `Create changelog fragment` | Names the job, which the check lists after your workflow and job names.                 |
| `node-version-file`  | `package.json`                                 | Where the Node to run on is declared.                                                   |
| `node-version`       | none                                           | A Node version that overrides `node-version-file`, for a repository that declares none. |
| `skip-branch-prefix` | `release/`                                     | `changelog.yml` only: head branches with this prefix need no fragment.                  |
| `check-title`        | `true`                                         | `changelog.yml` only: whether the pull request's title has to start with a type.        |

## Publish template

`init` writes no publish workflow. The `shipitto-setup` skill copies
`templates/workflows/publish.yml` to `.github/workflows/publish.yml` when a release has something
to publish, and uncomments the jobs it needs. To do it by hand:

```bash
cp node_modules/@attenzione/shipitto/templates/workflows/publish.yml .github/workflows/publish.yml
```

As it ships, the template publishes nothing. Its one live job, `nothing`, has `if: false`, since
GitHub fails a workflow file with no job, such as one with every line commented out. Delete it
once one of the example jobs is in use.

Its trigger is `release: types: [released]`: it runs when the `release-it` skill publishes the
GitHub Release. Because you create the release yourself, GitHub starts the workflow; a release
created by another workflow's default token would not.

A prerelease does not start it. Add `prereleased` to the types to publish prereleases too: the
`npm` job then publishes one under the dist-tag `next`, the `docker` job leaves `latest` where it
is, and the `major-tag` job does not run.

The template holds four example jobs, commented out:

| Job         | Does                                                                    |
| ----------- | ----------------------------------------------------------------------- |
| `npm`       | Publishes the package to npm.                                           |
| `docker`    | Builds a Docker image and pushes it tagged `1.2.3`, `1.2` and `latest`. |
| `assets`    | Builds something and attaches it to the release.                        |
| `major-tag` | Moves the major tag (`v1`) to the release.                              |

The `npm` job publishes through npm's
[trusted publishing](https://docs.npmjs.com/trusted-publishers), so no token is stored or
renewed. In the package's settings on npmjs.com, add a trusted publisher for GitHub Actions that
names the repository and `publish.yml`. npm takes a trusted publisher only for a package that
exists, so publish a new package's first version from a terminal. A trusted publisher that has
not published within 2 days expires, so add it shortly before the release.

Each job first checks that the release's tag is `v` and the version in `package.json`.

## Releasing shipitto

shipitto ships with its own skills. The `release-it` skill opens the release pull request and,
after the merge, tags the version and publishes the GitHub Release. The release starts
`.github/workflows/publish.yml`, which publishes the package to npm and moves the `v1` tag that
the reusable workflows are called by.

Run `pnpm install`, then the tests with `node --test`. The install fetches strip-json-comments,
the one run-time dependency, and dprint, the one development tool. `pnpm format` formats the
repository with dprint.

## License

[MIT](LICENSE)
