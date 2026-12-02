import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

export const BUMPS = ['patch', 'minor', 'major'];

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

// The next version at a bump level. A prerelease or build suffix is dropped.
export function bump(version, level) {
  const [major, minor, patch] = version.split(/[-+]/)[0].split('.').map(Number);

  if (level === 'major') return `${major + 1}.0.0`;
  if (level === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}
