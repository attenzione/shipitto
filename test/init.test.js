import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loadConfig } from '../src/config.js';
import init, { SET_UP } from '../src/init.js';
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

const DEPENDABOT = '.github/workflows/dependabot-fragment.yml';

describe('init', () => {
  it('scaffolds a repository', async () => {
    const cwd = makeRepo();
    const ctx = context(cwd);

    assert.equal(await init([], ctx), 0);
    assert.deepEqual(
      ctx.out,
      FILES.flatMap((file) =>
        file === DEPENDABOT
          ? [`created  ${file}`, 'branch   main (checked out, origin names no default)']
          : [`created  ${file}`]
      ),
    );
    assert.match(read(cwd, 'CHANGELOG.md'), /^# Changelog\n[\s\S]*\n## \[Unreleased\]\n/);
    assert.deepEqual(await loadConfig(cwd), {
      pullRequests: { draft: true, releases: true },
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
    assert.equal(ctx.out.includes(SET_UP), false);

    const again = context(cwd);
    await init([], again);
    assert.deepEqual(again.out, [...FILES.map((file) => `exists   ${file}`), SET_UP]);
  });

  it('takes .shipitto.jsonc for the config', async () => {
    const cwd = makeRepo({ '.shipitto.jsonc': '{ "pullRequests": false, }\n' });
    const ctx = context(cwd);

    await init([], ctx);
    assert.ok(ctx.out.includes('exists   .shipitto.jsonc'));
    assert.equal(exists(cwd, '.shipitto.json'), false);
    assert.equal(read(cwd, '.shipitto.jsonc'), '{ "pullRequests": false, }\n');
  });

  it('refuses an argument and writes nothing', async () => {
    for (const args of [['--force'], ['docs']]) {
      const cwd = makeRepo({}, { git: false });
      const ctx = context(cwd);

      await assert.rejects(init(args, ctx));
      assert.deepEqual(ctx.out, []);
      assert.equal(exists(cwd, 'CHANGELOG.md'), false);
    }
  });

  it('names the default branch in the Dependabot workflow', async () => {
    const cwd = makeRepo();
    run(cwd, ['checkout', '--quiet', '-b', 'trunk']);
    await init([], context(cwd));

    assert.match(read(cwd, DEPENDABOT), /\n {4}branches: \[trunk\]\n/);
  });

  it('asks the remote for its default branch when origin/HEAD is not set', async () => {
    const remote = makeRepo({}, { git: false });
    run(remote, ['init', '--quiet', '--bare', '--initial-branch=main']);
    const cwd = makeRepo();
    commit(cwd, { 'README.md': '# Repo\n' });
    run(cwd, ['remote', 'add', 'origin', remote]);
    run(cwd, ['push', '--quiet', '--set-upstream', 'origin', 'main']);
    run(cwd, ['checkout', '--quiet', '-b', 'chore/shipitto']);
    const ctx = context(cwd);

    await init([], ctx);
    assert.match(read(cwd, DEPENDABOT), /\n {4}branches: \[main\]\n/);
    assert.ok(ctx.out.includes('branch   main (from the remote origin)'));
  });

  it('quotes a branch name that YAML would read differently', async () => {
    const cwd = makeRepo();
    run(cwd, ['checkout', '--quiet', '-b', 'release,$&']);
    await init([], context(cwd));

    assert.match(read(cwd, DEPENDABOT), /\n {4}branches: \["release,\$&"\]\n/);
  });

  it('leaves no placeholder in any file it writes', async () => {
    const cwd = makeRepo();
    await init([], context(cwd));

    for (const file of FILES) {
      assert.doesNotMatch(read(cwd, file), /SHIPITTO_DEFAULT_BRANCH/, file);
    }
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
