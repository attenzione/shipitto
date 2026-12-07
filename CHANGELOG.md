# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), with each entry
carrying its type as a prefix, and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

_Incoming fragments: see [.changelog/unreleased/](.changelog/unreleased/)_

## [1.2.1] - 2026-12-08

- chore: update dependencies (4) (#33)
- fix: the publish workflow is no longer written with every line commented out, a file GitHub fails on every release (#31)
- ci: actionlint checks this repository's workflows on every pull request (#30)
- chore: update dependencies (3) (#29)

## [1.2.0] - 2026-12-04

- feat: the setup skill, run again, checks a repository's setup against the installed shipitto and offers each update (#27)
- feat: a release can skip the release pull request, with `"releases": false` in `pullRequests` (#26)
- docs: the changelog-fragment skill says a headline lists no specifics inline (#25)
- fix: the Dependabot workflow's fragment commit is signed, so a default branch that requires signed commits accepts the pull request (#24)
- chore: markdownlint configs at the root and in `.changelog/`: no line-length rule, duplicate headings flagged only among siblings, and fragments may start without a heading (#23)
- feat: the setup skill checks the Dependabot configuration and offers the `commit-message` setting that gives its pull requests typed titles (#22)

## [1.1.1] - 2026-12-03

- fix: the Dependabot workflow runs on `pull_request`, so a public repository needs no Actions policy for it (#20)

## [1.1.0] - 2026-12-03

- feat: the setup skill offers to run the repository's workflows only on pull requests ready for review (#18)
- feat: read the config as JSONC, from `.shipitto.json` or `.shipitto.jsonc` (#17)

## [1.0.0] - 2026-12-02

- feat: the publish template's npm job publishes through npm's trusted publishing, with no token to store or renew (#15)
- feat: prereleases are released as a train that the final version folds: `release minor --pre rc` starts one, `release pre` continues it and `release final` ends it (#13)
- feat: a changelog entry ends with the number of the pull request that added its fragment, such as `(#12)`
- feat: `shipitto release --dry-run` makes every check and prints the version and the entries a release would write, and writes nothing (#11)
- fix: `shipitto release` refuses a version below the current one, where `release 0.0.1` on a `1.0.0` repository was accepted (#11)
- feat: the fragment check fails a pull request whose title does not start with a type, since a squash merge makes the title the commit subject (#10)
- fix: an entry wrapped onto indented lines reaches `CHANGELOG.md` whole, where a release kept its first line and dropped the rest (#9)
- test: a test holds every `@v<major>` reference to the reusable workflows to one major, which is the package's own from 1.0.0 on (#8)
- fix: `shipitto <command> --help` prints the usage and runs nothing, where `shipitto init --help` scaffolded the repository (#7)
- feat: the Dependabot workflow takes an optional `token` secret to push the fragment with, so the pull request's checks run on the fragment commit (#5)
- fix: `shipitto init` asks the remote for its default branch when `origin/HEAD` is not set, rather than taking the branch checked out (#4)
- build: format the repository with dprint, single quotes preferred (#3)
- fix: label a pull request by what the change does, so a repaired test suite gets `bug` and `ci` (#2)
- test: read the CLI's output the same way under GitHub Actions as on a developer's machine, so the suite passes in CI (#1)
- feat: ship code to GitHub with one CLI, eight agent skills and two reusable workflows
