import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

export const BUMPS = ['patch', 'minor', 'major'];

// The levels that continue and end a prerelease train.
export const TRAIN = ['pre', 'final'];

// A prerelease id such as "rc" or "beta": one identifier, and not a number.
const PRERELEASE_ID = /^(?!\d+$)[0-9A-Za-z-]+$/;

// The index of the quote that closes the string opening at `start`.
function stringEnd(text, start) {
  let index = start + 1;
  while (index < text.length && text[index] !== '"') index += text[index] === '\\' ? 2 : 1;
  return index;
}

function skipSpace(text, index) {
  while (/\s/.test(text[index] ?? '')) index += 1;
  return index;
}

// Where the value of the top-level "version" key sits in a JSON text. A "version" nested in
// another object, such as a dependency's, is passed over.
function jsonVersionSpan(text) {
  let depth = 0;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (char === '{' || char === '[') depth += 1;
    else if (char === '}' || char === ']') depth -= 1;
    else if (char === '"') {
      const end = stringEnd(text, index);
      const afterKey = skipSpace(text, end + 1);

      if (depth === 1 && text.slice(index + 1, end) === 'version' && text[afterKey] === ':') {
        const value = skipSpace(text, afterKey + 1);
        return text[value] === '"' ? [value + 1, stringEnd(text, value)] : null;
      }

      index = end;
    }
  }

  return null;
}

// The first match of the pattern, whose one capture group is the version.
function patternVersionSpan(text, file) {
  let regex;

  try {
    regex = new RegExp(file.pattern, 'dm');
  } catch (error) {
    throw new Error(`${file.path}: the pattern is not a regular expression: ${error.message}`);
  }

  return regex.exec(text)?.indices[1] ?? null;
}

// A file that holds the version and nothing else.
function plainVersionSpan(text) {
  const match = text.match(/^(\s*)(\S+)\s*$/);
  return match ? [match[1].length, match[1].length + match[2].length] : null;
}

function versionSpan(text, file) {
  let span;

  if (file.pattern) span = patternVersionSpan(text, file);
  else if (file.path.endsWith('.json')) span = jsonVersionSpan(text);
  else span = plainVersionSpan(text);

  if (!span) throw new Error(`${file.path}: no version found.`);
  return span;
}

async function readVersionFile(cwd, file) {
  let text;

  try {
    text = await readFile(path.join(cwd, file.path), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`${file.path}: the version file does not exist.`);
    throw error;
  }

  const [start, end] = versionSpan(text, file);
  return { end, start, text, version: text.slice(start, end) };
}

// The version every version file holds. They have to agree, or a release would start from a guess.
export async function currentVersion(cwd, config) {
  const versions = [];

  for (const file of config.versionFiles) {
    versions.push({ path: file.path, version: (await readVersionFile(cwd, file)).version });
  }

  const [first] = versions;

  if (versions.some(({ version }) => version !== first.version)) {
    const list = versions.map(({ path: file, version }) => `  ${file}: ${version}`).join('\n');
    throw new Error(`The version files disagree:\n${list}`);
  }

  if (!SEMVER.test(first.version)) {
    throw new Error(`${first.path} holds "${first.version}", which is not a semver version.`);
  }

  return first.version;
}

// Replaces the version text alone, so each file keeps its formatting.
export async function writeVersion(cwd, config, version) {
  const updates = [];

  // Read every file first: a file that cannot be bumped stops the run before any is written.
  for (const file of config.versionFiles) {
    const { end, start, text } = await readVersionFile(cwd, file);
    updates.push({ content: text.slice(0, start) + version + text.slice(end), path: file.path });
  }

  for (const update of updates) {
    await writeFile(path.join(cwd, update.path), update.content);
  }
}

// The version without its prerelease and build suffixes: "1.3.0" for "1.3.0-rc.2".
function core(version) {
  return version.split(/[-+]/)[0];
}

export function isPrerelease(version) {
  return version.split('+')[0].includes('-');
}

// The next version at a bump level. A prerelease or build suffix is dropped.
export function bump(version, level) {
  const [major, minor, patch] = core(version).split('.').map(Number);

  if (level === 'major') return `${major + 1}.0.0`;
  if (level === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

// The prerelease after this one: "1.3.0-rc.1" gives "1.3.0-rc.2", and "1.3.0-rc" gives "1.3.0-rc.1".
function nextPrerelease(version) {
  const [withoutBuild] = version.split('+');
  const identifiers = withoutBuild.slice(withoutBuild.indexOf('-') + 1).split('.');
  const last = identifiers.at(-1);

  if (/^\d+$/.test(last)) identifiers[identifiers.length - 1] = String(Number(last) + 1);
  else identifiers.push('1');

  return `${core(version)}-${identifiers.join('.')}`;
}

// The version a release level gives. Prereleases form a train:
//   "minor" with the id "rc"   1.2.3       gives  1.3.0-rc.1   starts it
//   "pre"                      1.3.0-rc.1  gives  1.3.0-rc.2   continues it
//   "final"                    1.3.0-rc.2  gives  1.3.0        ends it
// On a prerelease a bare bump level is refused: it would skip the version the train leads to.
export function nextVersion(current, level, id) {
  const prerelease = isPrerelease(current);

  if (TRAIN.includes(level)) {
    if (id !== undefined) throw new Error(`--pre goes with patch, minor or major, not with "${level}".`);

    if (!prerelease) {
      throw new Error(
        `"${level}" continues a prerelease, and ${current} is not one. `
          + 'Start one with "release <patch|minor|major> --pre <id>".',
      );
    }

    return level === 'final' ? core(current) : nextPrerelease(current);
  }

  if (id !== undefined) {
    if (!PRERELEASE_ID.test(id)) throw new Error(`"${id}" is not a prerelease id such as rc or beta.`);
    return `${bump(current, level)}-${id}.1`;
  }

  if (prerelease) {
    throw new Error(
      `${current} is a prerelease. Release "final" for ${core(current)}, "pre" for ${nextPrerelease(current)}, `
        + `or "${level} --pre <id>" to start another prerelease.`,
    );
  }

  return bump(current, level);
}
