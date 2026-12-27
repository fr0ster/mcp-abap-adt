/**
 * The prompt catalog's rows (prompt catalog spec §3, §6): the sources the
 * prompts' pieces are made from (`makePieces.ts`); `prompts.ts` says what
 * each subgroup is and picks the prompts a view serves.
 */

import type { Link, Step } from './pages.js';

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
}

/** The groups of the rows: the library's whose scripts they run, and `support`, where the model writes its own. */
export type PromptGroup = 'analysis' | 'support' | 'workaround';

/** One row of the catalog: a task offered as a prompt of one subgroup. */
export interface PromptRow {
  /** A name of `WORKAROUNDS`, in another group one of `SCRIPT_PAGES`. */
  readonly page: string;
  readonly group: PromptGroup;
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
  /**
   * A scripts row whose scripts are the model's own, no library script's
   * (`script-generation`, owner 2026-12-16): the prompt is the
   * page's steps, with the library catalogs and the scripts guide they
   * point to, `client` first, and lib's script-run paragraph for that
   * client in its notes.
   */
  readonly ownScripts?: true;
  /**
   * Scripts rows: what the model does after the run (the analysis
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
    link: {
      tool: {
        core: 'ListResources',
        compact: 'HandlerResource',
        compactValue: 'list',
      },
    },
  },
  {
    caller: 'model',
    link: {
      tool: {
        core: 'ReadResource',
        compact: 'HandlerResource',
        compactValue: 'read',
      },
    },
  },
];
/** The excerpt step a composing analysis script leaves to the model (decision 7). */
const EXCERPT_AFTER: Step = {
  text: 'When the run returns a corpus index, take the lines that prove each claim with the excerpt script. The result’s next steps supply the index.',
  needs: [{ script: 'analysis/excerpt' }],
};

/** What the model writes from the facts the specification script answers (owner, 2026-12-20). */
const SPECIFICATION_AFTER: Step = {
  text: 'Write the specification from the answer: the facts and the tables are what the code shows; conclude the purpose and the business rules from them, and name each table row a statement rests on. Write it in English.',
};

/** A required string argument of a tools row. */
function says(name: string, description: string): PromptArgument {
  return { name, description, required: true, json: false };
}

/** A tools row of a workaround, on core and compact. */
function toolsRow(
  page: string,
  args: readonly PromptArgument[],
  requires: readonly Link[] = [],
): PromptRow {
  return {
    page,
    group: 'workaround',
    subgroup: 'tools',
    sets: TOOLS_SETS,
    ...(requires.length === 0 ? {} : { requires }),
    arguments: args,
  };
}

/** A scripts row launching `script`, on core, compact and tiny. */
function scriptsRow(
  group: PromptGroup,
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
  toolsRow('helper-class', [
    says(
      'task',
      'What the helper class runs: the function module or report, with its inputs.',
    ),
  ]),
  toolsRow('run-sequence', [
    says(
      'steps',
      'The function modules, reports or classes to run, in order, and whether they share state.',
    ),
  ]),
  toolsRow(
    'customizing',
    [
      says(
        'value',
        'The value to compute: the levels of a number range object, a factory calendar date, or an amount in another currency.',
      ),
    ],
    [ON_PREMISE],
  ),
  toolsRow(
    'logs',
    [
      says(
        'log',
        'The log to read: an application log (its object, subobject, external number, date or user, or its log numbers) or a background job (its name).',
      ),
    ],
    [ON_PREMISE],
  ),
  toolsRow(
    'texts',
    [
      says(
        'text',
        'The text to read: a document (its class and object), a message long text (its message class and number) or a SAPscript text (its object, name, ID and language).',
      ),
    ],
    [ON_PREMISE],
  ),
  toolsRow(
    'field-catalog',
    [
      says(
        'object',
        'The table, structure or database view whose field catalog is read.',
      ),
    ],
    [ON_PREMISE],
  ),
  toolsRow(
    'transport-keys',
    [
      says(
        'transport',
        'The transport request (or task) whose table keys are read.',
      ),
    ],
    [ON_PREMISE],
  ),
  toolsRow(
    'version-history',
    [
      says(
        'object',
        'The object whose version history is read: its name and its type.',
      ),
    ],
    [ON_PREMISE],
  ),
  toolsRow(
    'class-enhancement',
    [
      says(
        'object',
        'The class enhancement to read, by its name; or the class whose active class enhancements are read.',
      ),
    ],
    [ON_PREMISE],
  ),
  scriptsRow(
    'analysis',
    'explain-development',
    'analysis/explain-development',
    [NESTED],
    [EXCERPT_AFTER],
  ),
  scriptsRow(
    'analysis',
    'examine-change',
    'analysis/examine-change',
    [NESTED],
    [EXCERPT_AFTER],
  ),
  scriptsRow(
    'analysis',
    'write-specification',
    'analysis/write-specification',
    [NESTED],
    [SPECIFICATION_AFTER, EXCERPT_AFTER],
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

/** The per-script rows (decision 3): one per analysis library script, its arguments its header's `@input`. */
export const SCRIPT_PROMPTS: readonly string[] = [
  'corpus',
  'impact',
  'development',
  'call-graph',
  'dependency-graph',
  'code-facts',
  'excerpt',
  'classes',
  'read-sapscript-form',
];

/** The name of `row`'s prompt. */
export function promptName(row: PromptRow): string {
  return row.subgroup === 'tools'
    ? `${row.group}-${row.page}`
    : `${row.group}-${row.page}-script`;
}
