import { parseArgs } from 'node:util';

import { fragmentPath, git } from './fragments.js';

// Prints where the fragment of a branch belongs: the current branch, or the one named.
export default async function fragment(args, { cwd, stdout, stderr }) {
  const { values } = parseArgs({ args, options: { branch: { type: 'string' } } });
  const branch = values.branch ?? git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);

  if (branch === 'HEAD') {
    stderr('Error: no branch is checked out. Name one with --branch.');
    return 1;
  }

  stdout(fragmentPath(branch));
  return 0;
}
