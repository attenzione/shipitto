import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loadConfig } from '../src/config.js';
import { bump, currentVersion, nextVersion, writeVersion } from '../src/versionfiles.js';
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

describe('nextVersion', () => {
  it('bumps a released version as before', () => {
    assert.equal(nextVersion('1.2.3', 'patch'), '1.2.4');
    assert.equal(nextVersion('1.2.3', 'minor'), '1.3.0');
    assert.equal(nextVersion('1.2.3', 'major'), '2.0.0');
  });

  it('starts a prerelease train from a bump level and an id', () => {
    assert.equal(nextVersion('1.2.3', 'patch', 'rc'), '1.2.4-rc.1');
    assert.equal(nextVersion('1.2.3', 'minor', 'rc'), '1.3.0-rc.1');
    assert.equal(nextVersion('1.2.3', 'major', 'beta'), '2.0.0-beta.1');
    assert.equal(nextVersion('1.3.0-rc.2', 'major', 'rc'), '2.0.0-rc.1');
  });

  it('continues a train with "pre" and ends it with "final"', () => {
    assert.equal(nextVersion('1.3.0-rc.1', 'pre'), '1.3.0-rc.2');
    assert.equal(nextVersion('1.3.0-rc.9', 'pre'), '1.3.0-rc.10');
    assert.equal(nextVersion('1.3.0-rc', 'pre'), '1.3.0-rc.1');
    assert.equal(nextVersion('1.3.0-rc.1+build.5', 'pre'), '1.3.0-rc.2');
    assert.equal(nextVersion('1.3.0-rc.2', 'final'), '1.3.0');
    assert.equal(nextVersion('1.3.0-rc.2+build.5', 'final'), '1.3.0');
  });

  it('refuses a level that does not fit the version', () => {
    assert.throws(() => nextVersion('1.2.3', 'pre'), /"pre" continues a prerelease, and 1\.2\.3 is not one/);
    assert.throws(() => nextVersion('1.2.3', 'final'), /"final" continues a prerelease/);
    assert.throws(
      () => nextVersion('1.3.0-rc.1', 'minor'),
      /is a prerelease\. Release "final" for 1\.3\.0, "pre" for 1\.3\.0-rc\.2/,
    );
    assert.throws(
      () => nextVersion('1.3.0-rc.1', 'pre', 'beta'),
      /--pre goes with patch, minor or major, not with "pre"/,
    );
    assert.throws(() => nextVersion('1.3.0-rc.1', 'final', 'rc'), /not with "final"/);
  });

  it('refuses an id that is not one word', () => {
    for (const id of ['', '1', 'rc.1', 'rc 1', 'rc+1']) {
      assert.throws(() => nextVersion('1.2.3', 'minor', id), /is not a prerelease id/, id);
    }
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
