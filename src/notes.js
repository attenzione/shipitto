import { parseArgs } from 'node:util';

import { readChangelog, sectionLines } from './changelog.js';

// Prints the entries of one released version: the body of a release pull request, or, with
// --plain, an annotated tag's message, which reads better without code spans.
export default async function notes(args, { cwd, stdout, stderr }) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    args,
    options: { plain: { type: 'boolean' } },
  });
  const [version] = positionals;

  if (!version) {
    stderr('Usage: shipitto notes <version> [--plain]');
    return 1;
  }

  const lines = sectionLines(await readChangelog(cwd), version.replace(/^v/, ''));

  if (!lines) {
    stderr(`Error: CHANGELOG.md has no ${version} section.`);
    return 1;
  }

  stdout(lines.map((line) => (values.plain ? line.replaceAll('`', '') : line)).join('\n'));
  return 0;
}
