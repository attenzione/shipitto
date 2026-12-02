import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';

import dependabot from '../src/dependabot.js';
import { fragmentProblems } from '../src/validate.js';
import { context, makeRepo, read, write } from './helpers.js';

const BRANCH = 'dependabot/npm_and_yarn/all-1a2b3c';
const FRAGMENT = '.changelog/unreleased/dependabot-npm_and_yarn-all-1a2b3c.md';

async function fragment(title, packages) {
  const cwd = makeRepo({}, { git: false });
  const ctx = context(cwd);
  assert.equal(await dependabot([BRANCH, title, packages], ctx), 0);
  return read(cwd, FRAGMENT);
}

describe('dependabot', () => {
  it('lists several packages in byte order under a count', async () => {
    const content = await fragment(
      'Bump the all group with 3 updates',
      'zeta (1.0.0 → 1.1.0), @scope/alpha (2.0.0), Beta (1.0.0 → 2.0.0)',
    );

    assert.equal(
      content,
      '- chore: update dependencies (3)\n  - @scope/alpha (2.0.0)\n  - Beta (1.0.0 → 2.0.0)\n  - zeta (1.0.0 → 1.1.0)\n',
    );
    assert.deepEqual(fragmentProblems(content), []);
  });

  it('names a single package on one line', async () => {
    assert.equal(
      await fragment('Bump alpha from 1.0.0 to 1.1.0', 'alpha (1.0.0 → 1.1.0)'),
      '- chore: update alpha (1.0.0 → 1.1.0)\n',
    );
  });

  it('falls back to the title when there is no metadata', async () => {
    assert.equal(
      await fragment('chore(deps): bump alpha from 1.0.0 to 1.1.0 in /app'),
      '- chore: update alpha (1.0.0 → 1.1.0)\n',
    );
    assert.equal(await fragment('Bump the all group with 4 updates'), '- chore: update dependencies (4)\n');
    assert.equal(await fragment('Update things'), '- chore: update dependencies\n');
  });

  it('leaves an existing fragment alone and reports through GITHUB_OUTPUT', async () => {
    const cwd = makeRepo({ output: '' }, { git: false });
    const env = { GITHUB_OUTPUT: path.join(cwd, 'output') };

    await dependabot([BRANCH, 'Bump alpha from 1.0.0 to 1.1.0'], context(cwd, env));
    assert.equal(read(cwd, 'output'), `path=${FRAGMENT}\ncreated=true\n`);

    write(cwd, { [FRAGMENT]: '- chore: mine\n', output: '' });
    const again = context(cwd, env);
    assert.equal(await dependabot([BRANCH, 'Bump alpha from 1.0.0 to 1.1.0'], again), 0);
    assert.equal(read(cwd, FRAGMENT), '- chore: mine\n');
    assert.equal(read(cwd, 'output'), 'created=false\n');
  });

  it('needs a branch and a title', async () => {
    const ctx = context(makeRepo({}, { git: false }));

    assert.equal(await dependabot([BRANCH], ctx), 1);
    assert.match(ctx.err[0], /^Usage: shipitto dependabot/);
  });
});
