/**
 * The frontmatter of a guide or a prompt: a YAML mapping between two lines
 * `---` at the top of the document. Which keys a document takes is its
 * kind's; nothing here judges them.
 */
import type { JsonObject } from '../json.js';
import { readYamlMapping } from '../yamlText.js';

export interface Frontmatter {
  readonly keys: JsonObject;
  /** The text below the closing line, as written. */
  readonly body: string;
}

const FENCE = '---';
const BYTE_ORDER_MARK = '\uFEFF';

/** Where the line that begins at `start` ends, its line break included. */
function lineEnd(text: string, start: number): number {
  const end = text.indexOf('\n', start);
  return end === -1 ? text.length : end + 1;
}

/**
 * The frontmatter of `text`; `undefined` where its first line is not `---`:
 * the document has none. `faults`: it opens one that cannot be read. A line
 * a fault names is counted in the document. A byte order mark before the
 * first line is no part of it.
 */
export function readFrontmatter(
  text: string,
): Frontmatter | { readonly faults: readonly string[] } | undefined {
  const first = text.startsWith(BYTE_ORDER_MARK) ? BYTE_ORDER_MARK.length : 0;
  const open = lineEnd(text, first);
  if (text.slice(first, open).trimEnd() !== FENCE) return undefined;
  let start = open;
  while (start < text.length) {
    const end = lineEnd(text, start);
    if (text.slice(start, end).trimEnd() === FENCE) {
      const read = readYamlMapping(`\n${text.slice(open, start)}`);
      return 'fault' in read
        ? { faults: [`the frontmatter ${read.fault}`] }
        : { keys: read.mapping, body: text.slice(end) };
    }
    start = end;
  }
  return { faults: ['the frontmatter has no closing line ---'] };
}
