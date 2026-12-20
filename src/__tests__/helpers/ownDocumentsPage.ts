/**
 * The examples of `docs/user-guide/OWN_PROFILES_PROMPTS_GUIDES.md`, read
 * verbatim: the document of each kind and family a reader copies, and the
 * calls and answers the page shows. A test stores them or starts a server
 * with them.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { repositoryRoot } from './repoRoot';

const PAGE = path.join(
  repositoryRoot(__dirname),
  'docs',
  'user-guide',
  'OWN_PROFILES_PROMPTS_GUIDES.md',
);

const FENCE = '```';

/** The first fenced block after each of `marks`, found one after the other: its lines, each with its line end. */
export function pageBlock(...marks: readonly string[]): string {
  const lines = readFileSync(PAGE, 'utf8').split('\n');
  let at = 0;
  for (const mark of marks) {
    const found = lines.findIndex(
      (line, index) => index >= at && line.includes(mark),
    );
    if (found < 0) throw new Error(`the page has no "${mark}"`);
    at = found + 1;
  }
  const open = lines.findIndex(
    (line, index) => index >= at && line.startsWith(FENCE),
  );
  const close = lines.indexOf(FENCE, open + 1);
  if (open < 0 || close < 0) {
    throw new Error(`no block after "${marks.join('", "')}"`);
  }
  return `${lines.slice(open + 1, close).join('\n')}\n`;
}

const HEADINGS = {
  profile: '## A tool profile',
  guide: '## A guide',
  prompt: '## A prompt',
} as const;

/** The example of `kind` the page gives for `family`. */
export const pageExample = (
  kind: keyof typeof HEADINGS,
  family: 'core' | 'compact',
): string =>
  pageBlock(HEADINGS[kind], family === 'core' ? 'For core:' : 'For compact:');
