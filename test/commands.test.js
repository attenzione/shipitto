import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import fragment from '../src/fragment.js';
import notes from '../src/notes.js';
import section from '../src/section.js';
import status from '../src/status.js';
import title from '../src/title.js';
import { CHANGELOG, commit, context, makeRepo, read, run, write } from './helpers.js';

const RELEASED =
  `${CHANGELOG}\n## [1.1.0] - 2026-02-02\n\n- feat: add \`two\`\n- fix: three\n\n## [1.0.0] - 2026-01-01\n\n- feat: one\n`;

describe('fragment', () => {
  it('prints the path for the current branch', async () => {
    const cwd = makeRepo();
    commit(cwd, { 'README.md': 'x\n' });
    run(cwd, ['checkout', '--quiet', '-b', 'feat/api/new-thing']);
    const ctx = context(cwd);

    assert.equal(await fragment([], ctx), 0);
    assert.deepEqual(ctx.out, ['.changelog/unreleased/feat-api-new-thing.md']);
  });

  it('prints the path for a named branch', async () => {
    const ctx = context(makeRepo({}, { git: false }));

    assert.equal(await fragment(['--branch', 'fix/thing'], ctx), 0);
    assert.deepEqual(ctx.out, ['.changelog/unreleased/fix-thing.md']);
  });
});

describe('notes', () => {
  it('prints the entries of a version', async () => {
    const ctx = context(makeRepo({ 'CHANGELOG.md': RELEASED }, { git: false }));

    assert.equal(await notes(['1.1.0'], ctx), 0);
    assert.deepEqual(ctx.out, ['- feat: add `two`\n- fix: three']);
  });

  it('accepts the tag in place of the version, and drops code spans with --plain', async () => {
    const ctx = context(makeRepo({ 'CHANGELOG.md': RELEASED }, { git: false }));

    assert.equal(await notes(['v1.1.0', '--plain'], ctx), 0);
    assert.deepEqual(ctx.out, ['- feat: add two\n- fix: three']);
  });

  it('fails for a version the changelog does not have', async () => {
    const ctx = context(makeRepo({ 'CHANGELOG.md': RELEASED }, { git: false }));

    assert.equal(await notes(['2.0.0'], ctx), 1);
    assert.deepEqual(ctx.err, ['Error: CHANGELOG.md has no 2.0.0 section.']);
  });
});

describe('section', () => {
  it('writes a section from the fragments given, in that order', async () => {
    const cwd = makeRepo(
      {
        '.changelog/releases/0.9.0/a.md': '- fix: older\n  - detail\n',
        '.changelog/releases/0.9.0/b.md': '- feat: newer\n',
        'CHANGELOG.md': RELEASED,
      },
      { git: false },
    );
    const ctx = context(cwd);

    assert.equal(
      await section([
        '0.9.0',
        '--date',
        '2025-12-01',
        '.changelog/releases/0.9.0/b.md',
        '.changelog/releases/0.9.0/a.md',
      ], ctx),
      0,
    );
    assert.equal(read(cwd, 'CHANGELOG.md'), `${RELEASED}\n## [0.9.0] - 2025-12-01\n\n- feat: newer\n- fix: older\n`);
  });

  it('takes the fragments filed under the version when none is given, and writes over the section', async () => {
    const cwd = makeRepo(
      {
        '.changelog/releases/1.0.0/b.md': '- feat: b\n',
        '.changelog/releases/1.0.0/a.md': '- feat: a\n',
        'CHANGELOG.md': RELEASED,
      },
      { git: false },
    );

    assert.equal(await section(['1.0.0', '--date', '2026-01-02'], context(cwd)), 0);
    assert.equal(
      read(cwd, 'CHANGELOG.md'),
      RELEASED.replace('2026-01-01\n\n- feat: one', '2026-01-02\n\n- feat: a\n- feat: b'),
    );
  });

  it('fails without a date, a version or entries', async () => {
    const cwd = makeRepo({ 'CHANGELOG.md': RELEASED }, { git: false });

    const usage = context(cwd);
    assert.equal(await section(['1.0.0'], usage), 1);
    assert.match(usage.err[0], /^Usage: shipitto section/);

    const version = context(cwd);
    assert.equal(await section(['one', '--date', '2026-01-01'], version), 1);
    assert.match(version.err[0], /is not a semver version/);

    const empty = context(cwd);
    assert.equal(await section(['3.0.0', '--date', '2026-01-01'], empty), 1);
    assert.match(empty.err[0], /no entries found for 3\.0\.0/);
  });
});

describe('status', () => {
  function repo(version, fragments = {}) {
    const cwd = makeRepo();
    commit(cwd, { '.changelog/unreleased/.gitkeep': '', 'package.json': `{"version": "${version}"}\n` });
    write(cwd, fragments);
    return cwd;
  }

  async function json(cwd) {
    const ctx = context(cwd);
    assert.equal(await status(['--json'], ctx), 0);
    return JSON.parse(ctx.out[0]);
  }

  it('prints the version, the entries and the candidate versions', async () => {
    const cwd = repo('1.2.3', {
      '.changelog/unreleased/a.md': '- fix: mend a thing\n  - detail\n',
      '.changelog/unreleased/b.md': '- feat: add a thing\n',
    });
    const ctx = context(cwd);

    assert.equal(await status([], ctx), 0);
    assert.equal(
      ctx.out[0],
      [
        'Version: 1.2.3',
        'Pull requests: on, opened as drafts',
        '',
        'Unreleased (2 fragments):',
        '- fix: mend a thing',
        '- feat: add a thing',
        '',
        'Suggested bump: minor',
        '  patch  1.2.4',
        '  minor  1.3.0',
        '  major  2.0.0',
      ].join('\n'),
    );
  });

  it('prints a wrapped headline as the one entry a release would write', async () => {
    const cwd = repo('1.2.3', {
      '.changelog/unreleased/a.md': '- feat: add a thing that takes\n  two lines to say\n  - detail\n',
    });

    assert.deepEqual((await json(cwd)).entries, ['- feat: add a thing that takes two lines to say']);
  });

  it('prints each entry with its pull request, as a release would write it', async () => {
    const cwd = repo('1.2.3');
    commit(cwd, { '.changelog/unreleased/a.md': '- fix: mend a thing\n' }, 'fix: mend a thing (#31)');
    const ctx = context(cwd);

    assert.deepEqual((await json(cwd)).entries, ['- fix: mend a thing (#31)']);
    assert.equal(await status([], ctx), 0);
    assert.match(ctx.out[0], /\nUnreleased \(1 fragment\):\n- fix: mend a thing \(#31\)\n/);
  });

  it('suggests a patch for fixes and for nothing at all', async () => {
    assert.equal((await json(repo('1.2.3', { '.changelog/unreleased/a.md': '- fix: mend\n' }))).suggested, 'patch');

    const empty = await json(repo('1.2.3'));
    assert.equal(empty.suggested, 'patch');
    assert.deepEqual(empty.entries, []);
  });

  it('suggests a major release for a breaking change, and a minor one below 1.0', async () => {
    const fragments = { '.changelog/unreleased/a.md': '- refactor(api)!: drop the old way\n' };

    assert.equal((await json(repo('1.2.3', fragments))).suggested, 'major');
    assert.equal((await json(repo('0.2.3', fragments))).suggested, 'minor');
  });

  it('offers the next prerelease and the final version on a prerelease', async () => {
    const cwd = repo('1.3.0-rc.1', { '.changelog/unreleased/a.md': '- feat!: break a thing\n' });
    const ctx = context(cwd);

    assert.equal(await status([], ctx), 0);
    assert.equal(
      ctx.out[0],
      [
        'Version: 1.3.0-rc.1',
        'Pull requests: on, opened as drafts',
        '',
        'Unreleased (1 fragment):',
        '- feat!: break a thing',
        '',
        'Prerelease of 1.3.0:',
        '  pre    1.3.0-rc.2',
        '  final  1.3.0',
      ].join('\n'),
    );

    const state = await json(cwd);
    assert.deepEqual(state.next, { pre: '1.3.0-rc.2', final: '1.3.0' });
    assert.equal(state.suggested, null);
  });

  it('reports how the repository ships', async () => {
    const cwd = repo('1.2.3', { '.shipitto.json': '{"pullRequests": false}\n' });
    const ctx = context(cwd);

    assert.equal((await json(cwd)).pullRequests, false);
    await status([], ctx);
    assert.match(ctx.out[0], /\nPull requests: off, work ships straight to the default branch\n/);
    assert.match(ctx.out[0], /\nUnreleased: nothing\n/);
  });

  it('reports releases that ship straight to the default branch', async () => {
    const cwd = repo('1.2.3', { '.shipitto.json': '{"pullRequests": {"releases": false}}\n' });
    const ctx = context(cwd);

    assert.deepEqual((await json(cwd)).pullRequests, { draft: true, releases: false });
    await status([], ctx);
    assert.match(
      ctx.out[0],
      /\nPull requests: on, opened as drafts; releases ship straight to the default branch\n/,
    );
  });
});

describe('title', () => {
  async function check(args, env = {}) {
    const ctx = context(makeRepo({}, { git: false }), env);
    return { code: await title(args, ctx), ...ctx };
  }

  it('accepts a title that starts with a type', async () => {
    for (
      const text of [
        'feat: add a thing',
        'fix(api): mend another',
        'refactor!: drop the old way',
        'chore(deps)!: bump a thing from 1 to 2',
        'chore: release v1.2.3',
      ]
    ) {
      const { code, err, out } = await check([text]);

      assert.equal(code, 0, text);
      assert.deepEqual([err, out], [[], []]);
    }
  });

  it('fails a title without a type, and names the types', async () => {
    for (const text of ['Add a thing', 'feature: add a thing', 'feat:add a thing', 'feat: ', 'Fix: a thing']) {
      const { code, err, out } = await check([text]);

      assert.equal(code, 1, text);
      assert.deepEqual(out, []);
      assert.equal(
        err[0],
        'shipitto: Title does not start with a type. Expected one of build, chore, ci, docs, feat, fix, perf, '
          + `refactor, revert, style, test, then ": " and a description. Got: "${text}"`,
      );
    }
  });

  it('reads a title that starts with a dash after "--"', async () => {
    assert.equal((await check(['--', '--help'])).code, 1);
    assert.equal((await check(['--', 'fix: read --help as a title'])).code, 0);
  });

  it('writes an annotation under GitHub Actions', async () => {
    const { code, err, out } = await check(['100% done'], { GITHUB_ACTIONS: 'true' });

    assert.equal(code, 1);
    assert.deepEqual(err, []);
    assert.match(out[0], /^::error::Title does not start with a type\. .* Got: "100%25 done"$/);
  });

  it('fails without exactly one title', async () => {
    for (const args of [[], ['feat: one', 'feat: two']]) {
      const { code, err } = await check(args);

      assert.equal(code, 1);
      assert.deepEqual(err, ['Usage: shipitto title <text>']);
    }
  });
});
