import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CHANGELOG_FILE } from './changelog.js';
import { CONFIG_FILE } from './config.js';
import { git, RELEASES_DIR, UNRELEASED_DIR } from './fragments.js';

const TEMPLATES = fileURLToPath(new URL('../templates/', import.meta.url));

// What `init` replaces with the default branch's name. A template stays valid YAML with it, so a
// formatter leaves it alone.
const PLACEHOLDER = '__defaultBranch__';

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

// The branch pull requests are opened against: the remote's default, else the one checked out.
function defaultBranch(cwd) {
  for (const args of [
    ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'],
    ['symbolic-ref', '--short', 'HEAD'],
  ]) {
    try {
      return git(cwd, args).replace(/^origin\//, '');
    } catch {
      // No remote yet, or not a git checkout: try the next one.
    }
  }

  return 'main';
}

// Scaffolds a repository for shipitto. A file that exists is left as it is.
export default async function init(_args, { cwd, stdout }) {
  const branch = defaultBranch(cwd);

  for (const [file, template] of FILES) {
    const target = path.join(cwd, file);

    if (existsSync(target)) {
      stdout(`exists   ${file}`);
      continue;
    }

    const content = template ? await readFile(path.join(TEMPLATES, template), 'utf8') : '';

    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content.replaceAll(PLACEHOLDER, branch));
    stdout(`created  ${file}`);
  }

  return 0;
}
