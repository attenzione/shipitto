import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { loadConfig } from './config.js';
import { UNRELEASED_DIR, topLevelBullets, unreleasedFragments } from './fragments.js';
import { BUMPS, bump, currentVersion } from './versionfiles.js';

const BREAKING = /^- \w+(\([^)]+\))?!:/;
const FEATURE = /^- feat(\([^)]+\))?!?:/;

// A breaking change is a major release, or a minor one while the version is still 0.x.
function suggestedBump(version, entries) {
  if (entries.some((entry) => BREAKING.test(entry))) return version.startsWith('0.') ? 'minor' : 'major';
  if (entries.some((entry) => FEATURE.test(entry))) return 'minor';
  return 'patch';
}

export async function readStatus(cwd) {
  const config = await loadConfig(cwd);
  const version = await currentVersion(cwd, config);
  const fragments = await unreleasedFragments(cwd);

  const contents = await Promise.all(
    fragments.map((name) => readFile(path.join(cwd, UNRELEASED_DIR, name), 'utf8')),
  );
  const entries = contents.map(topLevelBullets).filter(Boolean).join('\n').split('\n').filter(Boolean);

  return {
    entries,
    fragments,
    next: Object.fromEntries(BUMPS.map((level) => [level, bump(version, level)])),
    pullRequests: config.pullRequests,
    suggested: suggestedBump(version, entries),
    version,
  };
}

function pullRequestsLine(pullRequests) {
  if (!pullRequests) return 'off, work ships straight to the default branch';
  return pullRequests.draft ? 'on, opened as drafts' : 'on, opened ready for review';
}

// What a release would start from: the version, the unreleased entries and the candidate versions.
export default async function status(args, { cwd, stdout }) {
  const { values } = parseArgs({ args, options: { json: { type: 'boolean' } } });
  const state = await readStatus(cwd);

  if (values.json) {
    stdout(JSON.stringify(state, null, 2));
    return 0;
  }

  const count = state.fragments.length;

  stdout(
    [
      `Version: ${state.version}`,
      `Pull requests: ${pullRequestsLine(state.pullRequests)}`,
      '',
      count ? `Unreleased (${count} ${count === 1 ? 'fragment' : 'fragments'}):` : 'Unreleased: nothing',
      ...state.entries,
      '',
      `Suggested bump: ${state.suggested}`,
      ...BUMPS.map((level) => `  ${level}  ${state.next[level]}`),
    ].join('\n'),
  );

  return 0;
}
