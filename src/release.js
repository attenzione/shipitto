import { mkdir, readFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { compareVersions, hasSection, readChangelog, today, withSection, writeChangelog } from './changelog.js';
import { loadConfig } from './config.js';
import { RELEASES_DIR, topLevelBullets, UNRELEASED_DIR, unreleasedFragments } from './fragments.js';
import { fragmentProblems } from './validate.js';
import { bump, BUMPS, currentVersion, SEMVER, writeVersion } from './versionfiles.js';

const USAGE = 'Usage: shipitto release <patch|minor|major|x.y.z> [--date <YYYY-MM-DD>] [--dry-run]';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Writes the new version to the version files, folds the unreleased fragments into CHANGELOG.md
// and files them under the version. Prints the version, then the released entries. A dry run
// makes every check and prints the same, and writes nothing.
export default async function release(args, { cwd, stdout, stderr }) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    args,
    options: { date: { type: 'string' }, 'dry-run': { type: 'boolean' } },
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

  if (BUMPS.includes(target)) {
    version = bump(current, target);
  } else if (SEMVER.test(target)) {
    // The same version is let through: a repository's first release may be the version its files
    // already hold. A second release of it is refused below, by its section.
    if (compareVersions(target, current) < 0) {
      stderr(`Error: ${target} is below the current version ${current}.`);
      return 1;
    }

    version = target;
  } else {
    stderr(`Error: "${target}" is neither a bump level (patch, minor, major) nor a semver version.`);
    return 1;
  }

  const changelog = await readChangelog(cwd);

  if (hasSection(changelog, version)) {
    stderr(`Error: CHANGELOG.md already has a ${version} section.`);
    return 1;
  }

  const fragments = await unreleasedFragments(cwd);
  const contents = await Promise.all(
    fragments.map((name) => readFile(path.join(cwd, UNRELEASED_DIR, name), 'utf8')),
  );

  // A malformed fragment would put a malformed line into the changelog, so nothing is written.
  const broken = fragments.filter((_, index) => fragmentProblems(contents[index]).length > 0);

  if (broken.length > 0) {
    stderr(`Error: fix these fragments first, "shipitto validate" says what is wrong:\n  ${broken.join('\n  ')}`);
    return 1;
  }

  const entries = contents.map(topLevelBullets).filter(Boolean).join('\n')
    || `- chore: bump version to ${version} only, no changes`;

  if (values['dry-run']) {
    stdout(version);
    stdout(entries);
    return 0;
  }

  await writeVersion(cwd, config, version);
  await writeChangelog(cwd, withSection(changelog, version, date, entries));

  const directory = path.join(cwd, RELEASES_DIR, version);
  await mkdir(directory, { recursive: true });

  for (const name of fragments) {
    await rename(path.join(cwd, UNRELEASED_DIR, name), path.join(directory, name));
  }

  stdout(version);
  stdout(entries);
  return 0;
}
