import { parseArgs } from 'node:util';

import { loadConfig } from './config.js';
import { entryLines, unreleased } from './fragments.js';
import { bump, BUMPS, currentVersion, isPrerelease, nextVersion } from './versionfiles.js';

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
  const fragments = await unreleased(cwd);
  const entries = fragments.flatMap(entryLines);

  // On a prerelease the choice is the next one or the final version, and no bump is suggested.
  const train = isPrerelease(version);

  return {
    entries,
    fragments: fragments.map(({ name }) => name),
    next: train
      ? { pre: nextVersion(version, 'pre'), final: nextVersion(version, 'final') }
      : Object.fromEntries(BUMPS.map((level) => [level, bump(version, level)])),
    pullRequests: config.pullRequests,
    suggested: train ? null : suggestedBump(version, entries),
    version,
  };
}

function pullRequestsLine(pullRequests) {
  if (!pullRequests) return 'off, work ships straight to the default branch';
  const opened = pullRequests.draft ? 'on, opened as drafts' : 'on, opened ready for review';
  return pullRequests.releases ? opened : `${opened}; releases ship straight to the default branch`;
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
      state.suggested ? `Suggested bump: ${state.suggested}` : `Prerelease of ${state.next.final}:`,
      ...Object.entries(state.next).map(([level, version]) => `  ${level.padEnd(5)}  ${version}`),
    ].join('\n'),
  );

  return 0;
}
