/**
 * The four binaries: two families of tools — core's and compact's — each on
 * stdio and Streamable HTTP. A binary is chosen by what is installed; the set
 * and the profile by `--set` and `--profile`.
 * `--exposition` (and the compact `ro` / `rw`) is gone, and passing it
 * stops the start with a sentence naming the binary and the parameters that
 * serve what the words asked for, of the binary's own transport.
 *
 * Plain code over the words, no regular expression.
 */

import type { JsonValue } from '../json';
import type { RemovedParameter } from './authParameters.js';

/** The transport a binary serves: one binary per transport and tool set. */
export type ServedTransport = 'stdio' | 'http';

/** The tool sets: each family's `rw`, and its `ro` named `-ro`. */
export type ToolSetKind = 'core' | 'core-ro' | 'compact' | 'compact-ro';

/** The families of tools, one binary per transport each. */
export type BinaryFamily = 'core' | 'compact';

/** A binary: its command and its npm package. */
export interface Binary {
  readonly bin: string;
  readonly pkg: string;
}

/** The binaries per transport. */
export type BinaryInventory = Readonly<
  Record<ServedTransport, Readonly<Record<BinaryFamily, Binary>>>
>;

/** The binary of each family, per transport. */
export const BINARIES: BinaryInventory = {
  stdio: {
    core: { bin: 'mcp-abap-adt', pkg: '@mcp-abap-adt/core' },
    compact: { bin: 'mcp-abap-adt-compact', pkg: '@mcp-abap-adt/compact' },
  },
  http: {
    core: { bin: 'mcp-abap-adt-http', pkg: '@mcp-abap-adt/http' },
    compact: {
      bin: 'mcp-abap-adt-compact-http',
      pkg: '@mcp-abap-adt/compact-http',
    },
  },
};

/** The binary of `family` on `transport`. */
export function binaryOf(
  transport: ServedTransport,
  family: BinaryFamily,
): Binary {
  return BINARIES[transport][family];
}

/** "`mcp-abap-adt` (`@mcp-abap-adt/core`)" */
const named = ({ bin, pkg }: Binary): string => `\`${bin}\` (\`${pkg}\`)`;

/** The words that refuse `low`, verbatim. */
export const LOW_SET_GONE =
  'the low set is gone from mcp-abap-adt / -http; use mcp-abap-adt-compact (or -compact-http)';

/**
 * The word of a removed `--exposition` its refusal answers, when the words
 * hold several: the one asking for the most (writes before reads), `low`
 * and `compact` first since no binary of the family serves them.
 */
const DECIDING_ORDER = [
  'low',
  'compact',
  'high',
  'rw',
  'debug',
  'readonly',
  'ro',
] as const;

type DecidingWord = (typeof DECIDING_ORDER)[number];

/** The parameters serving every tool of a family, and those serving its reads. */
const WRITE_AND_FULL = 'with --set rw --profile full';
const FULL_READS = 'with --profile full';

/** `a,b` / `['a','b']` → lower-cased trimmed words. Plain code. */
function wordsOf(value: JsonValue | undefined): string[] {
  const items = Array.isArray(value)
    ? value.map(String)
    : [String(value ?? '')];
  return items.flatMap((item) =>
    item
      .toLowerCase()
      .split(',')
      .map((word) => word.trim())
      .filter((word) => word !== ''),
  );
}

/** The deciding word of `value`, or undefined when it holds none of them. */
export function decidingWord(
  value: JsonValue | undefined,
): DecidingWord | undefined {
  const words = wordsOf(value);
  return DECIDING_ORDER.find((word) => words.includes(word));
}

/**
 * The sentence that refuses a removed `--exposition` in a binary of
 * `family` serving `transport`, given the form used and its value — one
 * sentence per word. It names the binary serving what the words
 * asked for, of the same transport; `low` keeps that sentence verbatim in
 * the full binaries, and says to drop the flag in the compact ones.
 */
export function expositionGoneWords(
  family: BinaryFamily,
  transport: ServedTransport,
  form: string,
  value: JsonValue | undefined,
): string {
  const binaries = BINARIES[transport];
  const gone = `${form} is gone (19.0.0): --set and --profile choose the tools, so remove it`;
  const word = decidingWord(value);
  switch (word) {
    case 'low':
      // The refusal sentence in the full binaries; a compact one already serves
      // the low set's analogue, so it says to drop the flag.
      return family === 'core'
        ? LOW_SET_GONE
        : `${gone}; the low set is gone from mcp-abap-adt / -http, and this binary serves its analogue, the compact tools`;
    case 'compact':
      return `${gone}; the compact tools are served by ${named(binaries.compact)} ${WRITE_AND_FULL}, those of the set ro ${FULL_READS}`;
    case 'high':
      return `${gone}; the high tools are served, beside the readonly ones, by ${named(binaries.core)} ${WRITE_AND_FULL}`;
    case 'rw':
      return `${gone}; all compact tools are served by ${named(binaries.compact)} ${WRITE_AND_FULL}`;
    case 'debug':
      return family === 'core'
        ? `${gone}; the debugger is served by ${named(binaries.core)} with --profile support/debug or --profile full`
        : `${gone}; the compact debugger is served by ${named(binaries.compact)} with --profile support/debug or --profile full`;
    case 'readonly':
      return `${gone}; the readonly tools (with system and search), beside the runs and the debugger, are served by ${named(binaries.core)} ${FULL_READS}`;
    case 'ro':
      return `${gone}; the compact tools that change no development object are served by ${named(binaries.compact)} ${FULL_READS}`;
    default:
      return family === 'core'
        ? `${gone}; ${named(binaries.core)} serves readonly, high and debug ${WRITE_AND_FULL}, the readonly tools, the runs and the debugger ${FULL_READS}`
        : `${gone}; ${named(binaries.compact)} serves all compact tools ${WRITE_AND_FULL}, those of the set ro ${FULL_READS}`;
  }
}

/**
 * `--exposition` and the YAML key `exposition` as a removed parameter of a
 * binary of `family` serving `transport`: any value, or none, stops the
 * start with {@link expositionGoneWords}.
 */
export function expositionRemoved(
  family: BinaryFamily,
  transport: ServedTransport,
): RemovedParameter {
  return {
    cli: ['--exposition'],
    yaml: ['exposition'],
    words: (form, value) => expositionGoneWords(family, transport, form, value),
  };
}
