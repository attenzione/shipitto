#!/usr/bin/env node

import { readFileSync } from 'node:fs';

import dependabot from '../src/dependabot.js';
import fragment from '../src/fragment.js';
import init from '../src/init.js';
import notes from '../src/notes.js';
import release from '../src/release.js';
import section from '../src/section.js';
import status from '../src/status.js';
import title from '../src/title.js';
import validate from '../src/validate.js';

const COMMANDS = { dependabot, fragment, init, notes, release, section, status, title, validate };

const USAGE = `Usage: shipitto <command> [args]

Commands:
  init                                     scaffold .changelog/, CHANGELOG.md, the config and the workflows
  fragment [--branch <name>]               print where the fragment of a branch belongs
  validate [<file>...] [--base <ref>]      check fragments; with --base, require one on this branch
  title <text>                             check that a pull request title or commit subject starts with a type
  status [--json]                          print the version, the unreleased entries and the next versions
  release <patch|minor|major|pre|final|x.y.z> [--pre <id>] [--date <date>] [--dry-run]
                                           bump the version files and fold the fragments into CHANGELOG.md
  notes <version> [--plain]                print a released section of CHANGELOG.md
  section <version> --date <date> [<fragment>...]
                                           write a released version's section from its fragments
  dependabot <branch> <title> [packages]   write the fragment for a Dependabot pull request`;

const [name, ...args] = process.argv.slice(2);

if (name === '--version' || name === '-v') {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  console.log(pkg.version);
  process.exit(0);
}

const HELP = ['--help', '-h'];

const command = Object.hasOwn(COMMANDS, name ?? '') ? COMMANDS[name] : null;

// `shipitto --help` or `shipitto <command> --help`. Only the first argument is read, so a branch
// or a title further along that happens to be "-h" stays what the command takes it for.
const wantsHelp = HELP.includes(name) || (command !== null && HELP.includes(args[0]));

if (!command || wantsHelp) {
  console.error(USAGE);
  process.exit(wantsHelp ? 0 : 1);
}

const context = {
  cwd: process.cwd(),
  env: process.env,
  stdout: (text) => console.log(text),
  stderr: (text) => console.error(text),
};

try {
  process.exitCode = (await command(args, context)) ?? 0;
} catch (error) {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
}
