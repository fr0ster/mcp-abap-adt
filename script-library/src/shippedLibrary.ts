/**
 * The shipped library as its sources say it: each script with its header
 * parsed, each group's use text parsed. What its generated words are made
 * from (`makePieces.ts`); the provider serves those and reads no header.
 */
import {
  catalogUri,
  type LibraryScript,
  parseUse,
  type UseText,
} from './catalog.js';
import { parseHeader } from './header.js';
import { SHIPPED_SCRIPTS, SHIPPED_USE_TEXTS } from './shipped.js';

/**
 * The shipped library (`shipped.ts`, generated from `scripts/`): each
 * script with its parsed header, each group's use text parsed. A shipped
 * header that is not complete throws: the shipped suite holds every one
 * complete.
 */
export function shippedLibrary(): {
  readonly scripts: readonly LibraryScript[];
  readonly useTexts: Readonly<Record<string, UseText>>;
} {
  const scripts = SHIPPED_SCRIPTS.map((source): LibraryScript => {
    const header = parseHeader(source.code);
    if ('problems' in header) {
      throw new Error(
        `The shipped script ${source.group}/${source.set}/${source.name}.js has a header that cannot be read: ${header.problems.join('; ')}`,
      );
    }
    return { ...source, header };
  });
  const useTexts: Record<string, UseText> = {};
  for (const use of SHIPPED_USE_TEXTS) useTexts[use.group] = parseUse(use.text);
  return { scripts, useTexts };
}

/** Whether `uri` is the catalog of a group of the shipped library. */
export function isLibraryCatalog(uri: string): boolean {
  return SHIPPED_USE_TEXTS.some(({ group }) => uri === catalogUri(group));
}
