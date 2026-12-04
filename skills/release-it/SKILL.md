---
name: release-it
description: 'Release a new version: ask for the version bump, write the version files and CHANGELOG.md from the unreleased changelog fragments, open the release pull request, and, once it is merged, tag v<version> and publish the GitHub Release. Use when: the user says "release", "release it", "cut a release", "ship a version" or "finish the release", or asks to bump the version or tag a release. In a repository without pull requests, or one that releases straight to the default branch, it commits, tags and publishes in one run. Trigger words: release, release it, cut a release, new version, version bump, bump version, tag release, publish release, finish the release.'
---

# Release it

A release turns the unreleased changelog fragments into a version: the version files and
`CHANGELOG.md` change in one commit, the tag `v<version>` marks it, and a GitHub Release
publishes it. In a repository that releases through pull requests the release takes two runs of
this skill, with the merge of the release pull request between them.

## Decide which run this is

```bash
git fetch origin --tags
gh repo view --json defaultBranchRef -q .defaultBranchRef.name   # the default branch, below <default>
pnpm exec shipitto status                                        # the version, and how work and releases ship
gh pr list --state open --json number,url,headRefName -q '.[] | select(.headRefName | startswith("release/"))'
gh pr list --state merged --limit 20 --json number,url,headRefName,mergeCommit -q '.[] | select(.headRefName | startswith("release/"))'
```

Take the first row that fits:

| Situation                                                                                                                     | Run                                                             |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `status` reports pull requests as off, or releases that ship straight to the default branch                                   | [Release without pull requests](#release-without-pull-requests) |
| A pull request from a `release/` branch is open                                                                               | Report its URL and stop. Merging it is the user's step.         |
| The newest merged `release/<version>` pull request names the version `status` prints, and the tag `v<version>` does not exist | [Finish](#finish-tag-and-publish)                               |
| Anything else                                                                                                                 | [Start](#start-open-the-release-pull-request)                   |

Check for the tag on both sides: `git tag --list "v<version>"` and
`git ls-remote --tags origin "v<version>"`.

## Start: open the release pull request

### 1. Check the starting point

Stop and report unless all of these hold:

- `<default>` is checked out;
- `git status --porcelain` prints nothing;
- the branch is level with `origin/<default>`. When it is only behind, run `git pull --ff-only`.
  When it is ahead, it holds unpushed commits: stop.
- `gh auth status` succeeds.

### 2. Show what the release holds

```bash
pnpm exec shipitto validate   # every unreleased fragment
pnpm exec shipitto status
```

Show the user the unreleased entries. A fragment that fails validation is fixed first, in its
wording only. With no unreleased fragment, say so and ask whether to release anyway. On a
prerelease that is no reason to ask: the final version takes in the entries of the prereleases
before it.

### 3. Ask for the bump

`status` prints the three candidate versions and suggests one: major for an entry marked
breaking with `!` (minor while the version is below 1.0.0), minor for a `feat` entry, otherwise
patch. Ask the user to choose patch, minor or major, showing the version each one gives, with
the suggested one first. The user may name an explicit version in place of a bump.

A prerelease is the user's to ask for: `--pre <id>` beside the bump gives the first one, so
`minor --pre rc` turns `1.2.3` into `1.3.0-rc.1`. While the version is a prerelease, `status`
prints two versions in place of the three: `pre`, the next prerelease, and `final`, the version
they lead to. Ask the user to choose between those two. A bare `patch`, `minor` or `major` is
refused there.

Never choose the bump for the user.

### 4. Write the release

```bash
pnpm exec shipitto release <patch|minor|major|x.y.z>
pnpm exec shipitto release <patch|minor|major> --pre <id>   # the first prerelease
pnpm exec shipitto release <pre|final>                      # the next prerelease, or the version they lead to
```

The command writes the new version to the version files, adds the version's section to
`CHANGELOG.md`, and moves the fragments to `.changelog/releases/<version>/`. It prints the new
version on the first line, then the released entries. An entry ends with the number of the pull
request that added its fragment, such as `(#12)`, where a squash merge recorded it. It refuses a version below the current
one. With `--dry-run` it makes every check and prints the same, and writes nothing: use it to
show the user a release before it is written.

A final version takes in the prereleases before it: their entries follow its own in its section,
their sections leave `CHANGELOG.md`, and their fragments move to its directory.

### 5. Do the repository's own release steps

Read the release section of the repository's `AGENTS.md` or `CLAUDE.md` and do each step it
lists: regenerate a file that is built from a version file, refresh a lockfile that records the
package's own version, write a release note for a store. A repository with no such section has
no extra steps.

Then run the repository's checks, as the `pull-request` skill describes them. When a formatter
reports the files this run changed, fix the formatting and leave the content alone.

### 6. Open the release pull request

```bash
git checkout -b release/<version>
git status --short     # expect the version files, CHANGELOG.md, .changelog/ and the files step 5 changed
git add <those files>
git commit -m "chore: release v<version>"
git push -u origin release/<version>
gh label create release --description "Release pull request" --color 0E8A16   # only when the label is missing
gh pr create --base <default> --assignee @me --label release --title "chore: release v<version>" --body-file <file>
```

The body is one sentence, `Release v<version>.`, then a `## Changes` heading and the released
entries, which `pnpm exec shipitto notes <version>` prints. The pull request is opened ready for
review, whatever the `draft` setting says, so that the checks run on it. A file that `git status`
lists and the release did not cause is reported, not committed.

### 7. Hand over

Report the pull request's URL and stop. Tell the user to merge it and run this skill again to
tag and publish. Merge it yourself only when the user asks.

## Finish: tag and publish

### 1. Find the release commit

```bash
git checkout <default>
git pull --ff-only
git merge-base --is-ancestor <merge commit> HEAD   # the mergeCommit.oid of the release pull request
```

The tag goes on the merge commit of the release pull request, not on `HEAD`: other pull requests
may have merged since.

### 2. Confirm once

Tell the user what is about to happen, and wait for a yes: the tag `v<version>` on
`<short commit>`, its push, and the GitHub Release. Name the workflows that a tag or a release
starts in this repository (look in `.github/workflows/` for `tags:` and `release:` triggers),
since a publish cannot be taken back. A workflow that runs on `release: types: [released]` does
not run for a prerelease; say so when the version is one.

### 3. Tag

Write the tag message to a temporary file: the line `Release v<version>`, an empty line, then the
output of `pnpm exec shipitto notes <version> --plain`.

```bash
git tag -a v<version> <merge commit> -F <file>
git push origin v<version>
```

### 4. Publish the GitHub Release

```bash
gh release create v<version> --verify-tag --title "v<version>" --generate-notes
```

GitHub writes the description from the pull requests merged since the previous release.
`.github/release.yml` leaves the release pull request out and groups the rest by label.

- For a prerelease, add `--prerelease`.
- For a final version that follows prereleases, add `--notes-start-tag v<previous final version>`,
  so that the description covers what the prereleases held and not only what came after the
  last of them. `git tag --list 'v[0-9]*' --sort=-v:refname` lists the tags, newest first; the
  previous final version is the first one below this version with no `-` in it.

### 5. Report

Give the release's URL, and list the workflow runs it started: `gh run list --limit 5`.

## Release without pull requests

With `"pullRequests": false`, or `"releases": false` inside `pullRequests`, the release is one
run. The second keeps pull requests for the work and commits only the release to `<default>`:

1. Do steps 1 to 5 of Start.
2. Commit on `<default>`: `git add <the release's files>`, then
   `git commit -m "chore: release v<version>"`.
3. Confirm once, as in step 2 of Finish, adding that the commit is pushed to `<default>`.
4. Push, tag and push the tag:

   ```bash
   git push origin <default>
   git tag -a v<version> -F <file>
   git push origin v<version>
   ```

5. Publish the GitHub Release with the changelog entries as its description, followed by what
   GitHub generates:

   ```bash
   gh release create v<version> --verify-tag --title "v<version>" --notes-file <entries file> --generate-notes
   ```

   The entries file holds the output of `pnpm exec shipitto notes <version>`. GitHub's generated
   description lists pull requests only, so a repository without them gets little from it. Add
   `--prerelease` for a prerelease, and `--notes-start-tag` for a final version that follows
   prereleases, as step 4 of Finish describes.

A default branch whose rules refuse a direct push rejects the push in step 4. Report it and stop:
the release commit is still only local, and no tag exists. Do not work around the rule. The user
either allows the push or sets `"releases"` back to `true` and releases through a pull request.

## Rules

- A release tag is never moved and never deleted, and a published release is never edited to
  point elsewhere. A wrong release is followed by a new version.
- When a step fails after the tag is pushed, report exactly what exists (commit, tag, release)
  and stop. Do not repair by rewriting.
- The commit and the pull request carry no co-author trailer and no attribution footer.
