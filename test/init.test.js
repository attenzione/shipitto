import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loadConfig } from '../src/config.js';
import init from '../src/init.js';
import release from '../src/release.js';
import { commit, context, exists, makeRepo, read, run, write } from './helpers.js';

const FILES = [
  '.changelog/unreleased/.gitkeep',
  '.changelog/releases/.gitkeep',
  'CHANGELOG.md',
  '.shipitto.json',
  '.github/release.yml',
  '.github/workflows/changelog.yml',
  '.github/workflows/dependabot-fragment.yml',
  '.github/workflows/publish.yml',
];

describe('init', () => {
  it('scaffolds a repository', async () => {
    const cwd = makeRepo();
    const ctx = context(cwd);

    assert.equal(await init([], ctx), 0);
    assert.deepEqual(
      ctx.out,
      FILES.map((file) => `created  ${file}`),
    );
    assert.match(read(cwd, 'CHANGELOG.md'), /^# Changelog\n[\s\S]*\n## \[Unreleased\]\n/);
    assert.deepEqual(await loadConfig(cwd), {
      pullRequests: { draft: true },
      versionFiles: [{ path: 'package.json' }],
    });
  });

  it('leaves every file that exists as it is', async () => {
    const cwd = makeRepo({ '.shipitto.json': '{"pullRequests": false}\n', 'CHANGELOG.md': '# Mine\n' });
    const ctx = context(cwd);

    await init([], ctx);
    assert.equal(read(cwd, 'CHANGELOG.md'), '# Mine\n');
    assert.equal(read(cwd, '.shipitto.json'), '{"pullRequests": false}\n');
    assert.ok(ctx.out.includes('exists   CHANGELOG.md'));

    const again = context(cwd);
    await init([], again);
    assert.deepEqual(
      again.out,
      FILES.map((file) => `exists   ${file}`),
    );
  });

  it('names the default branch in the Dependabot workflow', async () => {
    const cwd = makeRepo();
    run(cwd, ['checkout', '--quiet', '-b', 'trunk']);
    await init([], context(cwd));

    assert.match(read(cwd, '.github/workflows/dependabot-fragment.yml'), /\n {4}branches: \[trunk\]\n/);
  });

  it('writes a publish workflow with every line commented out', async () => {
    const cwd = makeRepo({}, { git: false });
    await init([], context(cwd));

    const lines = read(cwd, '.github/workflows/publish.yml').split('\n');
    assert.deepEqual(
      lines.filter((line) => line.trim() && !line.startsWith('#')),
      [],
    );
    assert.ok(lines.includes('#     types: [released]'));
  });

  it('leaves a repository that can be released', async () => {
    const cwd = makeRepo();
    await init([], context(cwd));
    commit(cwd, { 'package.json': '{"version": "0.0.0"}\n' });
    write(cwd, { '.changelog/unreleased/feat-first.md': '- feat: the first release\n' });
    const ctx = context(cwd);

    assert.equal(await release(['minor', '--date', '2026-01-01'], ctx), 0);
    assert.equal(ctx.out[0], '0.1.0');
    assert.match(
      read(cwd, 'CHANGELOG.md'),
      /\n## \[Unreleased\]\n[\s\S]*\n## \[0\.1\.0\] - 2026-01-01\n\n- feat: the first release\n$/,
    );
    assert.equal(exists(cwd, '.changelog/releases/0.1.0/feat-first.md'), true);
    assert.equal(exists(cwd, '.changelog/releases/.gitkeep'), true);
  });
});
