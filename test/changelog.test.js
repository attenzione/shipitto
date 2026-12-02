import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  compareVersions,
  hasSection,
  sectionLines,
  sectionVersions,
  withoutSections,
  withSection,
} from '../src/changelog.js';
import { CHANGELOG } from './helpers.js';

const RELEASED =
  `${CHANGELOG}\n## [1.1.0] - 2026-02-02\n\n- feat: two\n- fix: three\n\n## [1.0.0] - 2026-01-01\n\n- feat: one\n`;

describe('compareVersions', () => {
  it('orders versions by number, not by text', () => {
    assert.ok(compareVersions('1.10.0', '1.9.0') > 0);
    assert.ok(compareVersions('1.2.3', '2.0.0') < 0);
    assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
  });

  it('puts a prerelease below its release', () => {
    assert.ok(compareVersions('1.0.0-rc.1', '1.0.0') < 0);
    assert.ok(compareVersions('1.0.0', '1.0.0-rc.1') > 0);
    assert.ok(compareVersions('1.0.0-rc.1', '1.0.0-rc.2') < 0);
  });

  it('orders prereleases as Semantic Versioning does', () => {
    // The example of the specification, lowest first.
    const ordered = ['alpha', 'alpha.1', 'alpha.beta', 'beta', 'beta.2', 'beta.11', 'rc.1'].map((id) => `1.0.0-${id}`);

    for (let index = 1; index < ordered.length; index += 1) {
      assert.ok(compareVersions(ordered[index - 1], ordered[index]) < 0, ordered[index]);
      assert.ok(compareVersions(ordered[index], ordered[index - 1]) > 0, ordered[index]);
    }

    assert.ok(compareVersions('1.0.0-rc.2', '1.0.0-rc.10') < 0);
    assert.ok(compareVersions('1.0.0-1', '1.0.0-rc') < 0);
    assert.equal(compareVersions('1.0.0-rc.1+build.1', '1.0.0-rc.1+build.2'), 0);
  });
});

describe('withSection', () => {
  it('adds the first section under [Unreleased]', () => {
    assert.equal(
      withSection(CHANGELOG, '0.1.0', '2026-01-01', '- feat: one'),
      `${CHANGELOG}\n## [0.1.0] - 2026-01-01\n\n- feat: one\n`,
    );
  });

  it('adds a newer version above the others', () => {
    assert.equal(
      withSection(RELEASED, '1.2.0', '2026-03-03', '- feat: four'),
      RELEASED.replace('## [1.1.0]', '## [1.2.0] - 2026-03-03\n\n- feat: four\n\n## [1.1.0]'),
    );
  });

  it('puts an older version where it belongs', () => {
    assert.equal(
      withSection(RELEASED, '1.0.1', '2026-01-15', '- fix: late'),
      RELEASED.replace('## [1.0.0]', '## [1.0.1] - 2026-01-15\n\n- fix: late\n\n## [1.0.0]'),
    );
    assert.equal(
      withSection(RELEASED, '0.9.0', '2025-12-01', '- feat: zero'),
      `${RELEASED}\n## [0.9.0] - 2025-12-01\n\n- feat: zero\n`,
    );
  });

  it('writes over a section that exists', () => {
    assert.equal(
      withSection(RELEASED, '1.1.0', '2026-02-03', '- feat: rewritten'),
      RELEASED.replace('2026-02-02\n\n- feat: two\n- fix: three', '2026-02-03\n\n- feat: rewritten'),
    );
  });

  it('works on a changelog with no [Unreleased] section', () => {
    assert.equal(
      withSection('# Changelog\n', '1.0.0', '2026-01-01', '- feat: one'),
      '# Changelog\n\n## [1.0.0] - 2026-01-01\n\n- feat: one\n',
    );
  });
});

describe('sectionVersions and withoutSections', () => {
  it('lists the versions, and takes sections out', () => {
    assert.deepEqual(sectionVersions(RELEASED), ['1.1.0', '1.0.0']);
    assert.deepEqual(sectionVersions(CHANGELOG), []);
    assert.equal(withoutSections(RELEASED, ['1.1.0']), `${CHANGELOG}\n## [1.0.0] - 2026-01-01\n\n- feat: one\n`);
    assert.equal(withoutSections(RELEASED, ['1.1.0', '1.0.0']), CHANGELOG);
    assert.equal(withoutSections(RELEASED, []), RELEASED);
  });
});

describe('sectionLines and hasSection', () => {
  it('finds a version and its entries', () => {
    assert.equal(hasSection(RELEASED, '1.1.0'), true);
    assert.equal(hasSection(RELEASED, '1.1'), false);
    assert.deepEqual(sectionLines(RELEASED, '1.1.0'), ['- feat: two', '- fix: three']);
    assert.deepEqual(sectionLines(RELEASED, '1.0.0'), ['- feat: one']);
    assert.equal(sectionLines(RELEASED, '9.9.9'), null);
  });
});
