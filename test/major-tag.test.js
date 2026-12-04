import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

// Where another repository is told how to call the reusable workflows: the files `init` writes,
// the README, and the header of each reusable workflow. A reusable workflow calls this
// repository's actions by the same tag, so its steps are read too.
const FILES = [
  'README.md',
  '.github/workflows/changelog.yml',
  '.github/workflows/dependabot.yml',
  ...readdirSync(path.join(ROOT, 'templates'), { recursive: true })
    .filter((file) => /\.(md|yml)$/.test(file))
    .map((file) => path.join('templates', file)),
];

const REFERENCE = /attenzione\/shipitto\/(?:\.github\/workflows\/[\w-]+\.yml|\.github\/actions\/[\w-]+)@v(\d+)/g;

function references() {
  return FILES.flatMap((file) =>
    [...readFileSync(path.join(ROOT, file), 'utf8').matchAll(REFERENCE)].map((match) => ({
      file,
      major: Number(match[1]),
    }))
  );
}

describe('the major tag the reusable workflows are called by', () => {
  // The publish workflow moves the tag of the major it releases. Below 1.0.0 nothing is published
  // yet, and the first release is 1.0.0, so the references say "v1" from the start.
  it('is the major of the package wherever it is written', () => {
    const { version } = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const major = Math.max(Number(version.split('.')[0]), 1);
    const found = references();

    assert.ok(found.length > 0, 'no reference to a reusable workflow was found');
    assert.deepEqual(
      found.filter((reference) => reference.major !== major),
      [],
    );
  });
});
