/**
 * `HandlerScript` (compact regroup, spec §7): the model's script runs and
 * the session's background runs, one tool by `action`.
 *
 * - `run`: the programs of `runs`, answered as a list in their order (D9),
 *   one program as a list of one. A waiting call (no `wait`, or `true`)
 *   runs them side by side and answers once each ended; `wait: false`
 *   starts each as a run of the session and answers each start with its
 *   handle. In a script each program is the script's sub-run.
 * - `stop` / `get`: a script run by its handle; `list`: the session's runs.
 * - `find`: the ready scripts and the user's own, by words of the task
 *   (FindScript's answer); joined in by the launcher once its view is built,
 *   where a provider serves scripts (`withScriptFind`), never in a script.
 * - `run_get` / `run_list` / `run_discard`: the background runs.
 *
 * The definition is built from the actions it serves (`handlerScriptDefinition`):
 * a field only a closed action takes is left out.
 */
import * as z from 'zod';
import {
  EXACTLY_ONE_SOURCE,
  exactlyOneSource,
  runScriptSourceFields,
} from '../../../handlers/script_run/handleRunScript';
import {
  answerBackgroundDiscard,
  answerBackgroundGet,
  answerBackgroundList,
} from '../../backgroundRuns/answers';
import { pairsPurpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { currentRequestSignal } from '../../requestSignal';
import {
  answerScriptGet,
  answerScriptRunList,
  answerScriptStop,
} from '../../scriptRuns/answers';
import { FACTS, hintOfActions } from '../actionFacts';
import { contractSchema, groupContract } from '../contract';
import { FIELD_TEXTS, PURPOSE_TEXTS } from '../fieldTexts';
import { sharedCount, sharedString } from '../sharedFields';
import { SCRIPT_RUN_NOTES } from './ownTexts';

export const HANDLER_SCRIPT = 'HandlerScript';

/** The actions that start, stop and read script runs. */
export const SCRIPT_RUN_ACTIONS = ['run', 'stop', 'get', 'list'] as const;
/** The action that finds the ready scripts: the launcher's, joined in once its view is built. */
export const SCRIPT_FIND_ACTION = 'find';
/** The actions that read, list and discard background runs. */
export const BACKGROUND_RUN_ACTIONS = [
  'run_get',
  'run_list',
  'run_discard',
] as const;
/** `HandlerScript`'s actions, in the mapping's order (spec §7). */
export const SCRIPT_ACTIONS = [
  ...SCRIPT_RUN_ACTIONS,
  SCRIPT_FIND_ACTION,
  ...BACKGROUND_RUN_ACTIONS,
] as const;

/** The actions a set's `HandlerScript` is built with: every one but `find`, which the launcher joins in. */
export const BUILT_SCRIPT_ACTIONS: readonly ScriptAction[] = [
  ...SCRIPT_RUN_ACTIONS,
  ...BACKGROUND_RUN_ACTIONS,
];

/** One of {@link SCRIPT_ACTIONS}. */
export type ScriptAction = (typeof SCRIPT_ACTIONS)[number];

/** Whether `value` is one of {@link SCRIPT_ACTIONS}. */
export function isScriptAction(value: string): value is ScriptAction {
  return SCRIPT_ACTIONS.some((action) => action === value);
}

const TEXTS = FIELD_TEXTS.HandlerScript;

/** One program of `runs`: a script inline or saved, and its args. */
const RUN_ITEM = z
  .object(runScriptSourceFields(TEXTS))
  .refine(exactlyOneSource, EXACTLY_ONE_SOURCE);

/**
 * `HandlerScript`'s contract (spec §12): its actions, what each takes and
 * requires, and its fields — `run_handle` the shared one (SC11).
 */
export const SCRIPT_CONTRACT = groupContract({
  tool: HANDLER_SCRIPT,
  actions: SCRIPT_ACTIONS,
  facts: {
    run: FACTS.write,
    stop: FACTS.write,
    get: FACTS.read,
    list: FACTS.read,
    find: FACTS.read,
    run_get: FACTS.read,
    run_list: FACTS.read,
    run_discard: FACTS.write,
  },
  batch: {
    run: false,
    stop: false,
    get: false,
    list: false,
    find: false,
    run_get: false,
    run_list: false,
    run_discard: false,
  },
  own: {
    runs: { schema: z.array(RUN_ITEM).min(1), text: TEXTS.runs },
    wait: { schema: z.boolean(), text: TEXTS.wait },
    handle: { schema: z.string(), text: TEXTS.handle },
  },
  shared: {
    run_handle: sharedString('run_handle'),
    query: sharedString('query'),
    max_results: sharedCount('max_results'),
  },
  fields: {
    run: { takes: ['runs', 'wait'], needs: ['runs'] },
    stop: { takes: ['handle'], needs: ['handle'] },
    get: { takes: ['handle'], needs: ['handle'] },
    list: { takes: [], needs: [] },
    find: { takes: ['query', 'max_results'], needs: [] },
    run_get: { takes: ['run_handle'], needs: ['run_handle'] },
    run_list: { takes: [], needs: [] },
    run_discard: { takes: ['run_handle'], needs: ['run_handle'] },
  },
  actionText: (open) =>
    `${TEXTS.action}: ${open.map((action) => TEXTS.action_words[action]).join('; ')}.`,
});

/** `HandlerScript`'s input schema with `actions`: built by the contract. */
function schemaFor(actions: readonly ScriptAction[]) {
  return contractSchema(SCRIPT_CONTRACT, actions);
}

/**
 * `HandlerScript`'s definition with `actions`. `runsReadOnly`: the set's
 * runs reach only reads (the read-only set): `run` is then marked as
 * core's rule marks a run there, and the registration is hinted where
 * every action it serves is `run` or a read; elsewhere by its actions alone
 * (`hintOfActions`).
 */
export function handlerScriptDefinition(
  actions: readonly ScriptAction[],
  runsReadOnly = false,
) {
  const hinted =
    hintOfActions(HANDLER_SCRIPT, [actions]) === true ||
    (runsReadOnly &&
      actions.length > 0 &&
      actions.every(
        (action) =>
          action === 'run' ||
          hintOfActions(HANDLER_SCRIPT, [[action]]) === true,
      ));
  return {
    name: HANDLER_SCRIPT,
    description: toolDescription({
      // The read-only set's: its runs reach only reads, and nothing else it
      // does changes the ABAP system.
      ...(runsReadOnly ? { tag: 'read-only' as const } : {}),
      purpose: pairsPurpose(
        actions.map((action) => PURPOSE_TEXTS.HandlerScript[action]),
      ),
      ...(actions.includes('run') ? { notes: SCRIPT_RUN_NOTES } : {}),
    }),
    inputSchema: schemaFor(actions),
    members: actions,
    ...(hinted ? { readOnlyHint: true as const } : {}),
  };
}

/** `HandlerScript`'s arguments, each field given or absent. */
export interface HandlerScriptArgs {
  readonly action: string;
  readonly runs?: readonly z.output<typeof RUN_ITEM>[] | undefined;
  readonly wait?: boolean | undefined;
  readonly handle?: string | undefined;
  readonly run_handle?: string | undefined;
  readonly query?: string | undefined;
  readonly max_results?: number | undefined;
}

/** A field the schema required of the action (checked before the call). */
function given(
  value: string | undefined,
  field: 'handle' | 'run_handle',
): string {
  if (value === undefined) throw new Error(`${field} is required`);
  return value;
}

/** The call's request signal: a cancelled waiting call stops its runs. */
export async function handleHandlerScript(
  context: HandlerContext,
  args: HandlerScriptArgs,
) {
  switch (args.action) {
    case 'run':
      return answerScriptRunList(
        context,
        { runs: args.runs ?? [], wait: args.wait },
        currentRequestSignal() ?? new AbortController().signal,
      );
    case 'stop':
      return answerScriptStop(context, given(args.handle, 'handle'));
    case 'get':
      return answerScriptGet(context, given(args.handle, 'handle'));
    case 'list':
      return answerScriptGet(context, undefined);
    case 'run_get':
      return answerBackgroundGet(context, given(args.run_handle, 'run_handle'));
    case 'run_list':
      return answerBackgroundList(context);
    case 'run_discard':
      return answerBackgroundDiscard(
        context,
        given(args.run_handle, 'run_handle'),
      );
    // `find` is answered by the launcher's joined entry (`withScriptFind`).
    default:
      throw new Error(`HandlerScript does not serve ${args.action}`);
  }
}
