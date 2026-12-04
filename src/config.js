import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// The names the config may have. `init` writes the first.
export const CONFIG_FILES = ['.shipitto.json', '.shipitto.jsonc'];
export const CONFIG_FILE = CONFIG_FILES[0];

// `loadConfig` adds the name of the file the message is about.
function fail(message) {
  throw new Error(message);
}

// A bare path, or a path with the pattern that finds the version in it.
function versionFile(entry, index) {
  if (typeof entry === 'string' && entry) return { path: entry };

  if (entry && typeof entry === 'object' && typeof entry.path === 'string' && entry.path) {
    if (entry.pattern === undefined) return { path: entry.path };
    if (typeof entry.pattern !== 'string' || !entry.pattern) {
      fail(`versionFiles[${index}].pattern must be a regular expression, as a string.`);
    }
    return { path: entry.path, pattern: entry.pattern };
  }

  return fail(`versionFiles[${index}] must be a path, or an object with "path" and "pattern".`);
}

function versionFiles(value) {
  if (value === undefined) return [{ path: 'package.json' }];
  if (!Array.isArray(value) || value.length === 0) fail('versionFiles must be a list with at least one file.');
  return value.map(versionFile);
}

// `false` for a repository that ships without pull requests, otherwise `{ draft, releases }`.
// `releases: false` keeps pull requests for the work and releases straight to the default branch.
function pullRequests(value) {
  if (value === undefined || value === true) return { draft: true, releases: true };
  if (value === false) return false;

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of ['draft', 'releases']) {
      if (value[key] !== undefined && typeof value[key] !== 'boolean') {
        fail(`pullRequests.${key} must be true or false.`);
      }
    }
    return { draft: value.draft ?? true, releases: value.releases ?? true };
  }

  return fail('pullRequests must be true, false, or an object such as { "draft": false, "releases": false }.');
}

function settings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('must hold a JSON object.');

  return {
    pullRequests: pullRequests(raw.pullRequests),
    versionFiles: versionFiles(raw.versionFiles),
  };
}

// Every key is optional, and a repository with no config file gets the defaults. Either name
// holds JSON with comments and trailing commas.
export async function loadConfig(cwd) {
  const found = CONFIG_FILES.filter((file) => existsSync(path.join(cwd, file)));
  if (found.length > 1) throw new Error(`${found.join(' and ')} both exist: keep one.`);

  const [file] = found;
  if (!file) return settings({});

  // Imported here and not at the top: `title`, `validate` and `dependabot` read no config, and
  // this repository's own workflows run them from a checkout with no install.
  const { default: stripJsonComments } = await import('strip-json-comments');

  try {
    const text = await readFile(path.join(cwd, file), 'utf8');
    return settings(JSON.parse(stripJsonComments(text, { trailingCommas: true })));
  } catch (error) {
    throw new Error(`${file}: ${error.message}`);
  }
}
