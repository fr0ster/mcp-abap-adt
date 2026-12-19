/**
 * The prompt catalog (prompt catalog spec §3, §6): one table of rows
 * (`promptRows.ts`, their words finished at build), each
 * pointing at a guide page — a use case or a workaround —, from which the
 * guides' provider renders the MCP prompts a server lists beside lib's
 * operation prompts (`ResourceProvider.prompts`). A prompt is a simple
 * start of the page's process in one subgroup:
 *
 * - **tools** (`<group>-<page>`, core and compact): the page's steps the
 *   model takes with the tools it calls itself — the page rendered with
 *   every tool link checked for the model alone, no library script and no
 *   script at all (a step worded as a script of its own is left out); the
 *   analytics use cases' take `client`, and for codex and antigravity add
 *   lib's subagent route (the corpus determined, its reading handed to
 *   subagents in the same session, the report composed from their
 *   evidence lines — owner, 2026-12-16), for claude and other nothing;
 * - **scripts** (`<group>-<page>-script`, core, compact and tiny): the
 *   script route alone — one run of the page's library script, launched as
 *   the user's MCP client runs a long call (`client`), what the run does
 *   (its header's description), the row's follow-up after it (the analytics
 *   excerpt, decision 7) and the read notes; never the page's own steps,
 *   which the script takes — but on tiny, whose model calls no ABAP tool,
 *   the page's steps that need a tool, worded as calls inside a script of
 *   the model's own where a script may call that tool; support's
 *   script-generation, whose scripts are the model's own, its page's steps
 *   with lib's script-run paragraph for the client (owner, 2026-12-16);
 *   and the seven
 *   per-script prompts
 *   (`analytics-<script>`), one per analytics library script.
 *
 * Nothing switched off is shown: a row is listed only on its sets, where
 * the page, the row's requirements and (scripts) its script, a run by URI
 * and a system code runs on (`{ codeRuns }`, not legacy) are served; a
 * tools prompt only where one of its steps names a tool the model calls,
 * and naming only the model's tools. Words a client is named in are lib's
 * launch paragraphs, reached through the kit.
 */
import {
  type PromptKit,
  type PromptStep,
  type ProvidedPrompt,
  type ProviderView,
  runToolOf,
  type ScriptHeader,
  uriRunnable,
} from '@mcp-abap-adt/lib/embeddable';
import { GUIDE_PIECES } from './guidePieces.js';
import type {
  ArgumentPiece,
  ListedPage,
  PagePiece,
  PromptPiece,
  ScriptPromptPiece,
} from './pieces.js';
import type { PromptSet } from './promptRows.js';
import { descriptionOf, requiredOf } from './render.js';
import {
  allServed,
  type Links,
  pageServed,
  pageText,
  SCRIPT_CALL,
  stepLine,
  stepsTakeable,
} from './select.js';

/** A JSON value as a step writes it: the type lib's kit reads and writes. */
type JsonValue = Exclude<ReturnType<PromptKit['parseJson']>, undefined>;

/** The set `view` serves: tiny is the core family under a model ceiling. */
function setOf(view: ProviderView): PromptSet {
  if (view.setKind === 'compact') return 'compact';
  return view.ceiling ? 'tiny' : 'core';
}

/**
 * `links` with every tool looked up for `caller` alone, and the library
 * `library`: a workaround a page links to is decided under the same links.
 */
function linksFor(
  links: Links,
  caller: 'model' | 'script',
  library: Links['library'],
): Links {
  const workarounds = new Map<string, boolean>();
  const derived: Links = {
    ...links,
    caller,
    library,
    workaround: (name) => {
      const known = workarounds.get(name);
      if (known !== undefined) return known;
      // Not served while it is being decided, as the guides decide it.
      workarounds.set(name, false);
      const page = GUIDE_PIECES[links.view.setKind].pages.find(
        (each) => each.name === `workaround/${name}`,
      );
      const decided = page !== undefined && pageServed(derived, page);
      workarounds.set(name, decided);
      return decided;
    },
  };
  return derived;
}

/** One argument of a prompt as it is read. */
type TakenArgument = Omit<ArgumentPiece, 'needs'>;

/**
 * What the prompts of one listing share: the links each subgroup looks its
 * pieces up with, and the headers of the library's scripts, read once.
 */
interface Offer {
  readonly kit: PromptKit;
  /** A guide page's: a tool for either caller. */
  readonly links: Links;
  /**
   * A tools prompt's: the model's tools alone, and no library script: the
   * model takes each step with the tools it calls itself — and no script
   * either (owner, 2026-12-15): no pointer to the scripts guide.
   */
  readonly tools: Links;
  /** The model's, the library beside it. */
  readonly model: Links;
  /** A script's: the run calls its tools, not the model. */
  readonly script: Links;
  /** The header of the library script at `uri`, where the library serves it. */
  readonly headerOf: (uri: string) => ScriptHeader | undefined;
}

function offerOf(links: Links, kit: PromptKit): Offer {
  const { library } = links;
  let headers: ReadonlyMap<string, ScriptHeader> | undefined;
  return {
    kit,
    links,
    tools: {
      ...linksFor(links, 'model', undefined),
      scriptsGuide: () => false,
    },
    model: linksFor(links, 'model', library),
    script: linksFor(links, 'script', library),
    headerOf: (uri) => {
      if (library?.read(uri, kit.view) === undefined) return undefined;
      headers ??= new Map(
        (library.scriptInterfaces?.(kit.view) ?? []).map((each) => [
          each.uri,
          each.header,
        ]),
      );
      return headers.get(uri);
    },
  };
}

/**
 * The `@input` members of `header`, required before optional, each as a
 * prompt takes it; `undefined` where a member has no description — no
 * prompt is generated with an argument it cannot describe.
 */
function headerArguments(header: ScriptHeader): TakenArgument[] | undefined {
  const required = header.input.required ?? [];
  const members: TakenArgument[] = [];
  for (const { name, schema } of header.input.properties ?? []) {
    if (schema.description === undefined || schema.description === '') {
      return undefined;
    }
    members.push({
      name,
      description: schema.description,
      required: required.includes(name),
      // A string is taken as given; any other type is written as JSON.
      json: !(schema.types?.length === 1 && schema.types[0] === 'string'),
    });
  }
  return [
    ...members.filter((member) => member.required),
    ...members.filter((member) => !member.required),
  ];
}

/** The arguments `taken` as a prompt lists them, `client` first where the prompt takes one. */
function argsSchemaOf(
  kit: PromptKit,
  taken: readonly TakenArgument[],
  client: ProvidedPrompt['argsSchema'][string] | undefined,
): ProvidedPrompt['argsSchema'] {
  const schema: Record<string, ProvidedPrompt['argsSchema'][string]> =
    client === undefined ? {} : { client };
  for (const argument of taken) {
    schema[argument.name] = kit.argument(
      argument.description,
      argument.required,
    );
  }
  return schema;
}

/** The arguments given, each as the prompt takes it; refused where required and absent or not JSON. */
function givenValues(
  kit: PromptKit,
  name: string,
  taken: readonly TakenArgument[],
  args: Readonly<Record<string, string | undefined>>,
): Record<string, JsonValue> {
  const values: Record<string, JsonValue> = {};
  for (const argument of taken) {
    const value = args[argument.name]?.trim();
    if (value === undefined || value === '') {
      if (argument.required)
        kit.refuse(`${name}: ${argument.name} is required.`);
      continue;
    }
    if (!argument.json) {
      values[argument.name] = value;
      continue;
    }
    const parsed = kit.parseJson(value);
    if (parsed === undefined) {
      kit.refuse(`${name}: ${argument.name} is written as JSON.`);
    } else {
      values[argument.name] = parsed;
    }
  }
  return values;
}

/** The step that runs the library script at `uri` with `args`: the run tool the model calls. */
function runStep(
  view: ProviderView,
  uri: string,
  args: Record<string, JsonValue>,
): PromptStep {
  const run = runToolOf(view.setKind);
  const schema = view.modelTools.get(run)?.inputSchema;
  const set = ['script_uri', 'args'];
  return {
    tool: run,
    lead: 'Script',
    arguments: [
      ['script_uri', { from: 'user', value: uri }],
      ['args', { from: 'user', value: args }],
    ],
    stillToFill: requiredOf(schema)
      .filter((name) => !set.includes(name))
      .map((name) => ({ name, description: descriptionOf(schema, name) })),
  };
}

/** The arguments of `row` whose needs are served. */
function takenOf(links: Links, row: PromptPiece): TakenArgument[] {
  return row.arguments.filter((argument) =>
    allServed(links, argument.needs ?? []),
  );
}

/** The tools prompt of `row`; `undefined` where it is not served. */
function toolsPrompt(
  offer: Offer,
  row: PromptPiece,
  page: ListedPage,
): ProvidedPrompt | undefined {
  const { kit, tools: own } = offer;
  // No step worded as a script of the model's own.
  const steps: PagePiece = {
    ...page,
    steps: page.steps.filter((step) => step.inScript !== true),
  };
  // Listed only where one of its steps can be taken — a tool, a tool
  // hint or a workaround served for the model: words alone are no process.
  if (!allServed(own, row.requires) || !stepsTakeable(own, steps)) {
    return undefined;
  }
  const { name } = row;
  const taken = takenOf(own, row);
  // The analytics use cases read a corpus: for a client that hands work to
  // subagents, the reading goes to them (lib's subagent route).
  const reads = row.readingClient === true;
  return {
    name,
    description: row.description,
    argsSchema: argsSchemaOf(
      kit,
      taken,
      reads ? kit.readingClientArgument() : undefined,
    ),
    instruction: (args) => {
      const route = reads
        ? kit.subagentRoute(kit.client(name, args))
        : undefined;
      const values = givenValues(kit, name, taken, args);
      const oneOf = (row.oneOf ?? []).filter((each) =>
        taken.some((argument) => argument.name === each),
      );
      if (oneOf.length > 0 && !oneOf.some((each) => each in values)) {
        kit.refuse(`${name}: give ${oneOf.join(' or ')}.`);
      }
      return {
        headline: [
          `${row.lead}${kit.literal(values)}.`,
          (pageText(own, steps) ?? '').trimEnd(),
        ].join('\n'),
        steps: [],
        notes: [...(route === undefined ? [] : [route]), kit.explainParagraph],
      };
    },
  };
}

/**
 * On tiny, the page's steps that need a tool, worded as calls inside a
 * script of the model's own (owner, 2026-12-15): tiny's model calls no
 * ABAP tool, its scripts do. Each is shown where its tools are a script's
 * on this set (`run` checks them for a script), never a step the library
 * script takes (one needing a script or a script run) nor one worded as a
 * script of its own (`inScript`: a script inside a script).
 */
function scriptCallLines(run: Links, page: PagePiece): string[] {
  return page.steps.flatMap((step) => {
    const line = step.ownCall === true ? stepLine(run, step) : undefined;
    return line === undefined ? [] : [`${SCRIPT_CALL}${line}`];
  });
}

/**
 * The notes of a prompt that launches a run, for `client`: lib's launch
 * paragraph, what the model does after the run (`after`), then lib's read
 * and explain paragraphs.
 */
function runNotes(
  kit: PromptKit,
  client: ReturnType<PromptKit['client']>,
  after: readonly string[] = [],
): readonly string[] {
  return [
    kit.launchParagraph(client),
    ...after,
    kit.readParagraph,
    kit.explainParagraph,
  ];
}

/** A prompt that runs the library script at `uri`: its arguments and description the header's unless `description` is given. */
function launchPrompt(
  offer: Offer,
  about: {
    readonly name: string;
    readonly lead: string;
    readonly uri: string;
    readonly description?: string;
  },
  runLine: (header: ScriptHeader) => string,
  after: () => readonly string[],
): ProvidedPrompt | undefined {
  const { kit } = offer;
  const { name, lead, uri } = about;
  const header = offer.headerOf(uri);
  const taken = header === undefined ? undefined : headerArguments(header);
  if (header === undefined || taken === undefined) return undefined;
  return {
    name,
    description: about.description ?? header.description,
    argsSchema: argsSchemaOf(kit, taken, kit.clientArgument()),
    instruction: (args) => {
      const client = kit.client(name, args);
      const values = givenValues(kit, name, taken, args);
      return {
        headline: [`${lead}${kit.literal(values)}.`, runLine(header)].join(
          '\n',
        ),
        steps: [runStep(kit.view, uri, values)],
        notes: runNotes(kit, client, after()),
      };
    },
  };
}

/** The scripts prompt of `row`; `undefined` where it is not served. */
function scriptsPrompt(
  offer: Offer,
  row: PromptPiece,
  page: ListedPage,
): ProvidedPrompt | undefined {
  if (row.ownScripts === true) return ownScriptsPrompt(offer, row, page);
  const { script: run } = offer;
  const { view } = run;
  const { script: uri, name, lead, description } = row;
  if (
    uri === undefined ||
    !uriRunnable(view, 'model') ||
    !allServed(run, page.requires) ||
    !allServed(run, row.requires)
  ) {
    return undefined;
  }
  return launchPrompt(
    offer,
    { name, lead, uri, description },
    (header) => `One run of the library script ${uri}: ${header.description}`,
    // The script route alone: the run, what follows it; never the page's
    // own steps, which the script takes.
    () => [
      ...(row.after ?? []).flatMap((step) => stepLine(run, step) ?? []),
      ...(view.ceiling ? scriptCallLines(run, page) : []),
    ],
  );
}

/**
 * The scripts prompt of a row whose scripts are the model's own
 * (`ownScripts`): the page's steps as the model takes them — its run,
 * store and resource tools, the library catalogs and the scripts guide
 * the steps point to —, `client` first, and lib's script-run paragraph for
 * that client, then the read and explain paragraphs. `undefined` where the
 * page or the row is not served for the model.
 */
function ownScriptsPrompt(
  offer: Offer,
  row: PromptPiece,
  page: ListedPage,
): ProvidedPrompt | undefined {
  const { kit, model: own } = offer;
  if (!allServed(own, row.requires) || !stepsTakeable(own, page)) {
    return undefined;
  }
  const { name } = row;
  const taken = takenOf(own, row);
  return {
    name,
    description: row.description,
    argsSchema: argsSchemaOf(kit, taken, kit.clientArgument()),
    instruction: (args) => {
      const client = kit.client(name, args);
      const values = givenValues(kit, name, taken, args);
      return {
        headline: [
          `${row.lead}${kit.literal(values)}.`,
          (pageText(own, page) ?? '').trimEnd(),
        ].join('\n'),
        steps: [],
        notes: [kit.scriptRun(client), kit.readParagraph, kit.explainParagraph],
      };
    },
  };
}

/** The prompt of one analytics script; `undefined` where it is not served. */
function perScriptPrompt(
  offer: Offer,
  { name, lead, script: uri, requires }: ScriptPromptPiece,
): ProvidedPrompt | undefined {
  const { links } = offer;
  return uriRunnable(links.view, 'model') && allServed(links, requires)
    ? launchPrompt(
        offer,
        { name, lead, uri },
        () => `Run the analytics script ${uri}.`,
        () => [],
      )
    : undefined;
}

/**
 * The prompts the catalog offers in `kit.view`: each row listed on its
 * sets where served, in the table's order, then the per-script prompts.
 */
export function providedPrompts(
  links: Links,
  kit: PromptKit,
): readonly ProvidedPrompt[] {
  const set = setOf(kit.view);
  const { prompts, scriptPrompts, pages } = GUIDE_PIECES[kit.view.setKind];
  const offer = offerOf(links, kit);
  return [
    ...prompts.flatMap((row) => {
      if (!row.sets.includes(set)) return [];
      const page = pages.find((each) => each.name === row.page);
      if (page === undefined) return [];
      return (
        (row.subgroup === 'tools'
          ? toolsPrompt(offer, row, page)
          : scriptsPrompt(offer, row, page)) ?? []
      );
    }),
    ...scriptPrompts.flatMap((row) => perScriptPrompt(offer, row) ?? []),
  ];
}
