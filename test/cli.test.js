import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { makeRepo } from './helpers.js';

const BIN = fileURLToPath(new URL('../bin/shipitto.js', import.meta.url));

// Without GITHUB_ACTIONS: under it `validate` writes annotations to stdout, and these tests would
// read different output in CI than on a developer's machine.
function cli(args, cwd) {
  return spawnSync(process.execPath, [BIN, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GITHUB_ACTIONS: '' },
  });
}

describe('shipitto', () => {
  it('prints its version', () => {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    assert.equal(cli(['--version']).stdout, `${version}\n`);
  });

  it('prints the usage and fails on an unknown command', () => {
    for (const args of [['publish'], ['constructor'], []]) {
      const result = cli(args);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^Usage: shipitto <command>/);
    }
  });

  it('prints the usage for --help', () => {
    const result = cli(['--help']);
    assert.equal(result.status, 0);
    assert.match(result.stderr, /^Usage: shipitto <command>/);
  });

  it('prints the usage for a command given --help, and does not run it', () => {
    for (const args of [['init', '--help'], ['init', '-h'], ['status', '--help']]) {
      const cwd = makeRepo({}, { git: false });
      const result = cli(args, cwd);

      assert.equal(result.status, 0);
      assert.match(result.stderr, /^Usage: shipitto <command>/);
      assert.deepEqual(readdirSync(cwd), []);
    }
  });

  it('runs a command in the working directory and passes its exit code on', () => {
    const cwd = makeRepo({ 'fragment.md': '- nope\n' }, { git: false });
    const result = cli(['validate', 'fragment.md'], cwd);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /^fragment\.md:1: Entry does not start with a type\./);
  });

  it('reports a thrown error and fails', () => {
    const result = cli(['status'], makeRepo({}, { git: false }));
    assert.equal(result.status, 1);
    assert.equal(result.stderr, 'Error: package.json: the version file does not exist.\n');
  });

  it('reports an unknown option and fails', () => {
    const result = cli(['status', '--nope'], makeRepo({}, { git: false }));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /^Error: Unknown option '--nope'/);
  });
});
