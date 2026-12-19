/**
 * The words of the shipped library, made from its scripts' headers and its
 * use texts: what `npm run library:generate` writes into
 * `shippedPieces.ts`, and `shippedPieces.test.ts` compares it with. No
 * server runs this.
 */
import {
  type LibraryScript,
  scriptPieces,
  type UsePieces,
  usePieces,
  type WordedScript,
} from './catalog.js';
import { shippedLibrary } from './shippedLibrary.js';

/** A shipped script's header and words; its code stays in `shipped.ts`. */
export type ShippedPieces = Omit<WordedScript, 'code'>;

/** Every shipped script's and group's words, in the library's order. */
export function makeShippedPieces(): {
  readonly scripts: readonly ShippedPieces[];
  readonly uses: Readonly<Record<string, UsePieces>>;
} {
  const { scripts, useTexts } = shippedLibrary();
  return {
    scripts: scripts.map((script: LibraryScript): ShippedPieces => {
      const { group, set, name, header } = script;
      return {
        group,
        set,
        name,
        header,
        pieces: scriptPieces(script, useTexts[group]),
      };
    }),
    uses: Object.fromEntries(
      Object.entries(useTexts).map(([group, use]) => [group, usePieces(use)]),
    ),
  };
}
