/**
 * The prompt catalog (prompt catalog spec §3, §6): one table of rows, each
 * pointing at a guide page — a use case or a workaround —, from which the
 * guides' provider renders the MCP prompts a server lists beside lib's
 * operation prompts (`ResourceProvider.prompts`). A prompt is a simple
 * start of the page's process in one subgroup:
 *
 * - **tools** (`<group>-<page>`, core and compact): the page's steps the
 *   model takes with the tools it calls itself — the page rendered with
 *   every tool link checked for the model alone, and no library script;
 * - **scripts** (`<group>-<page>-script`, core, compact and tiny): one run
 *   of the page's library script, launched as the user's MCP client runs a
 *   long call (`client`), the page rendered with every tool link checked
 *   for a script; and the seven per-script prompts (`analytics-<script>`),
 *   one per analytics library script.
 *
 * Nothing switched off is shown: a row is listed only on its sets, where
 * the page, the row's requirements and (scripts) its script and a run by
 * URI are served; a tools prompt names only the model's tools, a scripts
 * prompt only a script's. Words a client is named in are lib's launch
 * paragraphs, reached through the kit.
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
  type Page,
  renderPage,
} from './pages.js';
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
}

const TOOLS_SETS: readonly PromptSet[] = ['core', 'compact'];
const SCRIPTS_SETS: readonly PromptSet[] = ['core', 'compact', 'tiny'];
/** The workarounds whose function modules are checked on premise only (spec §6, decision 4). */
const ON_PREMISE: Link = { kind: 'onprem' };
/** A script may run library scripts below itself: a composing script runs (decision 7). */
const NESTED: Link = { nestedRuns: true };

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
  more: Pick<PromptRow, 'requires' | 'oneOf'> = {},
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
): PromptRow {
  return {
    page,
    group,
    subgroup: 'scripts',
    sets: SCRIPTS_SETS,
    requires,
    script,
    arguments: [],
  };
}

/** The catalog (spec §6.1): 18 tools rows, 9 scripts rows. */
export const PROMPT_ROWS: readonly PromptRow[] = [
  toolsRow('analytics', 'explain-report', [
    says('program', 'The program (a report) to explain, by its name.'),
  ]),
  toolsRow('analytics', 'change-impact', [
    says('object', 'The object that is to change, by its name.'),
    OBJECT_TYPE,
  ]),
  toolsRow('analytics', 'find-usages', [
    says('object', 'The object whose uses are listed, by its name.'),
    OBJECT_TYPE,
    may(
      'part',
      'One method or routine of the object, where only the units that call it are wanted.',
    ),
  ]),
  toolsRow(
    'analytics',
    'document-development',
    [
      may(
        'package',
        'The package whose objects are documented; give this or transport.',
      ),
      may(
        'transport',
        'The transport request whose objects are documented; give this or package.',
      ),
    ],
    { oneOf: ['package', 'transport'] },
  ),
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
  toolsRow('development', 'run-class-or-fm', [
    says(
      'object',
      'The class, report or function module to run, by its name, with the inputs it takes.',
    ),
  ]),
  toolsRow('support', 'debug', [
    says(
      'object',
      'The code to stop in: the object, and the behavior to inspect there.',
    ),
  ]),
  toolsRow('support', 'dump-analysis', [
    says(
      'dump_id',
      "The short dump's id; where it is not known, the user, time or program to find the dump by.",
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
  scriptsRow('analytics', 'explain-report', 'analytics/explain-report', [
    NESTED,
  ]),
  scriptsRow('analytics', 'change-impact', 'analytics/change-impact', [NESTED]),
  scriptsRow('analytics', 'find-usages', 'analytics/find-usages', [NESTED]),
  scriptsRow(
    'analytics',
    'document-development',
    'analytics/document-development',
    [NESTED],
  ),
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

/** The `@input` members of `header`, required before optional, each as a prompt takes it. */
function headerArguments(header: ScriptHeader): TakenArgument[] {
  const required = header.input.required ?? [];
  const members = (header.input.properties ?? []).map(
    ({ name, schema }): TakenArgument => ({
      name,
      description: schema.description ?? '',
      required: required.includes(name),
      // A string is taken as given; any other type is written as JSON.
      json: !(schema.types?.length === 1 && schema.types[0] === 'string'),
    }),
  );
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

/** The arguments `taken` as a prompt lists them, `client` first where it launches a run. */
function argsSchemaOf(
  kit: PromptKit,
  taken: readonly TakenArgument[],
  client: boolean,
): ProvidedPrompt['argsSchema'] {
  const schema: Record<string, ProvidedPrompt['argsSchema'][string]> = client
    ? { client: kit.clientArgument() }
    : {};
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
  // step with the tools it calls itself.
  const own = linksFor(links, 'model', undefined);
  if (!allServed(own, row.requires ?? [])) return undefined;
  const text = renderPage(own, page);
  if (text === undefined) return undefined;
  const name = promptName(row);
  const taken = row.arguments.filter((argument) =>
    allServed(own, argument.needs ?? []),
  );
  return {
    name,
    description: `${page.summary} Step by step, with this server's tools.`,
    argsSchema: argsSchemaOf(kit, taken, false),
    instruction: (args) => {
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
        notes: [kit.explainParagraph],
      };
    },
  };
}

/** The notes of a prompt that launches a run, for `client`: lib's paragraphs, in their order. */
function runNotes(
  kit: PromptKit,
  client: ReturnType<PromptKit['client']>,
): readonly string[] {
  return [kit.launchParagraph(client), kit.readParagraph, kit.explainParagraph];
}

/** The scripts prompt of `row`; `undefined` where it is not served. */
function scriptsPrompt(
  links: Links,
  kit: PromptKit,
  row: PromptRow,
  page: Page,
): ProvidedPrompt | undefined {
  const { view } = kit;
  if (row.script === undefined || !uriRunnable(view, 'model')) {
    return undefined;
  }
  // A script's tools: the run calls them, not the model.
  const run = linksFor(links, 'script', links.library);
  if (!allServed(run, [...(row.requires ?? []), { script: row.script }])) {
    return undefined;
  }
  const uri = `${LIBRARY_PREFIX}${row.script}.js`;
  const header = headerOf(run.library, view, uri);
  const text = renderPage(run, page);
  if (header === undefined || text === undefined) return undefined;
  const name = promptName(row);
  const taken = headerArguments(header);
  return {
    name,
    description: `${page.summary} One run of the library script ${header.name}.js.`,
    argsSchema: argsSchemaOf(kit, taken, true),
    instruction: (args) => {
      const client = kit.client(name, args);
      const values = givenValues(kit, name, taken, args);
      return {
        headline: [
          `The use case "${page.title}", for ${kit.literal(values)}.`,
          text.trimEnd(),
        ].join('\n'),
        steps: [runStep(view, uri, values)],
        notes: runNotes(kit, client),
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
  if (!uriRunnable(view, 'model')) return undefined;
  const uri = `${LIBRARY_PREFIX}analytics/${script}.js`;
  const header = headerOf(links.library, view, uri);
  if (header === undefined) return undefined;
  const name = `analytics-${script}`;
  const taken = headerArguments(header);
  return {
    name,
    description: header.description,
    argsSchema: argsSchemaOf(kit, taken, true),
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
