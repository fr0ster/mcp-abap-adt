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
import { listedValues } from '../../handlers/listedValues';
import { currentRequestSignal } from '../../requestSignal';
import {
  answerScriptGet,
  answerScriptRunList,
  answerScriptStop,
} from '../../scriptRuns/answers';
import { hintOfActions } from '../actionFacts';
import { FIELD_TEXTS, PURPOSE_TEXTS } from '../fieldTexts';
import { SCRIPT_RUN_NOTES } from './ownTexts';

export const HANDLER_SCRIPT = 'HandlerScript';

/** The actions that start, stop and read script runs. */
export const SCRIPT_RUN_ACTIONS = ['run', 'stop', 'get', 'list'] as const;
/** The actions that read, list and discard background runs. */
export const BACKGROUND_RUN_ACTIONS = [
  'run_get',
  'run_list',
  'run_discard',
] as const;
/** `HandlerScript`'s actions, in the mapping's order (spec §7). */
export const SCRIPT_ACTIONS = [
  ...SCRIPT_RUN_ACTIONS,
  ...BACKGROUND_RUN_ACTIONS,
] as const;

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

/** Every field beside `action`, each with the actions that take it. */
const FIELDS = {
  runs: z.array(RUN_ITEM).min(1).optional().describe(TEXTS.runs),
  wait: z.boolean().optional().describe(TEXTS.wait),
  handle: z.string().optional().describe(TEXTS.handle),
  run_handle: z.string().optional().describe(TEXTS.run_handle),
};

type Field = keyof typeof FIELDS;

/** What each action takes, and what it requires of that. */
const TAKES: Readonly<
  Record<
    ScriptAction,
    { readonly takes: readonly Field[]; readonly needs: readonly Field[] }
  >
> = {
  run: { takes: ['runs', 'wait'], needs: ['runs'] },
  stop: { takes: ['handle'], needs: ['handle'] },
  get: { takes: ['handle'], needs: ['handle'] },
  list: { takes: [], needs: [] },
  run_get: { takes: ['run_handle'], needs: ['run_handle'] },
  run_list: { takes: [], needs: [] },
  run_discard: { takes: ['run_handle'], needs: ['run_handle'] },
};

/** The fields `actions` take, as a mask of {@link FIELDS}. */
function maskOf(
  actions: readonly ScriptAction[],
): Partial<Record<Field, true>> {
  const taken = new Set(actions.flatMap((action) => TAKES[action].takes));
  const mask: Partial<Record<Field, true>> = {};
  for (const field of taken) mask[field] = true;
  return mask;
}

/** `HandlerScript`'s input schema with `actions`. */
function schemaFor(actions: readonly ScriptAction[]) {
  return (
    z
      .object({
        action: listedValues(actions).describe(
          `${TEXTS.action}: ${actions.map((action) => TEXTS.action_words[action]).join('; ')}.`,
        ),
        ...FIELDS,
      })
      // A field only a closed action takes is left out.
      .pick({ action: true, ...maskOf(actions) })
      .superRefine((args, ctx) => {
        const { action } = args;
        const { takes, needs } = TAKES[action];
        const present = new Set<string>();
        for (const [name, value] of Object.entries(args)) {
          if (name === 'action' || value === undefined) continue;
          present.add(name);
          if (!takes.some((field) => field === name)) {
            ctx.addIssue({
              code: 'custom',
              path: [name],
              message: `${name} is not an argument of action ${action}`,
            });
          }
        }
        for (const field of needs) {
          if (!present.has(field)) {
            ctx.addIssue({
              code: 'custom',
              path: [field],
              message: `${field} is required with action ${action}`,
            });
          }
        }
      })
  );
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
}

/** A field the schema required of the action (checked before the call). */
function given(value: string | undefined, field: Field): string {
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
    default:
      throw new Error(`HandlerScript does not serve ${args.action}`);
  }
}
