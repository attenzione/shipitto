import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loadConfig } from '../src/config.js';
import { makeRepo } from './helpers.js';

function config(content) {
  return loadConfig(makeRepo(content === undefined ? {} : { '.shipitto.json': content }, { git: false }));
}

describe('loadConfig', () => {
  it('defaults to package.json and draft pull requests', async () => {
    assert.deepEqual(await config(), {
      pullRequests: { draft: true },
      versionFiles: [{ path: 'package.json' }],
    });
  });

  it('gives an empty object the same defaults', async () => {
    assert.deepEqual(await config('{}'), await config());
  });

  it('reads paths and patterns', async () => {
    const { versionFiles } = await config(
      JSON.stringify({ versionFiles: ['VERSION', { path: 'Cargo.toml', pattern: '^version = "(.+)"' }] }),
    );

    assert.deepEqual(versionFiles, [{ path: 'VERSION' }, { path: 'Cargo.toml', pattern: '^version = "(.+)"' }]);
  });

  it('reads the three forms of pullRequests', async () => {
    assert.deepEqual((await config('{"pullRequests": true}')).pullRequests, { draft: true });
    assert.deepEqual((await config('{"pullRequests": {}}')).pullRequests, { draft: true });
    assert.deepEqual((await config('{"pullRequests": {"draft": false}}')).pullRequests, { draft: false });
    assert.equal((await config('{"pullRequests": false}')).pullRequests, false);
  });

  it('rejects what it cannot read', async () => {
    await assert.rejects(config('{'), /^Error: \.shipitto\.json: /);
    await assert.rejects(config('[]'), /must hold a JSON object/);
    await assert.rejects(config('{"versionFiles": []}'), /at least one file/);
    await assert.rejects(config('{"versionFiles": [{"pattern": "x"}]}'), /versionFiles\[0\] must be a path/);
    await assert.rejects(config('{"versionFiles": [{"path": "a", "pattern": 1}]}'), /pattern must be/);
    await assert.rejects(config('{"pullRequests": "no"}'), /pullRequests must be/);
    await assert.rejects(config('{"pullRequests": {"draft": "no"}}'), /pullRequests\.draft must be/);
  });
});
