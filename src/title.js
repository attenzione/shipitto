import { parseArgs } from 'node:util';

import { TYPE_PREFIX, TYPES } from './fragments.js';

const USAGE = 'Usage: shipitto title <text>';

// A workflow command ends at the line's end and reads "%" as an escape.
function annotation(message) {
  return `::error::${message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`;
}

// Checks that a pull request title or a commit subject starts with a type, as a changelog entry
// does. A squash merge makes the title the commit subject on the default branch. Give the text
// after "--" when it may start with a dash.
export default async function title(args, { env, stdout, stderr }) {
  const { positionals } = parseArgs({ allowPositionals: true, args, options: {} });

  if (positionals.length !== 1) {
    stderr(USAGE);
    return 1;
  }

  const [text] = positionals;

  if (TYPE_PREFIX.test(text)) return 0;

  const message = `Title does not start with a type. Expected one of ${TYPES.join(', ')}, `
    + `then ": " and a description. Got: "${text.slice(0, 60)}"`;

  // An annotation on GitHub Actions, a compiler-style line anywhere else.
  if (env.GITHUB_ACTIONS === 'true') stdout(annotation(message));
  else stderr(`shipitto: ${message}`);

  return 1;
}
