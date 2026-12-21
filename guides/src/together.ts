/**
 * Which library scripts run together (owner, 2026-12-21): scripts that can
 * run side by side go in one call of the run tool for several scripts, as
 * many at once as its description states; one whose args take another's
 * result waits for it. The waits come from the scripts' `@after` tags, as
 * the library serves their headers in this view (`scriptInterfaces`); the
 * same words on both sets, the tool named by the set. Plain code, no
 * pattern.
 */
import {
  type ProviderView,
  type ResourceProvider,
  uriRunnable,
} from '@mcp-abap-adt/lib/embeddable';

/** The library's URI prefix, as a script's `@after <group>/<name>` becomes its URI. */
const LIBRARY = 'mcp-abap://library/';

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

/** One served script: its URI, its name and the URIs of the scripts it waits for. */
interface Waiting {
  readonly uri: string;
  readonly name: string;
  readonly after: readonly string[];
}

/** The scripts `library` serves the model in `view` to run by URI, each with its `@after`. */
function servedScripts(
  view: ProviderView,
  library: ResourceProvider | undefined,
): Waiting[] {
  if (!uriRunnable(view, 'model')) return [];
  return (library?.scriptInterfaces?.(view) ?? []).map((each) => ({
    uri: each.uri,
    name: each.header.name,
    after: each.header.tags
      .filter((tag) => tag.name === 'after' && tag.text !== '')
      .map((tag) => `${LIBRARY}${tag.text}.js`),
  }));
}

/**
 * What a guide says of running library scripts together, for the scripts
 * of `scope` (their URIs; absent, every one served): the call that runs
 * them side by side and, of those in scope, which waits for which.
 * `undefined` where the model lacks that call or no script of `scope` is
 * served to it.
 */
export function togetherText(
  view: ProviderView,
  library: ResourceProvider | undefined,
  scope?: readonly string[],
): string | undefined {
  const several = runToolsOf(view).several;
  if (!view.modelTools.has(several)) return undefined;
  const served = servedScripts(view, library);
  const inScope = served.filter(
    (each) => scope === undefined || scope.includes(each.uri),
  );
  if (inScope.length === 0) return undefined;
  const nameOf = (uri: string) => served.find((each) => each.uri === uri)?.name;
  const waits = inScope.flatMap((each) => {
    const names = each.after.flatMap((uri) => {
      const name = nameOf(uri);
      return name === undefined ? [] : [`\`${name}\``];
    });
    return names.length === 0
      ? []
      : [`\`${each.name}\` waits for ${joined(names)}`];
  });
  const lead = `**Run independent scripts together.** Library scripts independent of each other — several scripts, or one script on several inputs — go in one \`${several}\` call, as many at once as its description states: one turn for all of them.`;
  return waits.length === 0
    ? `${lead} The library scripts here are independent of each other.`
    : `${lead} A script whose args take the result of another waits for it and goes in a later call: ${waits.join('; ')}.`;
}
