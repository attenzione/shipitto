import { execFileSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

export const UNRELEASED_DIR = '.changelog/unreleased';
export const RELEASES_DIR = '.changelog/releases';

// Conventional commit types, accepted as the prefix of a top-level bullet.
export const TYPES = ['build', 'chore', 'ci', 'docs', 'feat', 'fix', 'perf', 'refactor', 'revert', 'style', 'test'];

// A release tag is "v" and a version. A moving major tag such as "v1" is not one.
const RELEASE_TAG = 'v[0-9]*.[0-9]*.[0-9]*';

// A fragment is named after its branch, with every `/` flattened to `-`.
export function fragmentPath(branch) {
  return `${UNRELEASED_DIR}/${branch.replaceAll('/', '-')}.md`;
}

export function isFragment(name) {
  return name.endsWith('.md');
}

// Byte order, the same as `LC_ALL=C sort`: `@` and `_` land where a locale-aware sort would not.
export function compareBytes(a, b) {
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}

export function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export function previousReleaseTag(cwd) {
  try {
    return git(cwd, ['describe', '--tags', '--abbrev=0', '--match', RELEASE_TAG]);
  } catch {
    return null;
  }
}

// Only the top-level bullets of a fragment reach CHANGELOG.md; its sub-bullets stay in the fragment.
export function topLevelBullets(content) {
  return (content.match(/^- .*/gm) || []).join('\n');
}

// The unreleased fragments in the order git added them since the last release, newest first.
// Those git does not track yet follow, by name.
export async function unreleasedFragments(cwd) {
  const tag = previousReleaseTag(cwd);
  let log = '';

  try {
    log = git(cwd, [
      'log',
      ...(tag ? [`${tag}..HEAD`] : []),
      '--diff-filter=A',
      '--format=',
      '--name-only',
      '--',
      `${UNRELEASED_DIR}/*.md`,
    ]);
  } catch {
    // Not a git checkout, or no commit yet: every fragment counts as untracked.
  }

  const tracked = [
    ...new Set(
      log
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith(`${UNRELEASED_DIR}/`))
        .map((line) => path.basename(line)),
    ),
  ];

  let present;
  try {
    present = (await readdir(path.join(cwd, UNRELEASED_DIR))).filter(isFragment);
  } catch {
    return [];
  }

  const untracked = present.filter((name) => !tracked.includes(name)).sort(compareBytes);
  return [...tracked.filter((name) => present.includes(name)), ...untracked];
}
