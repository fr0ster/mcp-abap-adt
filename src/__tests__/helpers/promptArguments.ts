/**
 * The arguments a test hands a prompt to have its text: the closed argument
 * (`object_type`, or `transport`'s `action`) set to one value it completes,
 * every argument the prompt lists as required filled with a stand-in, the
 * arguments a transport action takes, and the one argument a type needs
 * beside them (`where_used`'s `container` for `text_elements`). An optional
 * argument stays absent, so a text lists it still to fill where it does.
 *
 * Beside them: the tools a text or a description names, read as words.
 */

import { ANALYTICS_CLIENTS } from '../../lib/prompts/analytics';
import { TRANSPORT_ACTIONS } from '../../lib/prompts/transportPrompt';

/** The operation prompts lib lists; any other is a provider's (the guides' catalog). */
const OPERATIONS: readonly string[] = [
  'create',
  'get',
  'update',
  'delete',
  'activate',
  'check',
  'unit_test',
  'where_used',
  'transport',
];

/**
 * The argument whose values a prompt is asked for, one text each: an
 * operation's closed argument, a catalog prompt's `client` (a tools prompt
 * without one — all but the four analytics ones — is asked for nothing).
 */
export function closedArgumentOf(
  prompt: string,
): 'action' | 'object_type' | 'client' {
  if (!OPERATIONS.includes(prompt)) return 'client';
  return prompt === 'transport' ? 'action' : 'object_type';
}

/** The stand-ins of the analytics scripts' required arguments written as JSON. */
const JSON_STAND_INS: Readonly<Record<string, string>> = {
  take: '[{"pattern":"SELECT"}]',
  classes: '["SOME_CLASS"]',
  root: '{"type":"PROG","name":"SOME_PROGRAM"}',
  targets: '[{"type":"CLAS","name":"SOME_CLASS"}]',
  packages: '["SOME_PACKAGE"]',
  objects: '["SOME_TABLE"]',
  requests: '["SOME_REQUEST"]',
};

/** The stand-in value of an argument the user writes. */
export const standIn = (argument: string): string =>
  argument === 'object_type'
    ? 'class'
    : (JSON_STAND_INS[argument] ?? `SOME_${argument.toUpperCase()}`);

/** What a type needs beside its required arguments, per prompt and value. */
const BESIDE: Readonly<
  Record<string, Readonly<Record<string, Record<string, string>>>>
> = {
  where_used: { text_elements: { container: 'program' } },
  // Package or transport, one of them given: the package, for every client.
  'analytics-document-development': Object.fromEntries(
    ANALYTICS_CLIENTS.map((client) => [client, { package: 'SOME_PACKAGE' }]),
  ),
};

/** The arguments a transport action takes, `[]` for any other value. */
function actionTakes(action: string): readonly string[] {
  return (
    Object.entries(TRANSPORT_ACTIONS).find(([name]) => name === action)?.[1]
      .takes ?? []
  );
}

/**
 * The arguments of `prompt` for `value` of its closed argument: `required`
 * names the arguments the prompt lists as required.
 */
export function promptArguments(
  prompt: string,
  value: string,
  required: readonly string[],
): Record<string, string> {
  const closed = closedArgumentOf(prompt);
  const args: Record<string, string> = {};
  const filled = [
    ...required,
    ...(prompt === 'transport' ? actionTakes(value) : []),
  ];
  for (const name of filled) {
    if (name !== closed) args[name] = standIn(name);
  }
  args[closed] = value;
  return { ...args, ...BESIDE[prompt]?.[value] };
}

/** The words of `text`: its runs of letters, digits and underscores. */
function wordsOf(text: string): Set<string> {
  const words = new Set<string>();
  let word = '';
  for (const character of `${text} `) {
    const code = character.charCodeAt(0);
    const inWord =
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      character === '_';
    if (inWord) {
      word += character;
    } else if (word !== '') {
      words.add(word);
      word = '';
    }
  }
  return words;
}

/** The names of `known` that `text` names as words, sorted. */
export function toolsNamed(text: string, known: ReadonlySet<string>): string[] {
  return [...wordsOf(text)].filter((word) => known.has(word)).sort();
}
