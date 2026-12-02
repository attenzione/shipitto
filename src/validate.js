import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { TYPES, UNRELEASED_DIR, compareBytes, git, isFragment, unreleasedFragments } from './fragments.js';

const TOP_LEVEL_BULLET = /^- (.*)/;

// "feat: ", "feat(scope): " or, for a breaking change, "feat!: ".
const TYPE_PREFIX = new RegExp(`^(${TYPES.join('|')})(\\([^)]+\\))?!?: \\S`);

// A dependency list sits under a "chore: update …" bullet,
// one "  - name (old → new)" or "  - name (version)" entry per line.
const DEPENDENCY_HEADLINE = /^chore(\([^)]+\))?: update\b/;
const DEPENDENCY_ENTRY = /^ {2}- (\S+) \(\S+(?: → \S+)?\)$/;

// The problems of one fragment's text, as `{ line, message }`; `line` is absent for the whole file.
export function fragmentProblems(content) {
  const problems = [];
  let hasBullet = false;
  let inDependencyList = false;
  let previousDependency = null;

  content.split('\n').forEach((line, index) => {
    const number = index + 1;
    const dependency = inDependencyList && line.match(DEPENDENCY_ENTRY);

    if (dependency) {
      const name = dependency[1];
      if (previousDependency !== null && compareBytes(name, previousDependency) < 0) {
        problems.push({
          line: number,
          message: `Dependency entries are not sorted by name: "${name}" should come before "${previousDependency}".`,
        });
      }
      previousDependency = name;
      return;
    }

    const bullet = line.match(TOP_LEVEL_BULLET);

    if (bullet) {
      hasBullet = true;
      inDependencyList = DEPENDENCY_HEADLINE.test(bullet[1]);
      previousDependency = null;

      if (!TYPE_PREFIX.test(bullet[1])) {
        problems.push({
          line: number,
          message:
            `Entry does not start with a type. Expected one of ${TYPES.join(', ')}, ` +
            `then ": " and a description. Got: "${bullet[1].slice(0, 60)}"`,
        });
      }
      return;
    }

    // Detail under an entry is indented; anything else at the left margin is not an entry.
    if (line.trim() && !/^\s/.test(line)) {
      problems.push({
        line: number,
        message: 'Only entries ("- type: …"), indented detail under them and blank lines are allowed.',
      });
    }
  });

  if (!hasBullet) problems.push({ message: 'Fragment has no entry: no line starts with "- ".' });

  return problems;
}

// The fragments this branch adds or changes, against the point where it left `base`.
function changedFragments(cwd, base) {
  return git(cwd, ['diff', '--name-only', '--diff-filter=d', `${base}...HEAD`, '--', UNRELEASED_DIR])
    .split('\n')
    .filter((file) => file && isFragment(file));
}

export default async function validate(args, { cwd, env, stdout, stderr }) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    args,
    options: { base: { type: 'string' } },
  });

  let failed = false;

  // An annotation on GitHub Actions, a compiler-style line anywhere else.
  const report = (file, { line, message }) => {
    failed = true;
    if (env.GITHUB_ACTIONS === 'true') {
      stdout(`::error ${[file && `file=${file}`, line && `line=${line}`].filter(Boolean).join(',')}::${message}`);
    } else {
      stderr(`${[file, line].filter(Boolean).join(':') || 'shipitto'}: ${message}`);
    }
  };

  let files = positionals;

  if (values.base) {
    const changed = changedFragments(cwd, values.base);

    if (changed.length === 0) {
      report(null, {
        message:
          `No changelog fragment in ${UNRELEASED_DIR}/. Add one named after the branch, ` +
          'with at least one "- type: description" entry.',
      });
    }

    if (files.length === 0) files = changed;
  } else if (files.length === 0) {
    files = (await unreleasedFragments(cwd)).map((name) => `${UNRELEASED_DIR}/${name}`);
  }

  for (const file of files) {
    let content;

    try {
      content = await readFile(path.resolve(cwd, file), 'utf8');
    } catch (error) {
      report(file, { message: `Could not read the fragment: ${error.message}` });
      continue;
    }

    fragmentProblems(content).forEach((problem) => report(file, problem));
  }

  return failed ? 1 : 0;
}
