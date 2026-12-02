import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const CONFIG_FILE = '.shipitto.json';

function fail(message) {
  throw new Error(`${CONFIG_FILE}: ${message}`);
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

// `false` for a repository that ships without pull requests, otherwise `{ draft }`.
function pullRequests(value) {
  if (value === undefined || value === true) return { draft: true };
  if (value === false) return false;

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (value.draft !== undefined && typeof value.draft !== 'boolean') {
      fail('pullRequests.draft must be true or false.');
    }
    return { draft: value.draft ?? true };
  }

  return fail('pullRequests must be true, false, or an object such as { "draft": false }.');
}

// Every key is optional, and a repository with no config file gets the defaults.
export async function loadConfig(cwd) {
  let raw = {};

  try {
    raw = JSON.parse(await readFile(path.join(cwd, CONFIG_FILE), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') fail(error.message);
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('must hold a JSON object.');

  return {
    pullRequests: pullRequests(raw.pullRequests),
    versionFiles: versionFiles(raw.versionFiles),
  };
}
