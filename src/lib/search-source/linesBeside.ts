/**
 * The lines shown beside a hit (`lines_before`, `lines_after`): a hit's
 * neighbours in its source, no hits themselves, so no limit counts them.
 */
import type { ScanHit } from './lineMatch';

/** How many lines to show before and after each hit; absent, none. */
export interface LinesAsked {
  lines_before?: number | undefined;
  lines_after?: number | undefined;
}

/** A hit with the lines beside it, each once: a line two hits share is the earlier one's. */
export interface HitWithLines extends ScanHit {
  beside: readonly ScanHit[];
}

/**
 * Each of `hits` (one source's, in line order) with the lines beside it. A
 * hit is never repeated as a neighbour. With lines after it asked, its
 * snippet is its own line: what follows is shown line by line, not joined.
 */
export function withLinesBeside(
  lines: readonly string[],
  hits: readonly ScanHit[],
  { lines_before = 0, lines_after = 0 }: LinesAsked,
): HitWithLines[] {
  let shown = 0;
  return hits.map((hit, at) => {
    const next = hits[at + 1]?.line ?? lines.length + 1;
    const first = Math.max(shown + 1, hit.line - lines_before);
    const last = Math.min(next - 1, hit.line + lines_after);
    shown = Math.max(last, hit.line);
    const beside = lines
      .slice(first - 1, last)
      .map((snippet, index) => ({ line: first + index, snippet }))
      .filter(({ line }) => line !== hit.line);
    const own = lines[hit.line - 1];
    return {
      line: hit.line,
      snippet: lines_after > 0 && own !== undefined ? own : hit.snippet,
      beside,
    };
  });
}
