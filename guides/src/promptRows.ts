/**
 * The prompt catalog's rows (prompt catalog spec §3, §6): the sources the
 * prompts' pieces are made from (`makePieces.ts`); `prompts.ts` says what
 * each subgroup is and picks the prompts a view serves.
 */
import type { Link, Step } from './pages.js';
import { PACKAGE_CONTENTS, TRANSPORT_OBJECTS } from './pageTools.js';
import type { UseCaseGroup } from './useCases.js';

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
export const CODE_RUNS: Link = { codeRuns: true };
/**
 * The model reads what a run stored: lib's read paragraph, in every text
 * that launches a run, names `ListResources` and `ReadResource`; such a
 * prompt is offered only where the model calls both.
 */
export const READS_STORED: readonly Link[] = [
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

/** The name of `row`'s prompt. */
export function promptName(row: PromptRow): string {
  return row.subgroup === 'tools'
    ? `${row.group}-${row.page}`
    : `${row.group}-${row.page}-script`;
}

/** The name of every prompt of the catalog, whatever a server lists. */
export const SHIPPED_PROMPT_NAMES: readonly string[] = [
  ...PROMPT_ROWS.map(promptName),
  ...SCRIPT_PROMPTS.map((name) => `analytics-${name}`),
];
