/**
 * The code-running tools that may run in the background, and the
 * `background` parameter each declares. A leaf module — no import of the
 * server's — so every handler's definition can read it; the run itself is
 * `run.ts`.
 *
 * The list is exactly the code-running tools whose run may write and run
 * long: `RuntimeRunClass`, `RuntimeRunProgram` and compact's
 * `HandlerRun` run, and on premise abapGit's link, pull and push
 * (`LinkAbapGitRepo`, `PullAbapGitRepo`, `PushAbapGitRepo`, compact's
 * `HandlerAbapGit`) — `background` without a default. The listed long
 * tools (`longTools.ts`) declare their own `background`, defaulting to
 * `false`. A source test keeps every tool's schema equal to the two lists: a
 * listed tool without the parameter, or a tool outside both with it, fails.
 */

import * as z from 'zod';
import { inCallSchemaOf } from '../handlers/argumentRules.js';
import type { ToolArgs, ToolDefinition } from '../handlers/interfaces.js';
import {
  isLongTool,
  LONG_TOOL_ADVICE,
  LONG_TOOL_IN_CALL_ADVICE,
} from '../longTools';

/** The tools that take `background`, with the names of the tools that read and discard their runs. */
export const BACKGROUND_TOOLS: Readonly<
  Record<string, { readonly get: string; readonly discard: string }>
> = {
  RuntimeRunClass: { get: 'GetBackgroundRun', discard: 'DiscardBackgroundRun' },
  RuntimeRunProgram: {
    get: 'GetBackgroundRun',
    discard: 'DiscardBackgroundRun',
  },
  HandlerRun: { get: 'HandlerScript', discard: 'HandlerScript' },
  // On premise, SAP's link, pull and push are synchronous imports and
  // commits (spec §4.6): their on-premise schemas alone declare it.
  LinkAbapGitRepo: { get: 'GetBackgroundRun', discard: 'DiscardBackgroundRun' },
  PullAbapGitRepo: { get: 'GetBackgroundRun', discard: 'DiscardBackgroundRun' },
  PushAbapGitRepo: { get: 'GetBackgroundRun', discard: 'DiscardBackgroundRun' },
  HandlerAbapGit: { get: 'HandlerScript', discard: 'HandlerScript' },
};

/**
 * The actions that take `background`, for the compact groups that carry
 * actions: the group's other actions take none.
 */
const BACKGROUND_ACTIONS: ReadonlyMap<string, readonly string[]> = new Map([
  ['HandlerRun', ['run']],
  ['HandlerAbapGit', ['link', 'pull', 'push']],
]);

/**
 * Whether `name` takes `background`; given an `action` of a group that
 * carries actions, whether that action does.
 */
export function isBackgroundTool(name: string, action?: string): boolean {
  const actions = BACKGROUND_ACTIONS.get(name);
  if (actions !== undefined && action !== undefined) {
    return actions.includes(action);
  }
  return Object.hasOwn(BACKGROUND_TOOLS, name);
}

/**
 * Whether a call of `tool` with `args` is a run tool's call, whose
 * `background` starts a code run. A group that serves a listed long read
 * beside its run decides by the call's
 * `action`: its run actions are a run tool's, its other actions are not —
 * the long read goes the listed tool's way, the rest takes no background.
 * Every other tool by its name (`isBackgroundTool`).
 */
export function isBackgroundCall(tool: string, args: ToolArgs): boolean {
  if (!(BACKGROUND_ACTIONS.has(tool) && isLongTool(tool))) {
    return isBackgroundTool(tool);
  }
  const action = args.action;
  return typeof action === 'string' && isBackgroundTool(tool, action);
}

/**
 * Whether `tool` decides its `background` by the call's action
 * (`isBackgroundCall`): a call of an action that takes none keeps its
 * `background` for the action's own refusal (spec §12.3).
 */
export function scopesBackgroundByAction(tool: string): boolean {
  return BACKGROUND_ACTIONS.has(tool) && isLongTool(tool);
}

const FULL_RUN_TOOLS = {
  get: 'GetBackgroundRun',
  discard: 'DiscardBackgroundRun',
} as const;

/** Compact's: `HandlerScript`, by its actions `run_get` and `run_discard`. */
const COMPACT_RUN_TOOLS = {
  get: 'HandlerScript',
  discard: 'HandlerScript',
} as const;

/**
 * The tools that read, list and end background runs, full and compact
 * (`HandlerScript`, by its actions `run_get`, `run_list` and `run_discard`;
 * the launcher serves its other actions beside, `servedScriptActions`).
 */
const BACKGROUND_RUN_TOOLS: ReadonlySet<string> = new Set([
  'GetBackgroundRun',
  'ListBackgroundRuns',
  'DiscardBackgroundRun',
  'HandlerScript',
]);

/**
 * Whether `name` reads, lists or ends background runs: listed only where a
 * strategy keeps the runs (a server instance given `backgroundRuns`).
 */
export function isBackgroundRunTool(name: string): boolean {
  return BACKGROUND_RUN_TOOLS.has(name);
}

/** The compact listed long tools: their runs are read and discarded by compact's tools. */
const COMPACT_LONG_READS: ReadonlySet<string> = new Set([
  'HandlerFeed',
  'HandlerGetData',
  'HandlerRead',
  'HandlerSearch',
  'HandlerTest',
]);

/**
 * The words that name how a run of `tool` is read and discarded: the tools'
 * names, compact's with their actions.
 */
export function runToolWordsOf(tool: string): {
  readonly get: string;
  readonly discard: string;
} {
  const names = runToolsOf(tool);
  return names.get === COMPACT_RUN_TOOLS.get
    ? { get: 'HandlerScript run_get', discard: 'HandlerScript run_discard' }
    : names;
}

/** The tools that read and discard a run of `tool`: compact's for a compact tool. */
export function runToolsOf(tool: string): {
  readonly get: string;
  readonly discard: string;
} {
  return (
    BACKGROUND_TOOLS[tool] ??
    (COMPACT_LONG_READS.has(tool) ? COMPACT_RUN_TOOLS : FULL_RUN_TOOLS)
  );
}

/** The `background` property of a full run tool's JSON Schema. */
const BACKGROUND_WORDS =
  'When true, the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; read its answer later with GetBackgroundRun, and remove it with DiscardBackgroundRun. A started run cannot be stopped. No default: without it the call waits for the run to end. Over Streamable HTTP true needs the state_handle of a long session.';

/** The `background` field of a full run tool's zod input schema. */
export const BACKGROUND_FIELD = z
  .boolean()
  .optional()
  .describe(BACKGROUND_WORDS);

/**
 * `definition` without its `background` parameter, on every variant it
 * states: a run tool as a host with no background-run store hands it out
 * (`HandlerExporter`), so the parameter is not offered at all.
 */
export function withoutBackgroundParameter(
  definition: ToolDefinition,
): ToolDefinition {
  const { variants } = definition;
  return {
    ...definition,
    inputSchema: schemaWithoutBackground(definition.inputSchema),
    ...(variants !== undefined && {
      variants: {
        onprem: {
          ...variants.onprem,
          inputSchema: schemaWithoutBackground(variants.onprem.inputSchema),
        },
        cloud: {
          ...variants.cloud,
          inputSchema: schemaWithoutBackground(variants.cloud.inputSchema),
        },
      },
    }),
  };
}

/**
 * A listed long tool as a listing without background runs hands it out:
 * without `background`, its description — on every variant — saying it
 * answers its result in the call.
 */
export function longToolInTheCall(definition: ToolDefinition): ToolDefinition {
  const stripped = withoutBackgroundParameter(definition);
  const { variants } = stripped;
  return {
    ...stripped,
    description: inTheCallWords(stripped.description),
    ...(variants !== undefined && {
      variants: {
        onprem: {
          ...variants.onprem,
          description: inTheCallWords(variants.onprem.description),
        },
        cloud: {
          ...variants.cloud,
          description: inTheCallWords(variants.cloud.description),
        },
      },
    }),
  };
}

function inTheCallWords(description: string): string {
  return description.split(LONG_TOOL_ADVICE).join(LONG_TOOL_IN_CALL_ADVICE);
}

/**
 * `schema` without `background`: the in-the-call twin its rules were built
 * with (`withInCallSchema`; zod 4 cannot `.omit` from a schema with an
 * object-level rule), else the schema with the property omitted.
 */
function schemaWithoutBackground(
  schema: ToolDefinition['inputSchema'],
): ToolDefinition['inputSchema'] {
  const inCall = inCallSchemaOf(schema);
  if (inCall !== undefined) return inCall;
  return Object.keys(schema.shape).includes('background')
    ? schema.omit({ background: true })
    : schema;
}

/**
 * The call's `background`: `true` asks for a background run; `undefined` or
 * `false` is an ordinary run; `null` is a value that is not a boolean.
 */
export function readBackground(args: ToolArgs): boolean | null {
  const value = args.background;
  if (value === undefined) return false;
  return typeof value === 'boolean' ? value : null;
}

/** The arguments a run tool's handler receives: `background` is the wrapper's. */
export function withoutBackground(args: ToolArgs): ToolArgs {
  if (!('background' in args)) return args;
  const { background: _taken, ...rest } = args;
  return rest;
}

/** The fixed words of a `background` that is not a boolean. */
export const BACKGROUND_INVALID_WORDS = 'background must be true or false.';

/** The arguments a listed read names its object by, in order. */
const READ_OBJECT_ARGUMENTS = [
  'object_name',
  'package_name',
  'table_name',
  'structure_name',
  'parent_name',
  'class_name',
  'program_name',
  'display_id',
  'worklist_id',
  'trace_id_or_uri',
  'feed_type',
] as const;

/** What a listed read's call reads: the first object it names, upper case; `''` when none. */
export function readObjectOf(args: ToolArgs): string {
  for (const argument of READ_OBJECT_ARGUMENTS) {
    const value = args[argument];
    if (typeof value === 'string' && value.trim() !== '') {
      return value.trim().toUpperCase();
    }
  }
  return '';
}

/** The abapGit writes that run in the background, by the argument naming their object. */
const ABAPGIT_RUN_OBJECTS: Readonly<
  Record<string, 'package_name' | 'repository_key'>
> = {
  LinkAbapGitRepo: 'package_name',
  PullAbapGitRepo: 'repository_key',
  PushAbapGitRepo: 'repository_key',
};

/** `HandlerAbapGit`'s background actions, by the argument naming their object. */
const ABAPGIT_ACTION_OBJECTS: Readonly<
  Record<string, 'package_name' | 'repository_key'>
> = {
  link: 'package_name',
  pull: 'repository_key',
  push: 'repository_key',
};

/**
 * What a run tool's call runs, upper case, chosen by `tool` (and its
 * `action`): for an abapGit link its `package_name`, for a pull or a push
 * its `repository_key` — never whichever is present; for HandlerRun its
 * `object_name`; otherwise its class or program. `''` when none is named.
 */
export function backgroundObjectOf(tool: string, args: ToolArgs): string {
  const action = args.action;
  const abapGit =
    tool === 'HandlerAbapGit'
      ? typeof action === 'string'
        ? ABAPGIT_ACTION_OBJECTS[action]
        : undefined
      : ABAPGIT_RUN_OBJECTS[tool];
  const targetType = args.target_type;
  const className = args.class_name;
  const programName = args.program_name;
  const pick =
    abapGit !== undefined
      ? args[abapGit]
      : tool === 'HandlerRun'
        ? args.object_name
        : targetType === 'PROGRAM'
          ? programName
          : targetType === 'CLASS'
            ? className
            : (className ?? programName);
  return typeof pick === 'string' ? pick.trim().toUpperCase() : '';
}
