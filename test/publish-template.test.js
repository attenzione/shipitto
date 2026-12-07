import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const TEMPLATE = fileURLToPath(new URL('../templates/workflows/publish.yml', import.meta.url));

// The lines GitHub reads: neither blank nor a comment.
const live = readFileSync(TEMPLATE, 'utf8').split('\n').filter((line) => line.trim() && !/^\s*#/.test(line));

describe('the publish template', () => {
  // GitHub fails a workflow file that has no job, so the template is a whole workflow as it is,
  // and what it holds beyond the header is one job that never runs.
  it('is a workflow whose one job never runs', () => {
    assert.deepEqual(live, [
      'name: Publish',
      'on:',
      '  release:',
      '    types: [released]',
      'permissions:',
      '  contents: read',
      'jobs:',
      '  nothing:',
      '    name: Nothing to publish',
      '    if: false',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - run: exit 0',
    ]);
  });
});
