/**
 * Which library scripts run together (owner, 2026-12-21): the words are the
 * library's (`ResourceProvider.togetherText`), so a guide and the library's
 * catalog show the same string; a guide asks for them about the scripts it
 * names. The run tools of a set and the word list stay here for the
 * scripts guide.
 */
import type {
  ProviderView,
  ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';

/** The run tools of a set: one script, several at once. */
export function runToolsOf(view: ProviderView): {
  readonly one: string;
  readonly several: string;
} {
  return view.setKind === 'compact'
    ? { one: 'HandlerScriptRun', several: 'HandlerScriptRuns' }
    : { one: 'RunScript', several: 'RunScripts' };
}

/** `a`, `a and b`, `a, b and c`. */
export function joined(words: readonly string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
}

/**
 * What `library` says of running its scripts of `scope` (their URIs;
 * absent, every one served) together in `view`; `undefined` where it says
 * nothing or there is no library.
 */
export function togetherText(
  view: ProviderView,
  library: ResourceProvider | undefined,
  scope?: readonly string[],
): string | undefined {
  return library?.togetherText?.(view, scope);
}
