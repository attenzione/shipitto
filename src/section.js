import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { readChangelog, withSection, writeChangelog } from './changelog.js';
import { RELEASES_DIR, compareBytes, isFragment, topLevelBullets } from './fragments.js';
import { SEMVER } from './versionfiles.js';

const USAGE = 'Usage: shipitto section <version> --date <YYYY-MM-DD> [<fragment>...]';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Writes, or writes over, the CHANGELOG.md section of a version that is already released, from
// its archived fragments. This is how a changelog is rebuilt from history: the entries appear in
// the order the fragments are given, or by file name when none is.
export default async function section(args, { cwd, stdout, stderr }) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    args,
    options: { date: { type: 'string' } },
  });
  const [version, ...given] = positionals;

  if (!version || !values.date) {
    stderr(USAGE);
    return 1;
  }

  if (!SEMVER.test(version)) {
    stderr(`Error: "${version}" is not a semver version.`);
    return 1;
  }

  if (!DATE.test(values.date)) {
    stderr(`Error: "${values.date}" is not a date such as 2026-01-31.`);
    return 1;
  }

  let files = given;

  if (files.length === 0) {
    const directory = path.join(RELEASES_DIR, version);

    try {
      files = (await readdir(path.join(cwd, directory)))
        .filter(isFragment)
        .sort(compareBytes)
        .map((name) => path.join(directory, name));
    } catch {
      files = [];
    }
  }

  const contents = await Promise.all(files.map((file) => readFile(path.resolve(cwd, file), 'utf8')));
  const entries = contents.map(topLevelBullets).filter(Boolean).join('\n');

  if (!entries) {
    stderr(`Error: no entries found for ${version}. Give its fragments, or put them in ${RELEASES_DIR}/${version}/.`);
    return 1;
  }

  await writeChangelog(cwd, withSection(await readChangelog(cwd), version, values.date, entries));
  stdout(entries);
  return 0;
}
