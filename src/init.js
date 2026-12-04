import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { CHANGELOG_FILE } from './changelog.js';
import { CONFIG_FILE, CONFIG_FILES } from './config.js';
import { git, RELEASES_DIR, UNRELEASED_DIR } from './fragments.js';

const TEMPLATES = fileURLToPath(new URL('../templates/', import.meta.url));

// What `init` replaces with the default branch's name. Neither YAML nor Markdown reads anything
// into it, so a formatter leaves it alone in any template.
const PLACEHOLDER = 'SHIPITTO_DEFAULT_BRANCH';

// What a repository needs, as [path in the repository, template]. An empty file has no template.
const FILES = [
  [`${UNRELEASED_DIR}/.gitkeep`, null],
  [`${RELEASES_DIR}/.gitkeep`, null],
  [CHANGELOG_FILE, 'CHANGELOG.md'],
  [CONFIG_FILE, 'shipitto.json'],
  ['.github/release.yml', 'release.yml'],
  ['.github/workflows/changelog.yml', 'workflows/changelog.yml'],
  ['.github/workflows/dependabot-fragment.yml', 'workflows/dependabot-fragment.yml'],
  ['.github/workflows/publish.yml', 'workflows/publish.yml'],
];

// The default branch as the remote reports it. A repository that was pushed but never cloned or
// fetched has no origin/HEAD, and only the remote knows. Git may not ask for credentials, and a
// remote that does not answer in time is given up on.
function remoteHead(cwd) {
  const out = execFileSync('git', ['ls-remote', '--symref', 'origin', 'HEAD'], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 10_000,
  });

  return out.match(/^ref: refs\/heads\/(\S+)\tHEAD$/m)?.[1];
}

// The branch pull requests are opened against, and where it was found: the remote's default as
// the last fetch recorded it, then as the remote reports it, then the branch checked out.
function defaultBranch(cwd) {
  const lookups = [
    [
      'from origin/HEAD',
      () => git(cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).replace(/^origin\//, ''),
    ],
    ['from the remote origin', () => remoteHead(cwd)],
    ['checked out, origin names no default', () => git(cwd, ['symbolic-ref', '--short', 'HEAD'])],
  ];

  for (const [source, lookup] of lookups) {
    try {
      const name = lookup();
      if (name) return { name, source };
    } catch {
      // No remote, no answer from it, or not a git checkout: try the next one.
    }
  }

  return { name: 'main', source: 'assumed, no git branch found' };
}

// A branch name as a YAML scalar: as it is when YAML reads nothing into it, quoted otherwise. A
// comma would split it in a flow sequence such as `branches: [main]`.
function yamlScalar(name) {
  return /^[A-Za-z][\w./-]*$/.test(name) ? name : JSON.stringify(name);
}

// What `init` prints when every file exists: the repository was set up before, and only the setup
// skill checks those files against the version installed.
export const SET_UP = 'setup    every file exists. Run the shipitto-setup skill to check them against this version.';

// Scaffolds a repository for shipitto. A file that exists is left as it is. The default branch is
// looked up only for a template that names it, so a rerun asks no remote.
export default async function init(args, { cwd, stdout }) {
  // It takes no argument: one it does not know stops the run before anything is written.
  parseArgs({ args, options: {} });

  let branch;
  let created = 0;

  for (const [file, template] of FILES) {
    const target = path.join(cwd, file);
    // The config counts as there under either of its names.
    const present = (file === CONFIG_FILE ? CONFIG_FILES : [file]).find((name) => existsSync(path.join(cwd, name)));

    if (present) {
      stdout(`exists   ${present}`);
      continue;
    }

    let content = template ? await readFile(path.join(TEMPLATES, template), 'utf8') : '';
    const namesBranch = content.includes(PLACEHOLDER);

    if (namesBranch) {
      branch ??= defaultBranch(cwd);
      // A function, so that `$&` and the like in a branch name are not read as patterns.
      content = content.replaceAll(PLACEHOLDER, () => yamlScalar(branch.name));
    }

    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
    created++;
    stdout(`created  ${file}`);
    if (namesBranch) stdout(`branch   ${branch.name} (${branch.source})`);
  }

  if (created === 0) stdout(SET_UP);

  return 0;
}
