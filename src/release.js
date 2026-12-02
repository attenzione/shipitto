import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import {
  compareVersions,
  hasSection,
  readChangelog,
  sectionLines,
  sectionVersions,
  today,
  withoutSections,
  withSection,
  writeChangelog,
} from './changelog.js';
import { loadConfig } from './config.js';
import { entryLines, isFragment, RELEASES_DIR, unreleased, UNRELEASED_DIR } from './fragments.js';
import { fragmentProblems } from './validate.js';
import { BUMPS, currentVersion, isPrerelease, nextVersion, SEMVER, TRAIN, writeVersion } from './versionfiles.js';

const USAGE =
  'Usage: shipitto release <patch|minor|major|pre|final|x.y.z> [--pre <id>] [--date <YYYY-MM-DD>] [--dry-run]';

const LEVELS = [...BUMPS, ...TRAIN];

// What a release with no fragment writes. A final version does not carry it over from a prerelease.
const PLACEHOLDER = /^- chore: bump version to \S+ only, no changes$/;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// The prerelease sections a final version takes in, newest first: those below it and above the
// final version before it. For 1.3.0 after 1.2.3 that is every 1.3.0-rc.N, and for a 2.0.0 that a
// train towards 1.3.0 ended in, it is those too.
function prereleasesBefore(changelog, version) {
  const below = sectionVersions(changelog).filter((other) => compareVersions(other, version) < 0);
  const [floor] = below.filter((other) => !isPrerelease(other)).sort((a, b) => compareVersions(b, a));

  return below
    .filter((other) => isPrerelease(other) && (!floor || compareVersions(other, floor) > 0))
    .sort((a, b) => compareVersions(b, a));
}

// Moves the fragments filed under a prerelease to the final version's directory. Two prereleases
// may each hold a fragment of one name, from a branch name used twice: the later arrival keeps its
// prerelease in its name, as "fix-typo.rc.1.md".
async function foldArchive(cwd, prerelease, directory) {
  const source = path.join(cwd, RELEASES_DIR, prerelease);
  let names;

  try {
    names = await readdir(source);
  } catch {
    return;
  }

  for (const name of names.filter(isFragment)) {
    const suffix = prerelease.slice(prerelease.indexOf('-') + 1);
    const taken = existsSync(path.join(directory, name));
    const target = taken ? `${name.slice(0, -'.md'.length)}.${suffix}.md` : name;

    await rename(path.join(source, name), path.join(directory, target));
  }

  // The directory stays when it holds anything that is not a fragment.
  await rmdir(source).catch(() => {});
}

// Writes the new version to the version files, folds the unreleased fragments into CHANGELOG.md
// and files them under the version. Prints the version, then the released entries. A final
// version takes in the prereleases that led to it: their entries follow its own, their sections
// leave the changelog and their fragments are filed with its own. A dry run makes every check and
// prints the same, and writes nothing.
export default async function release(args, { cwd, stdout, stderr }) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    args,
    options: { date: { type: 'string' }, 'dry-run': { type: 'boolean' }, pre: { type: 'string' } },
  });
  const [target] = positionals;
  const date = values.date ?? today();

  if (!target || positionals.length > 1) {
    stderr(USAGE);
    return 1;
  }

  if (!DATE.test(date)) {
    stderr(`Error: "${date}" is not a date such as 2026-01-31.`);
    return 1;
  }

  const config = await loadConfig(cwd);
  const current = await currentVersion(cwd, config);
  let version;

  if (LEVELS.includes(target)) {
    version = nextVersion(current, target, values.pre);
  } else if (SEMVER.test(target)) {
    if (values.pre !== undefined) {
      stderr(`Error: --pre goes with patch, minor or major. ${target} already says what it is.`);
      return 1;
    }

    // The same version is let through: a repository's first release may be the version its files
    // already hold. A second release of it is refused below, by its section.
    if (compareVersions(target, current) < 0) {
      stderr(`Error: ${target} is below the current version ${current}.`);
      return 1;
    }

    version = target;
  } else {
    stderr(`Error: "${target}" is neither a level (${LEVELS.join(', ')}) nor a semver version.`);
    return 1;
  }

  const changelog = await readChangelog(cwd);

  if (hasSection(changelog, version)) {
    stderr(`Error: CHANGELOG.md already has a ${version} section.`);
    return 1;
  }

  const fragments = await unreleased(cwd);

  // A malformed fragment would put a malformed line into the changelog, so nothing is written.
  const broken = fragments.filter(({ content }) => fragmentProblems(content).length > 0).map(({ name }) => name);

  if (broken.length > 0) {
    stderr(`Error: fix these fragments first, "shipitto validate" says what is wrong:\n  ${broken.join('\n  ')}`);
    return 1;
  }

  const folded = isPrerelease(version) ? [] : prereleasesBefore(changelog, version);
  const inherited = folded.flatMap((other) => sectionLines(changelog, other)).filter((line) => !PLACEHOLDER.test(line));
  const entries = [...fragments.flatMap(entryLines), ...inherited].join('\n')
    || `- chore: bump version to ${version} only, no changes`;

  if (values['dry-run']) {
    stdout(version);
    stdout(entries);
    return 0;
  }

  await writeVersion(cwd, config, version);
  await writeChangelog(cwd, withSection(withoutSections(changelog, folded), version, date, entries));

  const directory = path.join(cwd, RELEASES_DIR, version);
  await mkdir(directory, { recursive: true });

  for (const { name } of fragments) {
    await rename(path.join(cwd, UNRELEASED_DIR, name), path.join(directory, name));
  }

  for (const prerelease of folded) {
    await foldArchive(cwd, prerelease, directory);
  }

  stdout(version);
  stdout(entries);
  return 0;
}
