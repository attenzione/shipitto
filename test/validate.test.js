import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import validate from '../src/validate.js';
import { commit, context, makeRepo, run, write } from './helpers.js';

async function check(files, args = Object.keys(files), env = {}) {
  const ctx = context(makeRepo(files, { git: false }), env);
  return { code: await validate(args, ctx), ...ctx };
}

describe('validate', () => {
  it('accepts typed entries with detail under them', async () => {
    const { code, err, out } = await check({
      'ok.md': [
        '- feat: add a thing',
        '  - with a detail',
        '    and a continuation line',
        '',
        '- fix(api): mend another',
        '- refactor!: drop the old way',
        '- feat(api)!: change the shape',
        '',
      ].join('\n'),
    });

    assert.equal(code, 0);
    assert.deepEqual([err, out], [[], []]);
  });

  it('fails an entry with no valid type', async () => {
    const { code, err } = await check({ 'bad.md': '- added a thing\n- feature: another\n- feat:missing space\n' });

    assert.equal(code, 1);
    assert.equal(err.length, 3);
    assert.match(
      err[0],
      /^bad\.md:1: Entry does not start with a type\. Expected one of build, chore, .*Got: "added a thing"$/,
    );
    assert.match(err[1], /^bad\.md:2: /);
    assert.match(err[2], /^bad\.md:3: /);
  });

  it('fails a fragment with no entry', async () => {
    const { code, err } = await check({ 'empty.md': '\n' });

    assert.equal(code, 1);
    assert.deepEqual(err, ['empty.md: Fragment has no entry: no line starts with "- ".']);
  });

  it('fails anything at the left margin that is not an entry', async () => {
    const { code, err } = await check({
      'prose.md': '# Heading\n\n- feat: add a thing\n* fix: wrong bullet\nSome prose.\n',
    });

    assert.equal(code, 1);
    assert.deepEqual(
      err.map((line) => line.split(': ')[0]),
      ['prose.md:1', 'prose.md:4', 'prose.md:5'],
    );
  });

  it('fails a dependency list that is out of byte order', async () => {
    const { code, err } = await check({
      'deps.md':
        '- chore: update dependencies (3)\n  - zeta (1.0.0 → 1.1.0)\n  - @scope/alpha (2.0.0)\n  - beta (1.0.0 → 2.0.0)\n',
    });

    assert.equal(code, 1);
    assert.deepEqual(err, [
      'deps.md:3: Dependency entries are not sorted by name: "@scope/alpha" should come before "zeta".',
    ]);
  });

  it('accepts a sorted dependency list', async () => {
    const { code } = await check({
      'deps.md':
        '- chore: update dependencies (3)\n  - @scope/alpha (2.0.0)\n  - Upper (1.0.0 → 1.1.0)\n  - beta (1.0.0 → 2.0.0)\n',
    });

    assert.equal(code, 0);
  });

  it('fails a file it cannot read', async () => {
    const { code, err } = await check({}, ['missing.md']);

    assert.equal(code, 1);
    assert.match(err[0], /^missing\.md: Could not read the fragment: ENOENT/);
  });

  it('writes annotations on GitHub Actions', async () => {
    const { code, err, out } = await check({ 'bad.md': '- nope\n' }, ['bad.md'], { GITHUB_ACTIONS: 'true' });

    assert.equal(code, 1);
    assert.deepEqual(err, []);
    assert.match(out[0], /^::error file=bad\.md,line=1::Entry does not start with a type\./);
  });

  it('checks every unreleased fragment when no file is given', async () => {
    const { code, err } = await check(
      {
        '.changelog/unreleased/.gitkeep': '',
        '.changelog/unreleased/bad.md': '- nope\n',
        '.changelog/unreleased/good.md': '- feat: add a thing\n',
      },
      [],
    );

    assert.equal(code, 1);
    assert.equal(err.length, 1);
    assert.match(err[0], /^\.changelog\/unreleased\/bad\.md:1: /);
  });

  it('passes with nothing unreleased', async () => {
    assert.equal((await check({}, [])).code, 0);
  });

  describe('--base', () => {
    function branchRepo() {
      const cwd = makeRepo();
      commit(cwd, {
        '.changelog/unreleased/.gitkeep': '',
        '.changelog/unreleased/old.md': '- nope\n',
        'README.md': 'x\n',
      });
      run(cwd, ['checkout', '--quiet', '-b', 'feat/thing']);
      return cwd;
    }

    it('fails a branch that adds no fragment', async () => {
      const cwd = branchRepo();
      commit(cwd, { 'README.md': 'y\n' });
      const ctx = context(cwd);

      assert.equal(await validate(['--base', 'main'], ctx), 1);
      assert.match(ctx.err[0], /^shipitto: No changelog fragment in \.changelog\/unreleased\/\./);
    });

    it('checks the fragments the branch adds, and only those', async () => {
      const cwd = branchRepo();
      commit(cwd, { '.changelog/unreleased/feat-thing.md': '- feat: add a thing\n' });
      const ctx = context(cwd);

      // old.md is malformed, but it is the base's, not this branch's.
      assert.equal(await validate(['--base', 'main'], ctx), 0);
      assert.deepEqual(ctx.err, []);
    });

    it('fails a malformed fragment the branch adds', async () => {
      const cwd = branchRepo();
      commit(cwd, { '.changelog/unreleased/feat-thing.md': '- nope\n' });
      const ctx = context(cwd);

      assert.equal(await validate(['--base', 'main'], ctx), 1);
      assert.match(ctx.err[0], /^\.changelog\/unreleased\/feat-thing\.md:1: /);
    });

    it('does not count a fragment that is not committed', async () => {
      const cwd = branchRepo();
      commit(cwd, { 'README.md': 'y\n' });
      write(cwd, { '.changelog/unreleased/feat-thing.md': '- feat: add a thing\n' });

      assert.equal(await validate(['--base', 'main'], context(cwd)), 1);
    });
  });
});
