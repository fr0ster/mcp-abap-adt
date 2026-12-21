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
 * also what `FindScript` lists (`scriptInterfaces`).
 *
 * The words of the shipped scripts are finished data, generated at build
 * (`shippedPieces.ts`): the provider picks those of the visible scripts. A
 * host's own scripts get theirs from the same code at construction.
 */
import {
  type LibraryScriptInterface,
  type ProvidedResource,
  type ProviderEntry,
  type ProviderView,
  providedWhenRead,
  type ResourceProvider,
} from '@mcp-abap-adt/lib/embeddable';
import {
  catalogUri,
  LIBRARY_PREFIX,
  type LibraryScript,
  renderCatalog,
  runToolOf,
  scriptPieces,
  type UsePieces,
  type UseText,
  usePieces,
  visible,
  type WordedScript,
} from './catalog.js';
import { SHIPPED_SCRIPTS } from './shipped.js';
import { shippedLibrary } from './shippedLibrary.js';
import { SHIPPED_PIECES, SHIPPED_USE_PIECES } from './shippedPieces.js';
import { togetherText } from './together.js';

/** What `scriptLibraryProvider` serves: its scripts and each group's use text. */
export interface LibraryOptions {
  readonly scripts?: readonly LibraryScript[];
  readonly useTexts?: Readonly<Record<string, UseText>>;
}

const CATALOG_MIME = 'text/markdown';
const SCRIPT_MIME = 'text/javascript';

/** The library a provider serves: its scripts with their words, and each group's. */
interface WordedLibrary {
  readonly scripts: readonly WordedScript[];
  readonly uses: Readonly<Record<string, UsePieces>>;
}

/** The shipped library with its generated words: no header is read. */
function shippedWorded(): WordedLibrary {
  const codes = new Map(
    SHIPPED_SCRIPTS.map(({ group, set, name, code }) => [
      `${group}/${set}/${name}`,
      code,
    ]),
  );
  return {
    scripts: SHIPPED_PIECES.map((each): WordedScript => {
      const path = `${each.group}/${each.set}/${each.name}`;
      const code = codes.get(path);
      if (code === undefined) {
        throw new Error(
          `The shipped script ${path} has words and no code: run npm run pieces:generate`,
        );
      }
      return { ...each, code };
    }),
    uses: SHIPPED_USE_PIECES,
  };
}

/** A library given by the host, in whole or in part: its words are written here, once. */
function ownWorded(options: LibraryOptions): WordedLibrary {
  const shipped =
    options.scripts === undefined || options.useTexts === undefined
      ? shippedLibrary()
      : undefined;
  const scripts = options.scripts ?? shipped?.scripts ?? [];
  const useTexts = options.useTexts ?? shipped?.useTexts ?? {};
  return {
    scripts: scripts.map((script) => ({
      ...script,
      pieces: scriptPieces(script, useTexts[script.group]),
    })),
    uses: Object.fromEntries(
      Object.entries(useTexts).map(([group, use]) => [group, usePieces(use)]),
    ),
  };
}

/** The analysis scripts an analysis chains, in order: the instruction line names them where the library holds all. */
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
  const { scripts, uses } =
    options.scripts === undefined && options.useTexts === undefined
      ? shippedWorded()
      : ownWorded(options);
  const groups = [...new Set(scripts.map((script) => script.group))];

  /** The scripts of `group` that `view` may see, in order. */
  const visibleIn = (group: string, view: ProviderView): WordedScript[] =>
    scripts.filter(
      (script) => script.group === group && visible(script, view, scripts),
    );

  /** The scripts `view` may see, each with its group and header, in order. */
  const interfacesIn = (view: ProviderView): LibraryScriptInterface[] =>
    groups.flatMap((group) =>
      visibleIn(group, view).map((script) => ({
        group,
        uri: script.pieces.uri,
        header: script.header.script,
      })),
    );

  /** The catalog of `group`, `shown` its visible scripts under `view`, headed by what the library says of running them together: put together when read. */
  const catalog = (
    group: string,
    shown: readonly WordedScript[],
    view: ProviderView,
  ): ProvidedResource =>
    providedWhenRead(
      {
        uri: catalogUri(group),
        kind: 'catalog',
        description: `Script library ${group}: ${shown.map((script) => script.name).join(', ')} — what each answers, its args and how to run it.`,
        mime_type: CATALOG_MIME,
      },
      () =>
        renderCatalog(
          group,
          shown,
          uses[group],
          view,
          togetherText(
            view,
            interfacesIn(view),
            shown.map((script) => script.pieces.uri),
          ),
        ),
    );

  /** A script as it is listed: its interface on one line as its description. */
  const scriptEntry = ({ pieces }: WordedScript): ProviderEntry => ({
    uri: pieces.uri,
    kind: 'script',
    description: pieces.signature,
    bytes: pieces.bytes,
    mime_type: SCRIPT_MIME,
  });

  return {
    prefix: LIBRARY_PREFIX,
    list: (view) =>
      groups.flatMap((group) => {
        const shown = visibleIn(group, view);
        // With no visible script the group has no catalog.
        return shown.length === 0
          ? []
          : [catalog(group, shown, view).entry, ...shown.map(scriptEntry)];
      }),
    read: (uri, view) => {
      if (!uri.startsWith(LIBRARY_PREFIX)) return undefined;
      const group = groups.find((each) => uri === catalogUri(each));
      if (group !== undefined) {
        const shown = visibleIn(group, view);
        return shown.length === 0 ? undefined : catalog(group, shown, view);
      }
      const script = scripts.find(
        (each) => each.pieces.uri === uri && visible(each, view, scripts),
      );
      return script === undefined
        ? undefined
        : { entry: scriptEntry(script), text: script.code };
    },
    scriptInterfaces: interfacesIn,
    togetherText: (view, scope) =>
      togetherText(view, interfacesIn(view), scope),
    // No run tool served: nothing of the library to name (owner, 2026-12-16).
    instructionLines: (setKind, scope) =>
      !scope.scriptRuns
        ? []
        : [
            `FindScript, where served, lists every ready script of the library whole — what each does and returns, its args with their types and modes —, else \`ListResources\` with query \`library\`: run one with ${runToolOf(setKind)} by its script_uri with those args.`,
            // The analysis chain, where the library holds its scripts for the set.
            ...(ANALYSIS_CHAIN.every((name) =>
              scripts.some(
                (script) =>
                  script.group === 'analysis' &&
                  script.name === name &&
                  script.set === setKind,
              ),
            )
              ? [
                  `An analysis starts with the analysis scripts, which read the code once into resources: ${LIBRARY_PREFIX}analysis/corpus.js from the object as its \`root\`, then call-graph.js and dependency-graph.js on the corpus index, then excerpt.js for the lines that prove each claim; FindScript gives their arguments. Read what their answers name instead of reading the same code again.`,
                ]
              : []),
          ],
  };
}
