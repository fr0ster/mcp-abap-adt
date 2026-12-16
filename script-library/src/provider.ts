/**
 * The script library's provider (spec §4): `mcp-abap://library/<group>`,
 * a group's catalog (kind `catalog`), and `mcp-abap://library/<group>/<name>.js`,
 * a script of the server's set (kind `script`), which the model runs by its
 * URI. Each catalog is listed, then each visible script of its group, the
 * script's description its interface on one line (`scriptSignature`, from
 * its typed header). Everything is decided from the view when
 * it is asked: a script is visible where every tool it calls is a
 * script's (with the value it sends), its system kind is the server's,
 * every script it runs is visible, and where it can be run by its URI; a
 * hidden script is neither
 * read nor named in its catalog, and a catalog with no visible script is
 * neither listed nor read. The visible scripts, with their headers, are
 * also what the run tools' descriptions list (`scriptInterfaces`).
 */
import {
  type ProviderEntry,
  type ProviderView,
  type ResourceProvider,
  scriptSignature,
} from '@mcp-abap-adt/lib/embeddable';
import {
  catalogUri,
  LIBRARY_PREFIX,
  type LibraryScript,
  parseUse,
  renderCatalog,
  runToolOf,
  scriptUri,
  type UseText,
  visible,
} from './catalog.js';
import { parseHeader } from './header.js';
import { SHIPPED_SCRIPTS, SHIPPED_USE_TEXTS } from './shipped.js';

/** What `scriptLibraryProvider` serves: its scripts and each group's use text. */
export interface LibraryOptions {
  readonly scripts?: readonly LibraryScript[];
  readonly useTexts?: Readonly<Record<string, UseText>>;
}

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

const CATALOG_MIME = 'text/markdown';
const SCRIPT_MIME = 'text/javascript';

interface Served {
  readonly entry: ProviderEntry;
  readonly text: string;
}

function servedOf(
  uri: string,
  kind: ProviderEntry['kind'],
  description: string,
  text: string,
  mime_type: string,
): Served {
  return {
    entry: {
      uri,
      kind,
      description,
      bytes: Buffer.byteLength(text, 'utf8'),
      mime_type,
    },
    text,
  };
}

/** The analytics scripts an analysis chains, in order: the instruction line names them where the library holds all. */
const ANALYSIS_CHAIN = [
  'corpus',
  'call-graph',
  'dependency-graph',
  'excerpt',
] as const;

/** The script library: a `ResourceProvider` of `@mcp-abap-adt/lib`. Its defaults are the shipped scripts and use texts. */
export function scriptLibraryProvider(
  options: LibraryOptions = {},
): ResourceProvider {
  const shipped =
    options.scripts === undefined || options.useTexts === undefined
      ? shippedLibrary()
      : undefined;
  const scripts = options.scripts ?? shipped?.scripts ?? [];
  const useTexts = options.useTexts ?? shipped?.useTexts ?? {};
  const groups = [...new Set(scripts.map((script) => script.group))];

  /** The scripts of `group` that `view` may see, in order. */
  const visibleIn = (group: string, view: ProviderView): LibraryScript[] =>
    scripts.filter(
      (script) => script.group === group && visible(script, view, scripts),
    );

  /** The catalog of `group` under `view`; `undefined` with no visible script. */
  const catalog = (group: string, view: ProviderView): Served | undefined => {
    const shown = visibleIn(group, view);
    if (shown.length === 0) return undefined;
    return servedOf(
      catalogUri(group),
      'catalog',
      `Script library ${group}: ${shown.map((script) => script.name).join(', ')} — what each answers, its args and how to run it.`,
      renderCatalog(group, shown, useTexts[group], view),
      CATALOG_MIME,
    );
  };

  /** A script as it is listed and read: its interface on one line as its description. */
  const scriptServed = (script: LibraryScript): Served =>
    servedOf(
      scriptUri(script),
      'script',
      scriptSignature(script.header.script),
      script.code,
      SCRIPT_MIME,
    );
  const scriptEntry = (script: LibraryScript): ProviderEntry =>
    scriptServed(script).entry;

  return {
    prefix: LIBRARY_PREFIX,
    list: (view) =>
      groups.flatMap((group) => {
        const listed = catalog(group, view);
        if (listed === undefined) return [];
        return [
          listed.entry,
          ...visibleIn(group, view).map((script) => scriptEntry(script)),
        ];
      }),
    read: (uri, view) => {
      if (!uri.startsWith(LIBRARY_PREFIX)) return undefined;
      const group = groups.find((each) => uri === catalogUri(each));
      if (group !== undefined) return catalog(group, view);
      const script = scripts.find(
        (each) => scriptUri(each) === uri && visible(each, view, scripts),
      );
      return script === undefined ? undefined : scriptServed(script);
    },
    scriptInterfaces: (view) =>
      groups.flatMap((group) =>
        visibleIn(group, view).map((script) => ({
          group,
          uri: scriptUri(script),
          header: script.header.script,
        })),
      ),
    // No run tool served: nothing of the library to name (owner, 2026-12-16).
    instructionLines: (setKind, scope) =>
      !scope.scriptRuns
        ? []
        : [
            `The ready scripts of the library and their interfaces — what each does and returns, its args with their types and modes — are listed in ${runToolOf(setKind)}'s description: run one by its script_uri with those args. \`ListResources\` with query \`library\` lists them too, with each group's catalog.`,
            // The analysis chain, where the library holds its scripts for the set.
            ...(ANALYSIS_CHAIN.every((name) =>
              scripts.some(
                (script) =>
                  script.group === 'analytics' &&
                  script.name === name &&
                  script.set === setKind,
              ),
            )
              ? [
                  `An analysis starts with the analytics scripts, which read the code once into resources: ${LIBRARY_PREFIX}analytics/corpus.js from the object as its \`root\`, then call-graph.js and dependency-graph.js on the corpus index, then excerpt.js for the lines that prove each claim; their arguments are in ${runToolOf(setKind)}'s description. Read what their answers name instead of reading the same code again.`,
                ]
              : []),
          ],
  };
}
