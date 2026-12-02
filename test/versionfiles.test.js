import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loadConfig } from '../src/config.js';
import { bump, currentVersion, writeVersion } from '../src/versionfiles.js';
import { makeRepo, read } from './helpers.js';

const GEMSPEC = `Gem::Specification.new do |spec|
  spec.name    = "example"
  spec.version = "1.2.3"
  spec.add_dependency "other", version = "9.9.9"
end
`;

const CARGO = `[package]
name = "example"
version = "1.2.3"

[dependencies]
other = { version = "9.9.9" }
`;

const DOCKERFILE = `FROM scratch
LABEL org.opencontainers.image.title="example"
LABEL org.opencontainers.image.version="1.2.3"
`;

async function repo(files, config) {
  const cwd = makeRepo({ ...files, ...(config ? { '.shipitto.json': JSON.stringify(config) } : {}) }, { git: false });
  return { config: await loadConfig(cwd), cwd };
}

describe('bump', () => {
  it('raises one level and resets the lower ones', () => {
    assert.equal(bump('1.2.3', 'patch'), '1.2.4');
    assert.equal(bump('1.2.3', 'minor'), '1.3.0');
    assert.equal(bump('1.2.3', 'major'), '2.0.0');
  });

  it('drops a prerelease suffix', () => {
    assert.equal(bump('1.2.3-rc.1', 'patch'), '1.2.4');
  });
});

describe('currentVersion', () => {
  it('reads package.json by default', async () => {
    const { config, cwd } = await repo({ 'package.json': '{"name": "example", "version": "1.2.3"}\n' });
    assert.equal(await currentVersion(cwd, config), '1.2.3');
  });

  it('passes over a nested version key', async () => {
    const { config, cwd } = await repo({
      'package.json': '{"overrides": {"other": {"version": "9.9.9"}}, "version": "1.2.3"}\n',
    });
    assert.equal(await currentVersion(cwd, config), '1.2.3');
  });

  it('reads a plain version file and pattern entries', async () => {
    const { config, cwd } = await repo(
      { 'Cargo.toml': CARGO, Dockerfile: DOCKERFILE, VERSION: '1.2.3\n', 'example.gemspec': GEMSPEC },
      {
        versionFiles: [
          'VERSION',
          { path: 'Cargo.toml', pattern: '^version = "(.+)"' },
          { path: 'example.gemspec', pattern: '\\.version\\s*=\\s*"(.+)"' },
          { path: 'Dockerfile', pattern: 'org\\.opencontainers\\.image\\.version="(.+)"' },
        ],
      },
    );
    assert.equal(await currentVersion(cwd, config), '1.2.3');
  });

  it('lists the version files when they disagree', async () => {
    const { config, cwd } = await repo(
      { VERSION: '1.2.4\n', 'package.json': '{"version": "1.2.3"}\n' },
      { versionFiles: ['package.json', 'VERSION'] },
    );
    await assert.rejects(
      currentVersion(cwd, config),
      /^Error: The version files disagree:\n {2}package\.json: 1\.2\.3\n {2}VERSION: 1\.2\.4$/,
    );
  });

  it('fails on a missing file, a missing version and a version that is not semver', async () => {
    const missing = await repo({});
    await assert.rejects(currentVersion(missing.cwd, missing.config), /package\.json: the version file does not exist/);

    const unversioned = await repo({ 'package.json': '{"name": "example"}\n' });
    await assert.rejects(currentVersion(unversioned.cwd, unversioned.config), /package\.json: no version found/);

    const unmatched = await repo(
      { Dockerfile: 'FROM scratch\n' },
      { versionFiles: [{ path: 'Dockerfile', pattern: 'v="(.+)"' }] },
    );
    await assert.rejects(currentVersion(unmatched.cwd, unmatched.config), /Dockerfile: no version found/);

    const odd = await repo({ 'package.json': '{"version": "one"}\n' });
    await assert.rejects(currentVersion(odd.cwd, odd.config), /which is not a semver version/);
  });

  it('fails on a pattern that is not a regular expression', async () => {
    const { config, cwd } = await repo({ VERSION: '1.2.3\n' }, { versionFiles: [{ path: 'VERSION', pattern: '(' }] });
    await assert.rejects(currentVersion(cwd, config), /VERSION: the pattern is not a regular expression/);
  });
});

describe('writeVersion', () => {
  it('replaces the version and nothing else', async () => {
    const pkg =
      '{\n\t"name": "example",\n\t"version":   "1.2.3",\n\t"dependencies": {"other": {"version": "9.9.9"}}\n}';
    const { config, cwd } = await repo(
      {
        'Cargo.toml': CARGO,
        Dockerfile: DOCKERFILE,
        VERSION: '1.2.3\n',
        'example.gemspec': GEMSPEC,
        'package.json': pkg,
      },
      {
        versionFiles: [
          'package.json',
          'VERSION',
          { path: 'Cargo.toml', pattern: '^version = "(.+)"' },
          { path: 'example.gemspec', pattern: '\\.version\\s*=\\s*"(.+)"' },
          { path: 'Dockerfile', pattern: 'org\\.opencontainers\\.image\\.version="(.+)"' },
        ],
      },
    );

    await writeVersion(cwd, config, '2.0.0');

    // Tabs, the odd spacing and the missing final newline are all kept.
    assert.equal(read(cwd, 'package.json'), pkg.replace('"1.2.3"', '"2.0.0"'));
    assert.equal(read(cwd, 'VERSION'), '2.0.0\n');
    assert.equal(read(cwd, 'Cargo.toml'), CARGO.replace('version = "1.2.3"', 'version = "2.0.0"'));
    assert.equal(read(cwd, 'example.gemspec'), GEMSPEC.replace('"1.2.3"', '"2.0.0"'));
    assert.equal(read(cwd, 'Dockerfile'), DOCKERFILE.replace('version="1.2.3"', 'version="2.0.0"'));
  });

  it('writes no file when one of them cannot be bumped', async () => {
    const { config, cwd } = await repo(
      { 'package.json': '{"version": "1.2.3"}\n' },
      { versionFiles: ['package.json', 'VERSION'] },
    );

    await assert.rejects(writeVersion(cwd, config, '2.0.0'), /VERSION: the version file does not exist/);
    assert.equal(read(cwd, 'package.json'), '{"version": "1.2.3"}\n');
  });
});
