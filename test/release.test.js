import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { today } from '../src/changelog.js';
import release from '../src/release.js';
import { CHANGELOG, commit, context, exists, makeRepo, read, run, write } from './helpers.js';

const PACKAGE = '{\n  "name": "example",\n  "version": "1.2.3"\n}\n';

function repo(files = {}) {
  const cwd = makeRepo();
  commit(cwd, { '.changelog/unreleased/.gitkeep': '', 'CHANGELOG.md': CHANGELOG, 'package.json': PACKAGE, ...files });
  return cwd;
}

describe('release', () => {
  it('bumps the version, writes the section and files the fragments', async () => {
    const cwd = repo();
    commit(cwd, {
      '.changelog/unreleased/feat-first.md': '- feat: add the first thing\n  - a detail that stays behind\n',
    });
    const ctx = context(cwd);

    assert.equal(await release(['minor'], ctx), 0);

    assert.deepEqual(ctx.out, ['1.3.0', '- feat: add the first thing']);
    assert.equal(read(cwd, 'package.json'), PACKAGE.replace('1.2.3', '1.3.0'));
    assert.equal(read(cwd, 'CHANGELOG.md'), `${CHANGELOG}\n## [1.3.0] - ${today()}\n\n- feat: add the first thing\n`);
    assert.equal(
      read(cwd, '.changelog/releases/1.3.0/feat-first.md'),
      '- feat: add the first thing\n  - a detail that stays behind\n',
    );
    assert.equal(exists(cwd, '.changelog/unreleased/feat-first.md'), false);
    assert.equal(exists(cwd, '.changelog/unreleased/.gitkeep'), true);
  });

  it('lists the fragments newest first, then the uncommitted ones by name', async () => {
    const cwd = repo();
    commit(cwd, { '.changelog/unreleased/a-oldest.md': '- fix: oldest\n' });
    commit(cwd, { '.changelog/unreleased/z-middle.md': '- feat: middle\n- docs: middle too\n' });
    commit(cwd, { '.changelog/unreleased/m-newest.md': '- perf: newest\n' });
    write(cwd, {
      '.changelog/unreleased/b-untracked.md': '- ci: b\n',
      '.changelog/unreleased/a-untracked.md': '- ci: a\n',
    });
    const ctx = context(cwd);

    assert.equal(await release(['patch'], ctx), 0);
    assert.deepEqual(ctx.out[1].split('\n'), [
      '- perf: newest',
      '- feat: middle',
      '- docs: middle too',
      '- fix: oldest',
      '- ci: a',
      '- ci: b',
    ]);
  });

  it('puts each release above the one before', async () => {
    const cwd = repo();
    commit(cwd, { '.changelog/unreleased/one.md': '- feat: one\n' });
    await release(['patch', '--date', '2026-01-01'], context(cwd));
    commit(cwd, {});
    run(cwd, ['tag', 'v1.2.4']);
    commit(cwd, { '.changelog/unreleased/two.md': '- feat: two\n' });
    await release(['major', '--date', '2026-02-02'], context(cwd));

    assert.equal(
      read(cwd, 'CHANGELOG.md'),
      `${CHANGELOG}\n## [2.0.0] - 2026-02-02\n\n- feat: two\n\n## [1.2.4] - 2026-01-01\n\n- feat: one\n`,
    );
    assert.equal(exists(cwd, '.changelog/releases/1.2.4/one.md'), true);
    assert.equal(exists(cwd, '.changelog/releases/2.0.0/two.md'), true);
  });

  it('takes only the fragments added since the last release tag, ignoring a moving major tag', async () => {
    const cwd = repo();
    commit(cwd, { '.changelog/unreleased/kept.md': '- feat: kept by mistake\n' });
    run(cwd, ['tag', 'v1.2.3']);
    commit(cwd, { '.changelog/unreleased/new.md': '- fix: new\n' });
    run(cwd, ['tag', 'v1']);
    const ctx = context(cwd);

    await release(['patch'], ctx);

    // kept.md is older than the tag, so git does not list it; it follows as a leftover.
    assert.deepEqual(ctx.out[1].split('\n'), ['- fix: new', '- feat: kept by mistake']);
  });

  it('joins a wrapped headline into one entry, and leaves the detail behind', async () => {
    const cwd = repo({
      '.changelog/unreleased/wrapped.md': [
        '- feat: export every report of a project in one  ',
        '  archive, built in',
        '    the background',
        '  - a detail',
        '    that wraps too',
        '  not part of the headline any more',
        '',
        '  nor is this',
        '- fix: a headline on one line',
        '',
      ].join('\n'),
    });
    const ctx = context(cwd);

    assert.equal(await release(['minor', '--date', '2026-01-01'], ctx), 0);
    assert.deepEqual(ctx.out[1].split('\n'), [
      '- feat: export every report of a project in one archive, built in the background',
      '- fix: a headline on one line',
    ]);
    assert.match(read(cwd, 'CHANGELOG.md'), /\n- feat: export .* in one archive, built in the background\n- fix: /);
  });

  it('ends each entry with the pull request that added its fragment', async () => {
    const cwd = repo();
    commit(cwd, { '.changelog/unreleased/a.md': '- fix: no number in the subject\n' }, 'fix: a plain commit');
    commit(cwd, { '.changelog/unreleased/b.md': '- feat: one\n  - detail\n- fix: two  \n' }, 'feat: one and two (#12)');
    commit(
      cwd,
      { '.changelog/unreleased/c.md': '- feat: names it already (#7)\n- fix: names another, see #70\n' },
      'feat: three (#7)',
    );
    write(cwd, { '.changelog/unreleased/d.md': '- ci: not committed yet\n' });
    const ctx = context(cwd);

    assert.equal(await release(['minor'], ctx), 0);
    assert.deepEqual(ctx.out[1].split('\n'), [
      '- feat: names it already (#7)',
      '- fix: names another, see #70 (#7)',
      '- feat: one (#12)',
      '- fix: two (#12)',
      '- fix: no number in the subject',
      '- ci: not committed yet',
    ]);
    assert.match(read(cwd, 'CHANGELOG.md'), /\n- feat: one \(#12\)\n- fix: two \(#12\)\n/);
    // The fragment itself is filed as it was written.
    assert.equal(read(cwd, '.changelog/releases/1.3.0/b.md'), '- feat: one\n  - detail\n- fix: two  \n');
  });

  it('accepts an explicit version', async () => {
    const cwd = repo({ '.changelog/unreleased/one.md': '- feat: one\n' });
    const ctx = context(cwd);

    assert.equal(await release(['3.0.0-rc.1'], ctx), 0);
    assert.equal(ctx.out[0], '3.0.0-rc.1');
    assert.match(read(cwd, 'CHANGELOG.md'), /\n## \[3\.0\.0-rc\.1\] - /);
  });

  it('writes a placeholder entry when nothing is unreleased', async () => {
    const cwd = repo();
    const ctx = context(cwd);

    assert.equal(await release(['patch'], ctx), 0);
    assert.deepEqual(ctx.out, ['1.2.4', '- chore: bump version to 1.2.4 only, no changes']);
  });

  it('bumps every configured version file', async () => {
    const cwd = repo({
      '.changelog/unreleased/one.md': '- feat: one\n',
      '.shipitto.json': '{"versionFiles": ["package.json", "VERSION"]}\n',
      VERSION: '1.2.3\n',
    });

    assert.equal(await release(['minor'], context(cwd)), 0);
    assert.equal(read(cwd, 'VERSION'), '1.3.0\n');
    assert.equal(read(cwd, 'package.json'), PACKAGE.replace('1.2.3', '1.3.0'));
  });

  it('writes nothing when a fragment is malformed', async () => {
    const cwd = repo({ '.changelog/unreleased/bad.md': '- nope\n', '.changelog/unreleased/good.md': '- feat: fine\n' });
    const ctx = context(cwd);

    assert.equal(await release(['patch'], ctx), 1);
    assert.match(ctx.err[0], /^Error: fix these fragments first.*\n {2}bad\.md$/);
    assert.equal(read(cwd, 'package.json'), PACKAGE);
    assert.equal(read(cwd, 'CHANGELOG.md'), CHANGELOG);
    assert.equal(exists(cwd, '.changelog/unreleased/good.md'), true);
  });

  it('prints what a release would write, and writes nothing, on a dry run', async () => {
    const cwd = repo();
    commit(cwd, { '.changelog/unreleased/one.md': '- feat: one\n  - detail\n' });
    const dry = context(cwd);

    assert.equal(await release(['minor', '--dry-run'], dry), 0);
    assert.deepEqual(dry.out, ['1.3.0', '- feat: one']);
    assert.equal(read(cwd, 'package.json'), PACKAGE);
    assert.equal(read(cwd, 'CHANGELOG.md'), CHANGELOG);
    assert.equal(exists(cwd, '.changelog/unreleased/one.md'), true);
    assert.equal(exists(cwd, '.changelog/releases/1.3.0'), false);
    assert.equal(run(cwd, ['status', '--porcelain']), '');

    const real = context(cwd);
    assert.equal(await release(['minor'], real), 0);
    assert.deepEqual(real.out, dry.out);
  });

  it('makes every check on a dry run', async () => {
    const cwd = repo({ '.changelog/unreleased/bad.md': '- nope\n' });

    assert.equal(await release(['patch', '--dry-run'], context(cwd)), 1);
  });

  it('refuses a version below the current one', async () => {
    const cwd = repo({ '.changelog/unreleased/one.md': '- feat: one\n' });

    for (const version of ['0.0.1', '1.2.2', '1.2.3-rc.1']) {
      const ctx = context(cwd);

      assert.equal(await release([version], ctx), 1);
      assert.deepEqual(ctx.err, [`Error: ${version} is below the current version 1.2.3.`]);
    }

    assert.equal(read(cwd, 'package.json'), PACKAGE);
    assert.equal(read(cwd, 'CHANGELOG.md'), CHANGELOG);
  });

  it('accepts the version the files already hold, for a first release', async () => {
    const cwd = repo({ '.changelog/unreleased/one.md': '- feat: one\n' });
    const ctx = context(cwd);

    assert.equal(await release(['1.2.3', '--date', '2026-01-01'], ctx), 0);
    assert.equal(read(cwd, 'package.json'), PACKAGE);
    assert.equal(read(cwd, 'CHANGELOG.md'), `${CHANGELOG}\n## [1.2.3] - 2026-01-01\n\n- feat: one\n`);
  });

  it('refuses a version the changelog already has', async () => {
    const cwd = repo({ 'CHANGELOG.md': `${CHANGELOG}\n## [1.2.4] - 2026-01-01\n\n- feat: one\n` });
    const ctx = context(cwd);

    assert.equal(await release(['patch'], ctx), 1);
    assert.deepEqual(ctx.err, ['Error: CHANGELOG.md already has a 1.2.4 section.']);
  });

  it('refuses a bad argument', async () => {
    const cwd = repo();

    const none = context(cwd);
    assert.equal(await release([], none), 1);
    assert.match(none.err[0], /^Usage: shipitto release/);

    const odd = context(cwd);
    assert.equal(await release(['v2.0.0'], odd), 1);
    assert.match(odd.err[0], /neither a level \(patch, minor, major, pre, final\) nor a semver version/);

    const date = context(cwd);
    assert.equal(await release(['patch', '--date', 'today'], date), 1);
    assert.match(date.err[0], /is not a date/);
  });

  describe('a prerelease train', () => {
    // Commits what a release wrote and tags it, as the release-it skill does.
    function ship(cwd, version) {
      commit(cwd, {}, `chore: release v${version}`);
      run(cwd, ['tag', `v${version}`]);
    }

    async function cut(cwd, args) {
      const ctx = context(cwd);
      assert.equal(await release(args, ctx), 0);
      return ctx.out;
    }

    it('gives each prerelease its own section, and folds them into the final version', async () => {
      const cwd = repo();
      commit(cwd, { '.changelog/unreleased/one.md': '- feat: one\n' }, 'feat: one (#1)');

      assert.deepEqual(await cut(cwd, ['minor', '--pre', 'rc', '--date', '2026-01-01']), [
        '1.3.0-rc.1',
        '- feat: one (#1)',
      ]);
      assert.equal(read(cwd, 'package.json'), PACKAGE.replace('1.2.3', '1.3.0-rc.1'));
      assert.equal(exists(cwd, '.changelog/releases/1.3.0-rc.1/one.md'), true);
      ship(cwd, '1.3.0-rc.1');

      commit(cwd, { '.changelog/unreleased/two.md': '- fix: two\n' }, 'fix: two (#2)');
      assert.deepEqual(await cut(cwd, ['pre', '--date', '2026-01-02']), ['1.3.0-rc.2', '- fix: two (#2)']);
      assert.equal(
        read(cwd, 'CHANGELOG.md'),
        `${CHANGELOG}\n## [1.3.0-rc.2] - 2026-01-02\n\n- fix: two (#2)\n\n## [1.3.0-rc.1] - 2026-01-01\n\n- feat: one (#1)\n`,
      );
      ship(cwd, '1.3.0-rc.2');

      commit(cwd, { '.changelog/unreleased/three.md': '- docs: three\n' }, 'docs: three (#3)');
      assert.deepEqual(await cut(cwd, ['final', '--date', '2026-01-03']), [
        '1.3.0',
        '- docs: three (#3)\n- fix: two (#2)\n- feat: one (#1)',
      ]);
      assert.equal(
        read(cwd, 'CHANGELOG.md'),
        `${CHANGELOG}\n## [1.3.0] - 2026-01-03\n\n- docs: three (#3)\n- fix: two (#2)\n- feat: one (#1)\n`,
      );
      assert.equal(read(cwd, 'package.json'), PACKAGE.replace('1.2.3', '1.3.0'));

      for (const name of ['one', 'two', 'three']) {
        assert.equal(exists(cwd, `.changelog/releases/1.3.0/${name}.md`), true, name);
      }
      assert.equal(exists(cwd, '.changelog/releases/1.3.0-rc.1'), false);
      assert.equal(exists(cwd, '.changelog/releases/1.3.0-rc.2'), false);
    });

    it('ends in a final version with nothing new, and leaves a placeholder behind', async () => {
      const cwd = repo({ '.changelog/unreleased/one.md': '- feat: one\n' });
      await cut(cwd, ['patch', '--pre', 'beta']);
      assert.deepEqual(await cut(cwd, ['pre']), [
        '1.2.4-beta.2',
        '- chore: bump version to 1.2.4-beta.2 only, no changes',
      ]);

      assert.deepEqual(await cut(cwd, ['final']), ['1.2.4', '- feat: one']);
      assert.doesNotMatch(read(cwd, 'CHANGELOG.md'), /beta/);
    });

    it('prints the folded entries on a dry run, and writes nothing', async () => {
      const cwd = repo({ '.changelog/unreleased/one.md': '- feat: one\n' });
      await cut(cwd, ['minor', '--pre', 'rc']);
      const before = read(cwd, 'CHANGELOG.md');

      assert.deepEqual(await cut(cwd, ['final', '--dry-run']), ['1.3.0', '- feat: one']);
      assert.equal(read(cwd, 'CHANGELOG.md'), before);
      assert.equal(exists(cwd, '.changelog/releases/1.3.0-rc.1/one.md'), true);
      assert.equal(exists(cwd, '.changelog/releases/1.3.0'), false);
    });

    it('keeps both fragments when two releases of the train filed one name', async () => {
      const cwd = repo({ '.changelog/unreleased/fix-typo.md': '- fix: first\n' });
      await cut(cwd, ['minor', '--pre', 'rc']);
      write(cwd, { '.changelog/unreleased/fix-typo.md': '- fix: second\n' });
      await cut(cwd, ['pre']);
      write(cwd, { '.changelog/unreleased/fix-typo.md': '- fix: third\n' });

      assert.deepEqual(await cut(cwd, ['final']), ['1.3.0', '- fix: third\n- fix: second\n- fix: first']);
      assert.equal(read(cwd, '.changelog/releases/1.3.0/fix-typo.md'), '- fix: third\n');
      assert.equal(read(cwd, '.changelog/releases/1.3.0/fix-typo.rc.2.md'), '- fix: second\n');
      assert.equal(read(cwd, '.changelog/releases/1.3.0/fix-typo.rc.1.md'), '- fix: first\n');
    });

    it('folds a train that changed its target, and a final version named outright', async () => {
      const cwd = repo({ '.changelog/unreleased/one.md': '- feat: one\n' });
      await cut(cwd, ['minor', '--pre', 'rc']);
      write(cwd, { '.changelog/unreleased/two.md': '- feat!: two\n' });
      assert.equal((await cut(cwd, ['major', '--pre', 'rc']))[0], '2.0.0-rc.1');

      assert.deepEqual(await cut(cwd, ['2.0.0', '--date', '2026-03-03']), ['2.0.0', '- feat!: two\n- feat: one']);
      assert.equal(read(cwd, 'CHANGELOG.md'), `${CHANGELOG}\n## [2.0.0] - 2026-03-03\n\n- feat!: two\n- feat: one\n`);
    });

    it('leaves the prereleases of an earlier version where they are', async () => {
      const released =
        `${CHANGELOG}\n## [1.2.3] - 2026-01-02\n\n- feat: old\n\n## [1.2.3-rc.1] - 2026-01-01\n\n- feat: old\n`;
      const cwd = repo({ '.changelog/unreleased/one.md': '- feat: one\n', 'CHANGELOG.md': released });

      assert.deepEqual(await cut(cwd, ['minor', '--date', '2026-02-02']), ['1.3.0', '- feat: one']);
      assert.equal(
        read(cwd, 'CHANGELOG.md'),
        released.replace('## [1.2.3] ', '## [1.3.0] - 2026-02-02\n\n- feat: one\n\n## [1.2.3] '),
      );
    });

    it('refuses a bare bump level on a prerelease, and a train level off one', async () => {
      const cwd = repo();
      await assert.rejects(release(['pre'], context(cwd)), /"pre" continues a prerelease, and 1\.2\.3 is not one/);
      await assert.rejects(release(['final'], context(cwd)), /"final" continues a prerelease/);
      await assert.rejects(release(['minor', '--pre', 'rc.1'], context(cwd)), /"rc\.1" is not a prerelease id/);

      const named = context(cwd);
      assert.equal(await release(['1.3.0-rc.1', '--pre', 'rc'], named), 1);
      assert.match(named.err[0], /^Error: --pre goes with patch, minor or major\./);

      await cut(cwd, ['minor', '--pre', 'rc']);
      await assert.rejects(
        release(['patch'], context(cwd)),
        /1\.3\.0-rc\.1 is a prerelease\. Release "final" for 1\.3\.0, "pre" for 1\.3\.0-rc\.2, or "patch --pre <id>"/,
      );
      await assert.rejects(release(['pre', '--pre', 'beta'], context(cwd)), /--pre goes with patch, minor or major/);
      assert.equal(read(cwd, 'package.json'), PACKAGE.replace('1.2.3', '1.3.0-rc.1'));
    });
  });

  it('fails without a changelog', async () => {
    const cwd = makeRepo({ 'package.json': PACKAGE }, { git: false });
    await assert.rejects(
      release(['patch'], context(cwd)),
      /CHANGELOG\.md does not exist\. Run "shipitto init" first\./,
    );
  });
});
