import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const CHANGELOG_FILE = 'CHANGELOG.md';

// "## [1.2.3] - 2026-01-31". The [Unreleased] heading is not a version and stays in the preamble.
const VERSION_HEADING = /^## \[(\d+\.\d+\.\d+(?:[-+][^\]]*)?)\]/;

function parse(version) {
  const [core, prerelease = ''] = version.split('+')[0].split(/-(.*)/s);
  return { numbers: core.split('.').map(Number), prerelease };
}

// Two prerelease suffixes, identifier by identifier, as Semantic Versioning orders them: numbers
// by value, a number below a word, and the shorter one first when the rest is the same. That puts
// "rc.2" below "rc.10", which a comparison of the text would not.
function comparePrereleases(a, b) {
  const left = a.split('.');
  const right = b.split('.');

  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if (left[index] === undefined) return -1;
    if (right[index] === undefined) return 1;
    if (left[index] === right[index]) continue;

    const leftIsNumber = /^\d+$/.test(left[index]);
    const rightIsNumber = /^\d+$/.test(right[index]);

    if (leftIsNumber && rightIsNumber) return Number(left[index]) - Number(right[index]);
    if (leftIsNumber !== rightIsNumber) return leftIsNumber ? -1 : 1;
    return left[index] < right[index] ? -1 : 1;
  }

  return 0;
}

// Negative when `a` is the lower version. A prerelease is lower than its release.
export function compareVersions(a, b) {
  const left = parse(a);
  const right = parse(b);

  for (let index = 0; index < 3; index += 1) {
    if (left.numbers[index] !== right.numbers[index]) return left.numbers[index] - right.numbers[index];
  }

  if (left.prerelease === right.prerelease) return 0;
  if (!left.prerelease) return 1;
  if (!right.prerelease) return -1;
  return comparePrereleases(left.prerelease, right.prerelease);
}

// The local date, as a release is cut on its author's machine.
export function today() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Everything above the first version section, and then one entry per version section.
function split(content) {
  const lines = content.split('\n');
  const starts = [];

  lines.forEach((line, index) => {
    const match = line.match(VERSION_HEADING);
    if (match) starts.push({ index, version: match[1] });
  });

  const sections = starts.map((start, position) => ({
    text: lines.slice(start.index, starts[position + 1]?.index).join('\n'),
    version: start.version,
  }));

  return { preamble: lines.slice(0, starts[0]?.index).join('\n'), sections };
}

function join({ preamble, sections }) {
  const blocks = [preamble, ...sections.map((section) => section.text)].map((text) => text.trimEnd());
  return `${blocks.filter(Boolean).join('\n\n')}\n`;
}

export async function readChangelog(cwd) {
  try {
    return await readFile(path.join(cwd, CHANGELOG_FILE), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`${CHANGELOG_FILE} does not exist. Run "shipitto init" first.`);
    throw error;
  }
}

export async function writeChangelog(cwd, content) {
  await writeFile(path.join(cwd, CHANGELOG_FILE), content);
}

export function hasSection(content, version) {
  return split(content).sections.some((section) => section.version === version);
}

// The versions that have a section, in the order the file lists them.
export function sectionVersions(content) {
  return split(content).sections.map((section) => section.version);
}

export function withoutSections(content, versions) {
  const changelog = split(content);
  changelog.sections = changelog.sections.filter((section) => !versions.includes(section.version));
  return join(changelog);
}

// Puts the section where its version belongs, newest first, or over the section it already has.
export function withSection(content, version, date, bullets) {
  const changelog = split(content);
  const section = { text: `## [${version}] - ${date}\n\n${bullets}`, version };
  const existing = changelog.sections.findIndex((other) => other.version === version);

  if (existing !== -1) {
    changelog.sections[existing] = section;
  } else {
    const older = changelog.sections.findIndex((other) => compareVersions(other.version, version) < 0);
    changelog.sections.splice(older === -1 ? changelog.sections.length : older, 0, section);
  }

  return join(changelog);
}

// The lines of one version's section, without its heading or blank lines.
export function sectionLines(content, version) {
  const section = split(content).sections.find((other) => other.version === version);
  if (!section) return null;

  return section.text
    .split('\n')
    .slice(1)
    .filter((line) => line.trim());
}
