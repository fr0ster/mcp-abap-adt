/**
 * The prompt catalog (prompt catalog spec §3, §6): one table of rows, each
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
import {
  allServed,
  type Link,
  type Links,
  namesTool,
  type Page,
  renderPage,
  runsScript,
  SCRIPT_CALL,
  type Step,
  stepLine,
  stepsTakeable,
} from './pages.js';
import { PACKAGE_CONTENTS, TRANSPORT_OBJECTS } from './pageTools.js';
import { descriptionOf, requiredOf } from './render.js';
import { USE_CASES, type UseCaseGroup } from './useCases.js';
import { WORKAROUNDS } from './workarounds.js';

/** Whose tools a prompt's steps call: the model's own, or a library script's. */
export type PromptSubgroup = 'tools' | 'scripts';

/** The sets a row is listed on: tiny is core under a model ceiling. */
export type PromptSet = 'core' | 'compact' | 'tiny';

/** One argument of a tools prompt, in the row's own words. */
export interface PromptArgument {
  readonly name: string;
  /** The row's own words. */
  readonly description: string;
  readonly required: boolean;
  /** Written as JSON, else a string. */
  readonly json: boolean;
  /** Dropped where unserved. */
  readonly needs?: readonly Link[];
}

/** One row of the catalog: a guide page offered as a prompt of one subgroup. */
export interface PromptRow {
  /** A USE_CASES or WORKAROUNDS name. */
  readonly page: string;
  readonly group: UseCaseGroup | 'workaround';
  readonly subgroup: PromptSubgroup;
  readonly sets: readonly PromptSet[];
  /** Beyond the page's own requirements. */
  readonly requires?: readonly Link[];
  /** Scripts rows: the one library script the prompt launches (`<group>/<name>`). */
  readonly script?: string;
  /**
   * A tools row's arguments. A scripts row lists none here: its arguments
   * are its script's `@input` members, read from the header the library
   * serves (the header's words, never a copy).
   */
  readonly arguments: readonly PromptArgument[];
  /** Arguments of which at least one is given: none given is refused `<prompt>: give <a> or <b>.` */
  readonly oneOf?: readonly string[];
  /** This tools prompt distributes the reading of an object corpus. */
  readonly readingClient?: true;
  /**
   * A scripts row whose scripts are the model's own, no library script's
   * (support/script-generation, owner 2026-12-16): the prompt is the
   * page's steps, with the library catalogs and the scripts guide they
   * point to, `client` first, and lib's script-run paragraph for that
   * client in its notes.
   */
  readonly ownScripts?: true;
  /**
   * Scripts rows: what the model does after the run (the analytics
   * excerpt, decision 7), each shown where its links are served, with them
   * named; never a step the script takes.
   */
  readonly after?: readonly Step[];
}

const TOOLS_SETS: readonly PromptSet[] = ['core', 'compact'];
const SCRIPTS_SETS: readonly PromptSet[] = ['core', 'compact', 'tiny'];
/** The workarounds whose function modules are checked on premise only (spec §6, decision 4). */
const ON_PREMISE: Link = { kind: 'onprem' };
/** A script may run library scripts below itself: a composing script runs (decision 7). */
const NESTED: Link = { nestedRuns: true };
/** Code runs on the system: a script run is one; none runs on legacy (owner, 2026-12-15). */
const CODE_RUNS: Link = { codeRuns: true };
/**
 * The model reads what a run stored: lib's read paragraph, in every text
 * that launches a run, names `ListResources` and `ReadResource`; such a
 * prompt is offered only where the model calls both.
 */
const READS_STORED: readonly Link[] = [
  {
    caller: 'model',
    link: { tool: { core: 'ListResources', compact: 'ListResources' } },
  },
  {
    caller: 'model',
    link: { tool: { core: 'ReadResource', compact: 'ReadResource' } },
  },
];
/** The excerpt step a composing analytics script leaves to the model (decision 7). */
const EXCERPT_AFTER: Step = {
  text: 'When the run returns a corpus index, take the lines that prove each claim with the excerpt script. The result’s next steps supply the index.',
  needs: [{ script: 'analytics/excerpt' }],
};

/** A required string argument of a tools row. */
function says(name: string, description: string): PromptArgument {
  return { name, description, required: true, json: false };
}

/** An optional string argument of a tools row. */
function may(name: string, description: string): PromptArgument {
  return { name, description, required: false, json: false };
}

const OBJECT_TYPE = says(
  'object_type',
  'Its type: class, interface, program, function module, table, data element, CDS view, …',
);

/** A tools row of a use case, on core and compact. */
function toolsRow(
  group: UseCaseGroup | 'workaround',
  page: string,
  args: readonly PromptArgument[],
  more: Pick<PromptRow, 'requires' | 'oneOf' | 'readingClient'> = {},
): PromptRow {
  return {
    page,
    group,
    subgroup: 'tools',
    sets: TOOLS_SETS,
    arguments: args,
    ...more,
  };
}

/** A scripts row launching `script`, on core, compact and tiny. */
function scriptsRow(
  group: UseCaseGroup | 'workaround',
  page: string,
  script: string,
  requires: readonly Link[],
  after: readonly Step[] = [],
): PromptRow {
  return {
    page,
    group,
    subgroup: 'scripts',
    sets: SCRIPTS_SETS,
    requires: [CODE_RUNS, ...READS_STORED, ...requires],
    script,
    arguments: [],
    ...(after.length === 0 ? {} : { after }),
  };
}

/** The catalog: tools rows and scripts rows (including the model's own scripts). */
export const PROMPT_ROWS: readonly PromptRow[] = [
  toolsRow(
    'analytics',
    'understand-development',
    [
      may(
        'object',
        'One report, class, function module, CDS or RAP object to explain, by type and name.',
      ),
      {
        ...may('package', 'The package whose objects are documented.'),
        needs: [PACKAGE_CONTENTS],
      },
      {
        ...may(
          'transport',
          'The transport request whose objects are documented.',
        ),
        needs: [TRANSPORT_OBJECTS],
      },
    ],
    { oneOf: ['object', 'package', 'transport'], readingClient: true },
  ),
  toolsRow(
    'analytics',
    'change-impact',
    [
      says(
        'object',
        'The object whose usages or change impact to assess, by name.',
      ),
      OBJECT_TYPE,
      may(
        'mode',
        'List usages only, or assess the impact of a proposed change.',
      ),
      may(
        'part',
        'One method or routine, when only the units that call it are wanted.',
      ),
    ],
    { readingClient: true },
  ),
  toolsRow('analytics', 'data-and-customizing', [
    says(
      'subject',
      'The table, CDS entity, field or customizing setting to investigate, with the client and keys if known.',
    ),
  ]),
  toolsRow('analytics', 'authorization-analysis', [
    says(
      'scope',
      'The ABAP entry point, package, CDS entity or authorization object to investigate.',
    ),
    may(
      'operation',
      'The operation, user or business values for which access needs verification.',
    ),
  ]),
  toolsRow('analytics', 'quality-and-readiness', [
    says(
      'scope',
      'The objects or packages to assess, or the ATC worklist or display ID to review.',
    ),
    may(
      'target',
      'The target release or clean-core policy, and the check variant if known.',
    ),
  ]),
  toolsRow('development', 'change-activate', [
    says(
      'object',
      'The object to change, by its type and name, and the change to make.',
    ),
  ]),
  toolsRow('development', 'create-rap', [
    says(
      'business_object',
      'The business object to create: its name and the data it holds.',
    ),
  ]),
  toolsRow('development', 'run-code', [
    says(
      'object',
      'The class, report or function module to run, with its inputs, or the ordered sequence and its shared state.',
    ),
  ]),
  toolsRow('development', 'prepare-transport', [
    says(
      'scope',
      'The transport request or task to audit, or the change to assemble with its target and owner.',
    ),
  ]),
  toolsRow('support', 'debug', [
    says(
      'object',
      'The code to stop in and the behavior to inspect, or the failing unit and inputs from the dump to reproduce.',
    ),
  ]),
  toolsRow('support', 'diagnose-incident', [
    says(
      'incident',
      'The incident to diagnose: its time, user and failing operation, with any known dump IDs, application log or job identifiers, system messages or Gateway errors.',
    ),
  ]),
  toolsRow('support', 'trace-profile', [
    says('object', 'The class or report whose run is profiled, by its name.'),
  ]),
  toolsRow('workaround', 'helper-class', [
    says(
      'task',
      'What the helper class runs: the function module or report, with its inputs.',
    ),
  ]),
  toolsRow('workaround', 'run-sequence', [
    says(
      'steps',
      'The function modules, reports or classes to run, in order, and whether they share state.',
    ),
  ]),
  toolsRow(
    'workaround',
    'customizing',
    [
      says(
        'value',
        'The value to compute: the levels of a number range object, a factory calendar date, or an amount in another currency.',
      ),
    ],
    { requires: [ON_PREMISE] },
  ),
  toolsRow(
    'workaround',
    'logs',
    [
      says(
        'log',
        'The log to read: an application log (its object, subobject, external number, date or user, or its log numbers) or a background job (its name).',
      ),
    ],
    { requires: [ON_PREMISE] },
  ),
  toolsRow(
    'workaround',
    'texts',
    [
      says(
        'text',
        'The text to read: a document (its class and object), a message long text (its message class and number) or a SAPscript text (its object, name, ID and language).',
      ),
    ],
    { requires: [ON_PREMISE] },
  ),
  toolsRow(
    'workaround',
    'field-catalog',
    [
      says(
        'object',
        'The table, structure or database view whose field catalog is read.',
      ),
    ],
    { requires: [ON_PREMISE] },
  ),
  toolsRow(
    'workaround',
    'transport-keys',
    [
      says(
        'transport',
        'The transport request (or task) whose table keys are read.',
      ),
    ],
    { requires: [ON_PREMISE] },
  ),
  toolsRow(
    'workaround',
    'version-history',
    [
      says(
        'object',
        'The object whose version history is read: its name and its type.',
      ),
    ],
    { requires: [ON_PREMISE] },
  ),
  toolsRow(
    'workaround',
    'class-enhancement',
    [
      says(
        'object',
        'The class enhancement to read, by its name; or the class whose active class enhancements are read.',
      ),
    ],
    { requires: [ON_PREMISE] },
  ),
  scriptsRow(
    'analytics',
    'understand-development',
    'analytics/understand-development',
    [NESTED],
    [EXCERPT_AFTER],
  ),
  scriptsRow(
    'analytics',
    'change-impact',
    'analytics/change-impact',
    [NESTED],
    [EXCERPT_AFTER],
  ),
  {
    page: 'script-generation',
    group: 'support',
    subgroup: 'scripts',
    sets: SCRIPTS_SETS,
    requires: [CODE_RUNS, ...READS_STORED],
    arguments: [
      says(
        'task',
        'What the script is to do: the objects it reads, what it works out, what it returns.',
      ),
    ],
    ownScripts: true,
  },
  scriptsRow('workaround', 'logs', 'workaround/read-application-logs', [
    ON_PREMISE,
  ]),
  scriptsRow('workaround', 'texts', 'workaround/read-documentation', [
    ON_PREMISE,
  ]),
  scriptsRow('workaround', 'field-catalog', 'workaround/read-field-catalog', [
    ON_PREMISE,
  ]),
  scriptsRow('workaround', 'transport-keys', 'workaround/read-transport-keys', [
    ON_PREMISE,
  ]),
  scriptsRow(
    'workaround',
    'version-history',
    'workaround/read-version-history',
    [ON_PREMISE],
  ),
  scriptsRow(
    'workaround',
    'class-enhancement',
    'workaround/read-class-enhancement',
    [ON_PREMISE],
  ),
];

/** The per-script rows (decision 3): one per analytics library script, its arguments its header's `@input`. */
export const SCRIPT_PROMPTS: readonly string[] = [
  'corpus',
  'impact',
  'development',
  'call-graph',
  'dependency-graph',
  'excerpt',
  'classes',
];

const LIBRARY_PREFIX = 'mcp-abap://library/';

/** A JSON value as a step writes it: the type lib's kit reads and writes. */
type JsonValue = Exclude<ReturnType<PromptKit['parseJson']>, undefined>;

/** The name of `row`'s prompt. */
export function promptName(row: PromptRow): string {
  return row.subgroup === 'tools'
    ? `${row.group}-${row.page}`
    : `${row.group}-${row.page}-script`;
}

/** The set `view` serves: tiny is the core family under a model ceiling. */
function setOf(view: ProviderView): PromptSet {
  if (view.setKind === 'compact') return 'compact';
  return view.ceiling ? 'tiny' : 'core';
}

/** The page `row` points at. */
function pageOf(row: PromptRow): Page | undefined {
  return row.group === 'workaround'
    ? WORKAROUNDS.find((each) => each.name === row.page)
    : USE_CASES.find(
        (each) => each.group === row.group && each.name === row.page,
      );
}

/**
 * `links` with every tool link checked for `caller` alone, and the library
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
      const page = WORKAROUNDS.find((each) => each.name === name);
      const served =
        page !== undefined && renderPage(derived, page) !== undefined;
      workarounds.set(name, served);
      return served;
    },
  };
  return derived;
}

/** One argument of a prompt as it is read: its name, words, whether required and written as JSON. */
interface TakenArgument {
  readonly name: string;
  readonly description: string;
  readonly required: boolean;
  readonly json: boolean;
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

/** The header of the library script at `uri`, where the library serves it in `view`. */
function headerOf(
  library: Links['library'],
  view: ProviderView,
  uri: string,
): ScriptHeader | undefined {
  if (library?.read(uri, view) === undefined) return undefined;
  return library.scriptInterfaces?.(view).find((each) => each.uri === uri)
    ?.header;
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

/** The tools prompt of `row`; `undefined` where it is not served. */
function toolsPrompt(
  links: Links,
  kit: PromptKit,
  row: PromptRow,
  page: Page,
): ProvidedPrompt | undefined {
  // The model's tools alone, and no library script: the model takes each
  // step with the tools it calls itself —
  // and no script either (owner, 2026-12-15): no step worded as a script
  // of its own, no pointer to the scripts guide.
  const own: Links = {
    ...linksFor(links, 'model', undefined),
    scriptsGuide: () => false,
  };
  if (!allServed(own, row.requires ?? [])) return undefined;
  const steps: Page = {
    ...page,
    steps: page.steps.filter((step) => step.inScript !== true),
  };
  const text = renderPage(own, steps);
  // Listed only where one of its steps can be taken — a tool, a tool
  // hint or a workaround served for the model: words alone are no process.
  if (text === undefined || !stepsTakeable(own, steps)) {
    return undefined;
  }
  const name = promptName(row);
  const taken = row.arguments.filter((argument) =>
    allServed(own, argument.needs ?? []),
  );
  // The analytics use cases read a corpus: for a client that hands work to
  // subagents, the reading goes to them (lib's subagent route).
  const reads = row.readingClient === true;
  return {
    name,
    description: `${page.summary} Step by step, with this server's tools.`,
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
          `The use case "${page.title}", for ${kit.literal(values)}.`,
          text.trimEnd(),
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
function scriptCallLines(run: Links, page: Page): string[] {
  return page.steps.flatMap((step) => {
    const needs = step.needs ?? [];
    // A step worded as a script of its own is not one call of a script.
    if (step.inScript === true) return [];
    if (!needs.some(namesTool) || needs.some(runsScript)) return [];
    const line = stepLine(run, step);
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

/** The scripts prompt of `row`; `undefined` where it is not served. */
function scriptsPrompt(
  links: Links,
  kit: PromptKit,
  row: PromptRow,
  page: Page,
): ProvidedPrompt | undefined {
  const { view } = kit;
  if (row.ownScripts === true) return ownScriptsPrompt(links, kit, row, page);
  if (row.script === undefined || !uriRunnable(view, 'model')) {
    return undefined;
  }
  // A script's tools: the run calls them, not the model.
  const run = linksFor(links, 'script', links.library);
  if (
    !allServed(run, [
      ...page.requires,
      ...(row.requires ?? []),
      { script: row.script },
    ])
  ) {
    return undefined;
  }
  const uri = `${LIBRARY_PREFIX}${row.script}.js`;
  const header = headerOf(run.library, view, uri);
  const taken = header === undefined ? undefined : headerArguments(header);
  if (header === undefined || taken === undefined) return undefined;
  const name = promptName(row);
  // The script route alone: the run, what follows it; never the page's
  // own steps, which the script takes.
  const after = [
    ...(row.after ?? []).flatMap((step) => {
      const line = stepLine(run, step);
      return line === undefined ? [] : [line];
    }),
    ...(setOf(view) === 'tiny' ? scriptCallLines(run, page) : []),
  ];
  return {
    name,
    description: `${page.summary} One run of the library script ${header.name}.js.`,
    argsSchema: argsSchemaOf(kit, taken, kit.clientArgument()),
    instruction: (args) => {
      const client = kit.client(name, args);
      const values = givenValues(kit, name, taken, args);
      return {
        headline: [
          `The use case "${page.title}", for ${kit.literal(values)}.`,
          `One run of the library script ${uri}: ${header.description}`,
        ].join('\n'),
        steps: [runStep(view, uri, values)],
        notes: runNotes(kit, client, after),
      };
    },
  };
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
  links: Links,
  kit: PromptKit,
  row: PromptRow,
  page: Page,
): ProvidedPrompt | undefined {
  const own = linksFor(links, 'model', links.library);
  if (!allServed(own, row.requires ?? [])) return undefined;
  const text = renderPage(own, page);
  if (text === undefined || !stepsTakeable(own, page)) return undefined;
  const name = promptName(row);
  const taken = row.arguments.filter((argument) =>
    allServed(own, argument.needs ?? []),
  );
  return {
    name,
    description: `${page.summary} Scripts of your own, run with this server's run tool.`,
    argsSchema: argsSchemaOf(kit, taken, kit.clientArgument()),
    instruction: (args) => {
      const client = kit.client(name, args);
      const values = givenValues(kit, name, taken, args);
      return {
        headline: [
          `The use case "${page.title}", for ${kit.literal(values)}.`,
          text.trimEnd(),
        ].join('\n'),
        steps: [],
        notes: [kit.scriptRun(client), kit.readParagraph, kit.explainParagraph],
      };
    },
  };
}

/** The per-script prompt of the analytics script `script`; `undefined` where it is not served. */
function perScriptPrompt(
  links: Links,
  kit: PromptKit,
  script: string,
): ProvidedPrompt | undefined {
  const { view } = kit;
  if (
    !uriRunnable(view, 'model') ||
    !allServed(links, [CODE_RUNS, ...READS_STORED])
  ) {
    return undefined;
  }
  const uri = `${LIBRARY_PREFIX}analytics/${script}.js`;
  const header = headerOf(links.library, view, uri);
  const taken = header === undefined ? undefined : headerArguments(header);
  if (header === undefined || taken === undefined) return undefined;
  const name = `analytics-${script}`;
  return {
    name,
    description: header.description,
    argsSchema: argsSchemaOf(kit, taken, kit.clientArgument()),
    instruction: (args) => {
      const client = kit.client(name, args);
      const values = givenValues(kit, name, taken, args);
      return {
        headline: [
          `The analytics script ${script}, for ${kit.literal(values)}.`,
          `Run the analytics script ${uri}.`,
        ].join('\n'),
        steps: [runStep(view, uri, values)],
        notes: runNotes(kit, client),
      };
    },
  };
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
  const rows = PROMPT_ROWS.flatMap((row) => {
    if (!row.sets.includes(set)) return [];
    const page = pageOf(row);
    if (page === undefined) return [];
    const prompt =
      row.subgroup === 'tools'
        ? toolsPrompt(links, kit, row, page)
        : scriptsPrompt(links, kit, row, page);
    return prompt === undefined ? [] : [prompt];
  });
  const scripts = SCRIPT_PROMPTS.flatMap((script) => {
    const prompt = perScriptPrompt(links, kit, script);
    return prompt === undefined ? [] : [prompt];
  });
  return [...rows, ...scripts];
}
