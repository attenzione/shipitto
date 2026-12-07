---
name: shipitto-setup
description: 'Set a repository up for shipitto: scaffold .changelog/, CHANGELOG.md, .shipitto.json and the workflows, find the files that carry the version, choose whether the repository ships through pull requests, create the labels, check that Dependabot gives its pull requests typed titles, add the publish workflow when a release has something to publish, and optionally rebuild the changelog and its fragments from git history. Run again, it checks a repository that adopted shipitto before against the installed version and offers each update. Use when: adopting shipitto in a repository, checking or updating its setup after an upgrade, or the user says "set up shipitto", "init shipitto", "adopt shipitto", "check the shipitto setup" or "rebuild the changelog from history". Trigger words: shipitto setup, set up shipitto, init shipitto, adopt shipitto, check shipitto setup, rerun shipitto setup, update shipitto setup, changelog setup, rebuild changelog, backfill changelog.'
---

# shipitto setup

Prepare a repository for the other shipitto skills. Each step that changes the repository's
settings on GitHub, or rewrites a file that exists, asks the user first.

## Run it again

The skill runs again in a repository that adopted shipitto before, typically after an upgrade.
Such a repository has `.shipitto.json` or `.shipitto.jsonc`. `shipitto init` prints
`setup    every file exists` when it created nothing, but a file missing from the repository, or a
template new in the installed version, keeps that line away: take it as a hint, and the
configuration file as the sign. Go through every step all the same:
each one checks what the repository has instead of creating it, shows the user what differs from
what this version of the skill describes, and changes nothing without a yes. A step's
**On a rerun** note says what to check where it differs from the first run.

End with a report, one line per step: ok, changed, or declined with what was left as it is.

## 1. Install

```bash
pnpm add --save-dev --save-exact @attenzione/shipitto
```

The version is pinned exactly: the reusable workflows read it from `package.json` and run that
version.

The package ships its skills in its `skills/` folder: `commit`, `push`, `pull-request`,
`git-audit`, `changelog-fragment`, `dependency-fragment`, `release-it` and `shipitto-setup`.
After `pnpm add`, pnpm reports the package as awaiting approval for them. Approve it:

```bash
pnpm approve @attenzione/shipitto
```

pnpm writes the permission to `pnpm-workspace.yaml` and links the skills on every install:

```yaml
skills:
  dirs:
    - .claude/skills

permissions:
  "@attenzione/shipitto":
    skills: true
```

`skills.dirs` is optional and names the folder the agent reads skills from; use the one the
repository already has. pnpm keeps the links out of git with an ignore file in that folder.

A repository that manages skills with the `skills` CLI adds them one by one instead, which
records them in `skills-lock.json`:

```bash
pnpm skills add ./node_modules/@attenzione/shipitto/skills/<name>
```

On a first run, skip this step when the package and the skills are already in place.

**On a rerun**, install what the lockfile pins when `node_modules` is missing, as in a fresh
clone: the later steps read the installed package. Then compare the version pinned in
`package.json` with the latest one:

```bash
pnpm view @attenzione/shipitto version
```

When a newer one exists, offer the upgrade with `--save-exact` and the new version. After an
upgrade, read this skill again from the upgraded package before going on: its steps may have
changed. Check that the skills are linked: approved in `pnpm-workspace.yaml`, or listed in
`skills-lock.json`. The skills pnpm links point into the installed package and follow the
upgrade. The `skills` CLI copies them instead, so after an upgrade add each one that
`skills-lock.json` lists again, as above, or the agent goes on running the old version's skills.

## 2. Scaffold

**On a rerun**, first check which files of the table below are missing, and name them to the
user: the repository may have deleted one on purpose, such as `dependabot-fragment.yml` where no
Dependabot runs. Run `init` only on a yes. It creates every missing file, so delete again each
one the user declined, before step 10 commits it.

```bash
pnpm exec shipitto init
```

`init` creates the files below and leaves any that exist as they are. Show the user its output.
Its `branch` line names the branch written into `.github/workflows/dependabot-fragment.yml` and
where it came from. When it says `checked out`, no remote named a default: confirm the branch with
the user, and correct `branches:` in that file when it is not the default.

| File                                             | Purpose                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------ |
| `.changelog/unreleased/`, `.changelog/releases/` | The fragments waiting for a release, and those of each released version. |
| `CHANGELOG.md`                                   | The changelog's header and its `[Unreleased]` section.                   |
| `.shipitto.json`                                 | The configuration.                                                       |
| `.github/workflows/changelog.yml`                | Fails a pull request that adds no fragment, or whose title has no type.  |
| `.github/workflows/dependabot-fragment.yml`      | Writes the fragment for each Dependabot pull request.                    |
| `.github/release.yml`                            | How GitHub groups pull requests in a release's description.              |

When `CHANGELOG.md` existed before, `init` did not touch it. Step 9 decides what happens to it.
`init` writes no publish workflow: step 8 adds one when the repository has something to publish.

The Dependabot workflow commits each fragment through GitHub's API, and GitHub signs such a commit
made with `GITHUB_TOKEN`, so a default branch that requires signed commits accepts it. The
workflow uses the `CHANGELOG_TOKEN` secret when the repository has one, and `GITHUB_TOKEN`
otherwise. A commit made with `GITHUB_TOKEN` starts no workflow, so no check runs on the fragment
commit, and a required check then blocks the merge. Tell the user, and point them at the token
section of shipitto's README. Only they can create the token: a fine-grained personal access token
limited to the repository, with Contents read and write, stored in both the Dependabot secrets and
the Actions secrets.

**On a rerun**, compare the workflows `init` left alone with the templates of the installed
version, which may have changed since the repository adopted shipitto:

```bash
git diff --no-index node_modules/@attenzione/shipitto/templates/workflows/changelog.yml .github/workflows/changelog.yml
git diff --no-index node_modules/@attenzione/shipitto/templates/workflows/dependabot-fragment.yml .github/workflows/dependabot-fragment.yml
git diff --no-index node_modules/@attenzione/shipitto/templates/release.yml .github/release.yml
```

`git diff --no-index` exits 1 when the files differ, and 0 when they match: an exit of 1 with a
diff is a result, not a failure.

In the templates, `SHIPITTO_DEFAULT_BRANCH` stands for the default branch. Explain each
difference to the user, and offer to take the template's version of what it changed while
keeping what the repository added on purpose, such as an extra trigger or a category. Check that
the `@v<major>` in each `uses: attenzione/shipitto/…` is the major of the installed version; a
`uses:` of any other action keeps its own version. Leave `publish.yml` and `CHANGELOG.md` out of
the comparison: the repository owns them, and step 8 checks `publish.yml`.

Check the token too. `CHANGELOG_TOKEN` has to be in both sets of secrets, the repository's own or
the organization's shared with the repository; report it when it is in only one:

```bash
gh secret list
gh secret list --app dependabot
```

A repository an organization owns can take the token from the organization's secrets instead.
Look there only when `gh repo view --json isInOrganization -q .isInOrganization` prints `true`:

```bash
gh secret list --org <owner>
gh secret list --org <owner> --app dependabot
```

An organization secret counts only when its visibility includes the repository. Listing the
organization's secrets needs an organization admin: when `gh` refuses, ask the user instead of
reporting the token missing.

## 3. Find the version files

shipitto bumps `package.json` unless the configuration lists other files. Look for every other
file that carries the version:

```bash
git grep -n -F "<current version>" -- . ':!*lock*' ':!CHANGELOG.md' ':!.changelog'
```

Sort the hits into three groups, and ask the user to confirm them:

| Group                         | Example                                                                           | What to do                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| A file a person edits         | a `VERSION` file, a package manifest, an image label in a build file              | Add it to `versionFiles`.                                                                 |
| A file generated from another | a manifest composed from parts, a lockfile that records the package's own version | Leave it out, and write the command that regenerates it into the release steps of step 6. |
| A coincidence                 | a dependency that happens to have the same version                                | Ignore it.                                                                                |

An entry of `versionFiles` is a path, or a path with a pattern. A bare path covers a `.json` file
(its top-level `version` key) and a file that holds nothing but the version. Every other format
needs a pattern: a regular expression whose one capture group is the version. shipitto replaces
the first match.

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
  ]
}
```

Check the result: `pnpm exec shipitto status` prints the version, or names the file whose pattern
finds nothing or whose version differs from the others.

**On a rerun**, run `status`, and the search above as well: it finds a file that started to carry
the version after the repository adopted shipitto.

## 4. Choose how the repository ships

Ask the user, then write `pullRequests` to the configuration: `.shipitto.json`, or
`.shipitto.jsonc` when the repository keeps that one instead:

| Value                   | Meaning                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `{ "draft": true }`     | Work ships through pull requests, opened as drafts. This is the default.                                              |
| `{ "draft": false }`    | Work ships through pull requests, opened ready for review.                                                            |
| `false`                 | No pull requests: commits go straight to the default branch, and `release-it` commits, tags and publishes in one run. |
| `{ "releases": false }` | Work ships through pull requests, and `release-it` commits to the default branch, tags and publishes in one run.      |

In a repository that uses pull requests, create the labels the skills and the workflows refer
to, unless they exist. GitHub gives a new repository `bug`, `documentation` and `enhancement`;
these three are missing:

```bash
gh label create release --description "Release pull request" --color 0E8A16
gh label create no-changelog --description "Needs no changelog fragment" --color EDEDED
gh label create ci --description "Continuous integration and workflows" --color 1D76DB
```

**On a rerun**, show the user the current `pullRequests` value and the table above, and ask
whether it still fits: a value the table lists may be new since the repository adopted shipitto.
Check the labels with `gh label list --limit 1000`: without `--limit`, it lists 30.

## 5. Check the merge settings

A squash merge makes the pull request's title the commit subject on the default branch, which is
why every title carries a type.

```bash
gh repo view --json squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed,deleteBranchOnMerge
```

When squash merging is off, or merged branches are kept, show the user the current settings and
offer `gh repo edit --enable-squash-merge --delete-branch-on-merge`. Change nothing without a
yes.

## 6. Describe shipping in the repository's AGENTS.md

Offer to add a short section to `AGENTS.md` (or `CLAUDE.md`, when that is the file the
repository uses). The `release-it` skill reads its release steps.

```markdown
## Shipping

This repository ships with [shipitto](https://github.com/attenzione/shipitto).

- Every change adds a fragment under `.changelog/unreleased/` (the `changelog-fragment` skill).
- "commit", "push" and "pr" run the `commit`, `push` and `pull-request` skills.
- "release it" runs the `release-it` skill.

### Checks before a pull request

<the commands to run, or "the commands the CI workflow runs">

### Release steps

<what a release needs beyond the version files and CHANGELOG.md, or "none">
```

Fill the two placeholders from what the repository does: its CI workflow, and the generated
files found in step 3.

**On a rerun**, compare the section the file has with the one above, and its checks and release
steps with what the CI workflow and step 3 give now. Offer to correct what differs.

## 7. Fit the repository's own tooling

- Read `.github/dependabot.yml` when the repository has one. The changelog workflow checks
  Dependabot's pull requests too, and a title passes only when the entry under `updates` that
  opened it sets a `commit-message` whose `prefix` gives a typed title. Without one, Dependabot
  picks a style from the repository's recent commits. It has written `Bump …` and
  `Build(deps): Bump …`, and the workflow fails both. Ask the user which type the titles carry:

  | `prefix` | Title                 |
  | -------- | --------------------- |
  | `chore`  | `chore(deps): bump …` |
  | `build`  | `build(deps): bump …` |

  The fragment the Dependabot workflow writes starts with `chore:` under either, so the answer
  changes the title and the commit subject only. Offer to add the block below, with the type the
  user chose, to every entry that has no `commit-message`, and to correct a `prefix` or a
  `prefix-development` that gives an untyped title. Leave an entry whose titles are typed already
  as it is, whichever type it uses. Change nothing without a yes.

  ```yaml
  updates:
    - package-ecosystem: <as the entry has it>
      commit-message:
        prefix: <chore or build>
        include: scope
  ```

  Check a prefix with `pnpm exec shipitto title`, which fails for a title that has no type:

  ```bash
  pnpm exec shipitto title "<prefix>(deps): bump example from 1.0.0 to 1.0.1"
  ```

  Dependabot reads the file from the default branch, so the setting takes effect once it is
  merged. For a pull request that is open already, edit the title to start with a type. The edit
  runs the workflow again.
- When the repository lints Markdown, a fragment fails a rule that wants a heading on the first
  line. Offer to switch that rule off for `.changelog/`, in the way the linter supports.
- When the repository has a formatter, run it on `CHANGELOG.md` and the scaffolded files once,
  and say what it changed.
- In a repository that uses pull requests, look at its other workflows that run on
  `pull_request`. Each runs on every push to a draft. Offer to make them wait until the pull
  request is ready, as shipitto's changelog workflow does: add `ready_for_review` to the
  trigger's types, and give each job an `if:` that skips a draft. `ready_for_review` is not one
  of the default types, so a workflow that only gets the `if:` never runs when the draft is
  marked ready. Change no workflow without a yes.

  ```yaml
  on:
    pull_request:
      types: [opened, ready_for_review, reopened, synchronize]

  jobs:
    test:
      if: ${{ github.event_name != 'pull_request' || !github.event.pull_request.draft }}
  ```

  The `event_name` test keeps the job running for the workflow's other triggers, such as a push
  to the default branch.

## 8. Publish on release

Ask whether a release publishes something: a package to a registry, a container image, build
output attached to the release, or a major tag (`v1`) that others refer to.

On a yes, copy the template from the installed package, and with the user uncomment the example
jobs that fit:

```bash
cp node_modules/@attenzione/shipitto/templates/workflows/publish.yml .github/workflows/publish.yml
```

| Job         | Does                                                         |
| ----------- | ------------------------------------------------------------ |
| `npm`       | Publishes the package to npm.                                |
| `docker`    | Builds a container image and pushes it to GitHub's registry. |
| `assets`    | Builds something and attaches it to the release.             |
| `major-tag` | Moves the major tag to the release.                          |

Adapt each job to the repository: its build command, and where it keeps the version when it has
no `package.json`. Then delete the `nothing` job and the examples left commented out. The npm job
publishes through npm's trusted publishing, with no token. Tell the user to add a trusted
publisher for the repository and `publish.yml` in the package's settings on npmjs.com. A package
not yet on npm has to publish its first version from a terminal, since npm takes a trusted
publisher only for a package that exists.

On a no, offer the template as it is, as a placeholder: its one job, `nothing`, has `if: false`
and never runs, and the examples stay commented out for later. On a no to that too, write no
file.

Never leave a `publish.yml` with every line commented out: GitHub fails a workflow file that has
no job, on every release.

**On a rerun**, act on what `.github/workflows/publish.yml` holds:

| What it holds                                         | What to do                                                                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| No file                                               | Ask as on a first run.                                                                                           |
| Every line commented out, as `init` wrote it to 1.2.0 | Tell the user it fails on every release. Offer to fill it as above, to swap in the placeholder, or to delete it. |
| The placeholder, with `nothing` as its only job       | Ask whether a release publishes something now. Change it only on a yes.                                          |
| Jobs that run                                         | The repository owns it: leave it as it is, unless the user names something new to publish.                       |

## 9. Rebuild the changelog from git history

Ask whether to rebuild the changelog and its fragments from the repository's history. The
rebuild replaces `CHANGELOG.md`, so the answer is the user's. Skip to step 10 on a no.

**On a rerun**, when `.changelog/releases/` holds a version, the changelog is shipitto's already:
skip this step unless the user asks for the rebuild.

### Find the releases

A release is a semver tag (`git tag --list --sort=version:refname`, with or without a `v`). In a
repository that never tagged, a release is each commit that changed the version in a version
file:

```bash
git log --reverse --format='%H %as' -G'<version pattern>' -- <version file>
git show <commit>:<version file>    # the version at that commit
```

Write the list down, oldest first, as version, commit and date (`git log -1 --format=%as <ref>`),
and show it to the user before writing anything.

### Keep the old changelog

```bash
mkdir -p .changelog/archive
git mv CHANGELOG.md .changelog/archive/CHANGELOG-<today>.md
pnpm exec shipitto init
```

The archived file stays a source for the wording of the entries.

### Write each release, oldest first

For each release, read what it contains:

```bash
git log --first-parent --reverse --format='%H %s' <previous release>..<this release>
gh pr view <N> --json title,body    # for a subject that ends in (#N)
```

Write one fragment per change into `.changelog/releases/<version>/`, named
`<type>-<short-kebab-summary>.md`, by the rules of the `changelog-fragment` skill:

- a commit with nothing to say on its own (a version bump, a formatting pass, a fix to a change
  made in the same release) gets no fragment, or becomes a sub-bullet of the change it serves;
- a dependency bump follows the `dependency-fragment` skill;
- state only what the commit, its pull request or the archived changelog supports. Where the
  history does not say why, leave the reason out.

Then check the fragments and write the section, naming the fragments newest first:

```bash
pnpm exec shipitto validate .changelog/releases/<version>/*.md
pnpm exec shipitto section <version> --date <YYYY-MM-DD> <newest fragment> ... <oldest fragment>
```

`section` puts the version at its place in `CHANGELOG.md`, newest version first, and writes over
the section when it runs again for the same version.

### Write what is not released yet

The commits after the last release become fragments in `.changelog/unreleased/`, by the same
rules. The next `release-it` run folds them in.

### Leave the tags alone

The rebuild creates no tag for a past version. Show the user the new `CHANGELOG.md` and the
number of fragments per version, and let them read it before it is committed.

## 10. Ship the setup

Commit the setup through the repository's own way of shipping: the `pull-request` skill, or
`commit` and `push` in a repository without pull requests. Its fragment:

```markdown
- build: adopt shipitto for changelog fragments, pull requests and releases
```

**On a rerun**, ship only when a file changed. A run that changed only settings on GitHub, such
as the labels or the merge settings, has nothing to ship. Otherwise the fragment is, with the
installed version of shipitto:

```markdown
- build: update the shipitto setup to <version>
```
