/**
 * The prompt catalog, which the guides' provider renders beside lib's
 * operation prompts (`ResourceProvider.prompts`):
 *
 * - **use cases** (`<profile>-<use case>`, every set): the goal, the values
 *   given and the profile whose tools reach it, in XML sections
 *   (lib's `promptText`). It asks for the switch with `UseProfile` where
 *   another profile is in use; a profile neither in use nor offered by the
 *   switch lists none of its prompts, and none of the scripts' of its group;
 *   a workaround is no profile's, so a server of a named profile lists it
 *   nowhere. Where a server names no profile, every tool is served and so is
 *   every prompt; under tiny the scripts' prompts all are. Those of the
 *   user's own work (`tiny-write-…`, `ownWork.ts`) are listed under every
 *   profile and ask for the switch only where it lacks a tool they call;
 * - **workarounds, with tools** (`workaround-<page>`, core and compact): the
 *   page's steps the model takes with the tools it calls itself — every tool
 *   link checked for the model alone, no library script and no script at all;
 * - **scripts** (`<group>-<page>-script`, core, compact and tiny): one run of
 *   a library script, launched as the user's MCP client runs a long call
 *   (`client`), what the run does, the row's follow-up after it and the read
 *   notes; on tiny, whose model calls no ABAP tool, also the workaround's
 *   steps that need a tool, worded as calls inside a script of the model's
 *   own; `support-script-generation-script`, whose scripts are the model's
 *   own, the steps to write one (owner, 2026-12-16); and the eight per-script
 *   prompts (`analysis-<script>`), one per analysis library script.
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
  profileReached,
  promptText,
  runCallOf,
  runToolOf,
  type ScriptHeader,
  statedProfile,
  uriRunnable,
} from '@mcp-abap-adt/lib/embeddable';
import { GUIDE_PIECES } from './guidePieces.js';
import { GUIDE_PREFIX } from './needs.js';
import { isOwnWork, ownWork } from './ownWork.js';
import type {
  ArgumentPiece,
  CallPiece,
  PagePiece,
  PromptPiece,
  ScriptPromptPiece,
  UseCasePiece,
} from './pieces.js';
import { USE_CASE_PROFILES } from './profileNames.js';
import { profileOfGroup } from './profiles.js';
import type { PromptGroup, PromptSet } from './promptRows.js';
import { descriptionOf, requiredOf } from './render.js';
import {
  allServed,
  type Links,
  pageServed,
  pageText,
  SCRIPT_CALL,
  stepLine,
  stepsTakeable,
  toolServed,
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
function headerArguments(header: ScriptHeader): ArgumentPiece[] | undefined {
  const required = header.input.required ?? [];
  const members: ArgumentPiece[] = [];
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
  taken: readonly ArgumentPiece[],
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
  taken: readonly ArgumentPiece[],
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
  // Compact's run takes the script as the one item of its list.
  const compact = view.setKind === 'compact';
  const set = compact ? ['action', 'runs'] : ['script_uri', 'args'];
  return {
    tool: run,
    lead: 'Script',
    arguments: compact
      ? [
          ['action', { from: 'user', value: 'run' }],
          ['runs', { from: 'user', value: [{ script_uri: uri, args }] }],
        ]
      : [
          ['script_uri', { from: 'user', value: uri }],
          ['args', { from: 'user', value: args }],
        ],
    stillToFill: requiredOf(schema)
      .filter((name) => !set.includes(name))
      .map((name) => ({ name, description: descriptionOf(schema, name) })),
  };
}

/** The tools prompt of `row`; `undefined` where it is not served. */
function toolsPrompt(
  offer: Offer,
  row: PromptPiece,
): ProvidedPrompt | undefined {
  const { kit, tools: own } = offer;
  const { page } = row;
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
  const taken = row.arguments;
  return {
    name,
    description: row.description,
    argsSchema: argsSchemaOf(kit, taken, undefined),
    instruction: (args) => ({
      headline: [
        `${row.lead}${kit.literal(givenValues(kit, name, taken, args))}.`,
        (pageText(own, steps) ?? '').trimEnd(),
      ].join('\n'),
      steps: [],
      notes: [kit.explainParagraph],
    }),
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
): ProvidedPrompt | undefined {
  if (row.ownScripts === true) return ownScriptsPrompt(offer, row);
  const { script: run } = offer;
  const { view } = run;
  const { script: uri, name, lead, description, page } = row;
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
): ProvidedPrompt | undefined {
  const { kit, model: own } = offer;
  const { page } = row;
  if (!allServed(own, row.requires) || !stepsTakeable(own, page)) {
    return undefined;
  }
  const { name } = row;
  const taken = row.arguments;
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

/**
 * Whether one of `calls` that reach a goal can be made with `profile` in
 * use: by the model, or by a script where the model has the script run. With
 * a profile in use, a step of another profile's work alone reaches no goal. Where another profile
 * is in use, the model's tools are those after the switch; a script's are the
 * launch's whatever the profile.
 */
function callReached(
  { view, profiles }: PromptKit,
  profile: string,
  calls: readonly CallPiece[],
): boolean {
  const { inUse, serves } = profiles;
  const byModel = (call: CallPiece): boolean =>
    inUse === undefined || inUse === profile
      ? toolServed(view, call, 'model')
      : serves(profile, call.tool, call.value);
  const scripts = byModel(runCallOf(view.setKind));
  return calls.some(
    (call) =>
      call.beside !== true &&
      (inUse === undefined || call.profile === undefined) &&
      ((call.inScript !== true && byModel(call)) ||
        (scripts && toolServed(view, call, 'script'))),
  );
}

/** The tools of `calls` in words, each once with what it is called for: `HandlerRead CLASS versions`. */
function callWords(calls: readonly CallPiece[]): string {
  return [
    ...new Set(
      calls.map(({ tool, value, part }) =>
        [tool, ...(value?.split('.') ?? []), part?.value]
          .filter((word) => word !== undefined)
          .join(' '),
      ),
    ),
  ].join(', ');
}

/**
 * The profiles beside its own that the steps of a use case reach into, each
 * with the tools it is switched to for; none where no profile is in use, and
 * none that no switch takes or that serves none of them.
 */
function otherProfiles(
  { profiles }: PromptKit,
  calls: readonly CallPiece[],
): readonly { readonly name: string; readonly tools: string }[] {
  const { inUse, switchable, serves } = profiles;
  if (inUse === undefined) return [];
  return USE_CASE_PROFILES.flatMap((name) => {
    const taken = calls.filter(
      (call) =>
        call.profile === name &&
        call.beside !== true &&
        serves(name, call.tool, call.value),
    );
    return taken.length === 0 || !switchable.includes(name)
      ? []
      : [{ name, tools: callWords(taken) }];
  });
}

/** The arguments that say, in the user's words, what is wanted: they stand with the goal. */
const WANTED: readonly string[] = ['purpose', 'request'];

/** What the prompt of `useCase` states on the server of `kit`: the goal, the profile to be in and its arguments. */
interface Stated {
  readonly title: string;
  readonly goal: string;
  readonly profile: string | undefined;
  /** The profiles its steps reach into beside that one. */
  readonly others: ReturnType<typeof otherProfiles>;
  readonly arguments: UseCasePiece['arguments'];
  readonly guides: readonly string[];
}

/** `undefined` where the goal of `useCase` is out of reach. */
function statedOf(
  kit: PromptKit,
  links: Links,
  useCase: UseCasePiece,
): Stated | undefined {
  const { profile, title, task, calls, onlyWith, unchanged, guides } = useCase;
  const { pages } = GUIDE_PIECES[kit.view.setKind];
  if (!isOwnWork(useCase)) {
    if (
      !profileReached(kit.profiles, profile) ||
      !callReached(kit, profile, onlyWith ?? calls)
    ) {
      return undefined;
    }
    // Where none of its changes can be made, the goal that is left.
    const said =
      unchanged === undefined || callReached(kit, profile, unchanged.without)
        ? { title, task, arguments: useCase.arguments }
        : unchanged;
    return {
      title: said.title,
      goal: said.task,
      profile,
      others: otherProfiles(kit, calls),
      arguments: said.arguments,
      // Which way fits: said in the guide, never in the goal.
      guides: pages.flatMap((page) =>
        guides?.includes(page.name) === true && pageServed(links, page)
          ? [`${GUIDE_PREFIX}${page.name}`]
          : [],
      ),
    };
  }
  const work = ownWork(kit, useCase);
  return work === undefined
    ? undefined
    : {
        title,
        goal: work.goal,
        profile: work.profile,
        others: [],
        arguments: work.changes
          ? useCase.arguments
          : useCase.arguments.filter(({ name }) => name !== 'uri'),
        guides:
          useCase.own.kind === 'script' && links.scriptsGuide()
            ? [`${GUIDE_PREFIX}scripts`]
            : [],
      };
}

/** The prompt of one use case; `undefined` where its goal is out of reach. */
function useCasePrompt(
  kit: PromptKit,
  links: Links,
  useCase: UseCasePiece,
): ProvidedPrompt | undefined {
  const stated = statedOf(kit, links, useCase);
  if (stated === undefined) return undefined;
  const { name, oneOf } = useCase;
  return {
    name,
    description: `${stated.title}.`,
    argsSchema: Object.fromEntries(
      stated.arguments.map((argument) => [
        argument.name,
        kit.argument(argument.description, argument.required),
      ]),
    ),
    instruction: (args) => {
      // Each value as the user gave it; a blank one is none.
      const given = stated.arguments.flatMap((argument) => {
        const value = args[argument.name];
        if (value !== undefined && value.trim() !== '') {
          return [{ name: argument.name, value }];
        }
        return argument.required
          ? kit.refuse(`${name}: ${argument.name} is required.`)
          : [];
      });
      if (
        oneOf !== undefined &&
        !given.some((each) => oneOf.includes(each.name))
      ) {
        kit.refuse(`${name}: give ${oneOf.join(' or ')}.`);
      }
      const wanted = given.filter((each) => WANTED.includes(each.name));
      return {
        headline: promptText({
          goal: stated.goal,
          purpose:
            wanted.length === 0
              ? undefined
              : wanted.map(({ value }) => value).join('\n\n'),
          arguments: given.filter((each) => !WANTED.includes(each.name)),
          profile:
            stated.profile === undefined
              ? undefined
              : statedProfile(kit.profiles, stated.profile),
          others: stated.others,
          guides: stated.guides,
          ...(kit.view.setKind === 'compact'
            ? { switcher: 'HandlerHelp use_profile' }
            : {}),
        }),
        steps: [],
        notes: [],
      };
    },
  };
}

/** The prompt of one analysis script; `undefined` where it is not served. */
function perScriptPrompt(
  offer: Offer,
  { name, lead, script: uri, requires }: ScriptPromptPiece,
): ProvidedPrompt | undefined {
  const { links } = offer;
  return uriRunnable(links.view, 'model') && allServed(links, requires)
    ? launchPrompt(
        offer,
        { name, lead, uri },
        () => `Run the analysis script ${uri}.`,
        () => [],
      )
    : undefined;
}

/**
 * The prompts the catalog offers in `kit.view`: the use cases', each row
 * on its sets where served, in the table's order, then the per-script
 * prompts.
 */
export function providedPrompts(
  links: Links,
  kit: PromptKit,
): readonly ProvidedPrompt[] {
  const set = setOf(kit.view);
  const { useCases, prompts, scriptPrompts } = GUIDE_PIECES[kit.view.setKind];
  const offer = offerOf(links, kit);
  // A prompt that belongs to a group of work is listed as that profile's use
  // cases are; a workaround is no profile's. Under tiny every script is the
  // model's way of working.
  const listed = ({ group }: { readonly group: PromptGroup }): boolean =>
    kit.view.ceiling || profileReached(kit.profiles, profileOfGroup(group));
  return [
    ...useCases.flatMap((each) => useCasePrompt(kit, links, each) ?? []),
    ...prompts.flatMap((row) => {
      if (!row.sets.includes(set) || !listed(row)) return [];
      return (
        (row.subgroup === 'tools'
          ? toolsPrompt(offer, row)
          : scriptsPrompt(offer, row)) ?? []
      );
    }),
    ...scriptPrompts
      .filter(listed)
      .flatMap((row) => perScriptPrompt(offer, row) ?? []),
  ];
}
