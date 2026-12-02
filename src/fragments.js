import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export const UNRELEASED_DIR = '.changelog/unreleased';
export const RELEASES_DIR = '.changelog/releases';

// Conventional commit types, accepted as the prefix of a top-level bullet.
export const TYPES = ['build', 'chore', 'ci', 'docs', 'feat', 'fix', 'perf', 'refactor', 'revert', 'style', 'test'];

// "feat: ", "feat(scope): " or, for a breaking change, "feat!: ", then the description. An entry,
// a commit subject and a pull request title all start this way.
export const TYPE_PREFIX = new RegExp(`^(${TYPES.join('|')})(\\([^)]+\\))?!?: \\S`);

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

const SUB_BULLET = /^\s+-(\s|$)/;

// Only the top-level bullets of a fragment reach CHANGELOG.md, one line each; its sub-bullets stay
// in the fragment. A headline wrapped onto indented lines is joined back into one line: those
// lines end at its first sub-bullet or blank line.
export function topLevelBullets(content) {
  const bullets = [];
  let wrapping = false;

  for (const line of content.split(/\r?\n/)) {
    if (line.startsWith('- ')) {
      bullets.push(line);
      wrapping = true;
    } else if (wrapping && /^\s+\S/.test(line) && !SUB_BULLET.test(line)) {
      bullets.push(`${bullets.pop().trimEnd()} ${line.trim()}`);
    } else {
      wrapping = false;
    }
  }

  return bullets.join('\n');
}

// A squash merge ends the commit's subject with the pull request's number: "fix: a thing (#12)".
const PULL_REQUEST = /\(#(\d+)\)$/;

// The fragments git added since the last release, newest first, as [name, pull request]. The pull
// request is the one whose squash merge added the fragment, or null when the subject names none.
function addedSinceRelease(cwd) {
  const tag = previousReleaseTag(cwd);
  let log = '';

  try {
    // One block per commit: "\x01", its subject, then the fragments it added.
    log = git(cwd, [
      'log',
      ...(tag ? [`${tag}..HEAD`] : []),
      '--diff-filter=A',
      '--format=%x01%s',
      '--name-only',
      '--',
      `${UNRELEASED_DIR}/*.md`,
    ]);
  } catch {
    // Not a git checkout, or no commit yet: every fragment counts as untracked.
  }

  const added = new Map();

  for (const block of log.split('\x01').slice(1)) {
    const [subject, ...files] = block.split('\n').map((line) => line.trim());
    const number = subject.match(PULL_REQUEST)?.[1];

    for (const file of files.filter((line) => line.startsWith(`${UNRELEASED_DIR}/`))) {
      const name = path.basename(file);
      // A fragment deleted and added again counts where it was added last.
      if (!added.has(name)) added.set(name, number ? Number(number) : null);
    }
  }

  return added;
}

// The unreleased fragments in the order git added them since the last release, newest first, as
// `{ name, pullRequest }`. Those git does not track yet follow, by name.
async function ordered(cwd) {
  const added = addedSinceRelease(cwd);

  let present;
  try {
    present = (await readdir(path.join(cwd, UNRELEASED_DIR))).filter(isFragment);
  } catch {
    return [];
  }

  const tracked = [...added].filter(([name]) => present.includes(name));
  const untracked = present.filter((name) => !added.has(name)).sort(compareBytes);

  return [
    ...tracked.map(([name, pullRequest]) => ({ name, pullRequest })),
    ...untracked.map((name) => ({ name, pullRequest: null })),
  ];
}

// The names of the unreleased fragments, in release order.
export async function unreleasedFragments(cwd) {
  return (await ordered(cwd)).map(({ name }) => name);
}

// The unreleased fragments in release order, each with its text and its pull request.
export async function unreleased(cwd) {
  return Promise.all(
    (await ordered(cwd)).map(async (fragment) => ({
      ...fragment,
      content: await readFile(path.join(cwd, UNRELEASED_DIR, fragment.name), 'utf8'),
    })),
  );
}

// The changelog entries of a fragment: its headlines, each ending with the pull request's number
// unless it already names it.
export function entryLines({ content, pullRequest }) {
  const lines = topLevelBullets(content).split('\n').filter(Boolean);
  if (!pullRequest) return lines;

  const named = new RegExp(`#${pullRequest}(?!\\d)`);
  return lines.map((line) => (named.test(line) ? line : `${line.trimEnd()} (#${pullRequest})`));
}
