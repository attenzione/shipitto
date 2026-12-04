import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loadConfig } from '../src/config.js';
import { makeRepo } from './helpers.js';

function config(content, name = '.shipitto.json') {
  return loadConfig(makeRepo(content === undefined ? {} : { [name]: content }, { git: false }));
}

describe('loadConfig', () => {
  it('defaults to package.json and draft pull requests', async () => {
    assert.deepEqual(await config(), {
      pullRequests: { draft: true, releases: true },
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
    assert.deepEqual((await config('{"pullRequests": true}')).pullRequests, { draft: true, releases: true });
    assert.deepEqual((await config('{"pullRequests": {}}')).pullRequests, { draft: true, releases: true });
    assert.deepEqual((await config('{"pullRequests": {"draft": false}}')).pullRequests, {
      draft: false,
      releases: true,
    });
    assert.deepEqual((await config('{"pullRequests": {"releases": false}}')).pullRequests, {
      draft: true,
      releases: false,
    });
    assert.equal((await config('{"pullRequests": false}')).pullRequests, false);
  });

  it('refuses a pullRequests setting that is not a boolean', async () => {
    await assert.rejects(config('{"pullRequests": {"draft": "no"}}'), /pullRequests\.draft must be true or false\.$/);
    await assert.rejects(
      config('{"pullRequests": {"releases": "direct"}}'),
      /pullRequests\.releases must be true or false\.$/,
    );
  });

  it('reads comments and trailing commas', async () => {
    const content = [
      '{',
      '  // The files a release writes the version to.',
      '  "versionFiles": [',
      '    "VERSION",',
      '    { "path": "a//b", "pattern": "x /* y */ (.+),]" }, /* a',
      '    block comment */',
      '  ],',
      '  "pullRequests": { "draft": false, },',
      '}',
    ].join('\n');

    assert.deepEqual(await config(content), {
      pullRequests: { draft: false, releases: true },
      versionFiles: [{ path: 'VERSION' }, { path: 'a//b', pattern: 'x /* y */ (.+),]' }],
    });
  });

  it('reads .shipitto.jsonc', async () => {
    assert.deepEqual(await config('{\n  // No pull requests.\n  "pullRequests": false,\n}\n', '.shipitto.jsonc'), {
      pullRequests: false,
      versionFiles: [{ path: 'package.json' }],
    });
  });

  it('refuses both names at once', async () => {
    const cwd = makeRepo({ '.shipitto.json': '{}', '.shipitto.jsonc': '{}' }, { git: false });

    await assert.rejects(loadConfig(cwd), /^Error: \.shipitto\.json and \.shipitto\.jsonc both exist: keep one\.$/);
  });

  it('names the file it read in an error', async () => {
    await assert.rejects(config('{', '.shipitto.jsonc'), /^Error: \.shipitto\.jsonc: /);
    await assert.rejects(
      config('{"pullRequests": "no"}', '.shipitto.jsonc'),
      /^Error: \.shipitto\.jsonc: pullRequests must be/,
    );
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
