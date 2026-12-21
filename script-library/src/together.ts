/**
 * Which library scripts run together (owner, 2026-12-21): scripts that can
 * run side by side go in one call of the run tool for several scripts, as
 * many at once as its description states; one whose args take another's
 * result needs that data at hand. A script declares the kind of data an
 * arg takes (`dataKind` in `@input`) and the kinds it stores (`@stores`),
 * as the library serves their headers in a view (`scriptInterfaces`); the same
 * words on both sets, the tool named by the set. The library owns these
 * words: its catalogs head with them, and the guides ask the provider for
 * them (`ResourceProvider.togetherText`), so both show the same string.
 * Plain code, no pattern.
 */
import {
  type LibraryScriptInterface,
  type ProviderView,
  type ScriptSchema,
  uriRunnable,
} from '@mcp-abap-adt/lib/embeddable';

/** The run tool for several scripts at once on the set of `view`. */
function severalRunTool(view: ProviderView): string {
  return view.setKind === 'compact' ? 'HandlerScriptRuns' : 'RunScripts';
}

/** `a`, `a and b`, `a, b and c`. */
function joined(words: readonly string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
}

/** The args of `schema` that take a kind of data, nested ones too: each its name and kind. */
function kindArgs(
  schema: ScriptSchema,
): { readonly arg: string; readonly kind: string }[] {
  return [
    ...(schema.properties ?? []).flatMap((property) => [
      ...(property.schema.dataKind === undefined
        ? []
        : [{ arg: property.name, kind: property.schema.dataKind }]),
      ...kindArgs(property.schema),
    ]),
    ...(schema.items === undefined ? [] : kindArgs(schema.items)),
    ...(schema.anyOf ?? []).flatMap(kindArgs),
  ];
}

/** Whether data stored as `stored` is of `kind`: the same kind, or the whole of which `kind` is a part. */
function holds(stored: string, kind: string): boolean {
  return stored === kind || kind.startsWith(`${stored}.`);
}

/**
 * What the library says of running its scripts together in `view`:
 * `served`, the scripts it serves there (`scriptInterfaces`); `scope`, the
 * URIs of those the text is about (absent, every one served). The call
 * that runs them side by side and, for each kind of data an arg of those
 * in scope takes (`dataKind` in `@input`), the scripts that store it
 * (`@stores`) and those that take it. `undefined` where the model lacks
 * that call, may not run a script by its URI, or no script of `scope` is
 * served to it.
 */
export function togetherText(
  view: ProviderView,
  served: readonly LibraryScriptInterface[],
  scope?: readonly string[],
): string | undefined {
  const several = severalRunTool(view);
  if (!view.modelTools.has(several) || !uriRunnable(view, 'model')) {
    return undefined;
  }
  const inScope = served.filter(
    (each) => scope === undefined || scope.includes(each.uri),
  );
  if (inScope.length === 0) return undefined;
  const kinds = [
    ...new Set(
      inScope.flatMap((each) =>
        kindArgs(each.header.input).map((taken) => taken.kind),
      ),
    ),
  ];
  const lines = kinds.map((kind) => {
    const storing = served
      .filter((each) =>
        each.header.tags.some(
          (tag) => tag.name === 'stores' && holds(tag.text, kind),
        ),
      )
      .map((each) => `\`${each.header.name}\``);
    const taking = inScope.flatMap((each) => {
      const args = kindArgs(each.header.input)
        .filter((taken) => taken.kind === kind)
        .map((taken) => `\`${taken.arg}\``);
      return args.length === 0
        ? []
        : [`\`${each.header.name}\` (${joined(args)})`];
    });
    return `\`${kind}\`: ${storing.length === 0 ? '' : `stored by ${joined(storing)}; `}taken by ${joined(taking)}.`;
  });
  const lead = `**Run independent scripts together.** Library scripts whose input data is at hand — several scripts, or one script on several inputs — go in one \`${several}\` call, as many at once as its description states: one turn for all of them.`;
  return lines.length === 0
    ? `${lead} The library scripts here take names and values only, so they go together.`
    : `${lead} An arg of a kind takes the URI of data of that kind: from a run of this session, a resource of an earlier run or the user. Data of a kind the session lacks comes from a script that stores it, in an earlier call. ${lines.join(' ')}`;
}
