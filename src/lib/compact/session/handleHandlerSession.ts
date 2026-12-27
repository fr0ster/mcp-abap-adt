/**
 * `HandlerSession` (compact regroup, spec §7): the server's own sessions,
 * one tool by `action`, its actions by transport (spec R6).
 *
 * - stdio: `leftover_list` / `leftover_logoff`, the SAP sessions an ended
 *   process of this destination left open (the runtime session files are
 *   stdio's);
 * - Streamable HTTP: `open` / `close`, the long session (#308) that keeps
 *   the server instance and its SAP connection for the calls carrying its
 *   `state_handle`.
 *
 * Every action works on no connection of the instance (`connectionless`).
 * The definition is built from the actions it serves
 * (`handlerSessionDefinition`): a field only a closed action takes is left
 * out.
 */
import * as z from 'zod';
import {
  type DescriptionParts,
  ownNote,
  pairsPurpose,
  toolDescription,
} from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import {
  answerLeftoverList,
  answerLeftoverLogoff,
} from '../../leftoverSessions/answers';
import { closeLongSession, openLongSession } from '../../longSession/tools';
import { FACTS } from '../actionFacts';
import { contractSchema, groupContract } from '../contract';
import { FIELD_TEXTS, SCRIPT_NOTE_TEXTS } from '../fieldTexts';

export const HANDLER_SESSION = 'HandlerSession';

/** The leftover sessions' actions: stdio's. */
export const LEFTOVER_ACTIONS = ['leftover_list', 'leftover_logoff'] as const;
/** The long session's actions: Streamable HTTP's. */
export const LONG_SESSION_ACTIONS = ['open', 'close'] as const;
/** `HandlerSession`'s actions, in the order of the action facts. */
export const SESSION_ACTIONS = [
  ...LEFTOVER_ACTIONS,
  ...LONG_SESSION_ACTIONS,
] as const;

/** One of {@link SESSION_ACTIONS}. */
export type SessionAction = (typeof SESSION_ACTIONS)[number];

/** The actions served on each transport (spec R6). */
export const SESSION_ACTIONS_ON: {
  readonly [T in 'stdio' | 'http']: readonly SessionAction[];
} = { stdio: LEFTOVER_ACTIONS, http: LONG_SESSION_ACTIONS };

const TEXTS = FIELD_TEXTS.HandlerSession;

/**
 * `HandlerSession`'s contract (spec §12): its actions, what each takes and
 * requires, and its own field: the leftover session's `handle` (SC11). The
 * long session's `state_handle` is the host's (`withStateHandle`, SC10): one
 * meaning, declared once, by the host, as on every other tool.
 */
export const SESSION_CONTRACT = groupContract({
  tool: HANDLER_SESSION,
  actions: SESSION_ACTIONS,
  facts: {
    leftover_list: FACTS.read,
    leftover_logoff: FACTS.write,
    open: FACTS.write,
    close: FACTS.write,
  },
  batch: {
    leftover_list: false,
    leftover_logoff: false,
    open: false,
    close: false,
  },
  own: {
    handle: { schema: z.string(), text: TEXTS.handle },
  },
  shared: {},
  fields: {
    leftover_list: { takes: [], needs: [] },
    leftover_logoff: { takes: ['handle'], needs: ['handle'] },
    open: { takes: [], needs: [] },
    close: { takes: [], needs: [] },
  },
  actionText: (open) =>
    open.map((action) => TEXTS.action_words[action]).join(' '),
});

/**
 * The actions a `[read-only]` tag holds for: the leftover list (a read), and
 * the long session's `open` / `close`, which keep or end this server's own
 * instance and change no development object, as the tools they replaced
 * were tagged. `leftover_logoff` is not: it ends SAP sessions and frees
 * their locks.
 */
const TAGGED_ACTIONS: ReadonlySet<SessionAction> = new Set([
  'leftover_list',
  'open',
  'close',
]);

/** Whether `HandlerSession` serving `actions` is tagged `[read-only]`: every one of them in {@link TAGGED_ACTIONS}. */
export function sessionReadOnly(actions: readonly SessionAction[]): boolean {
  return (
    actions.length > 0 && actions.every((action) => TAGGED_ACTIONS.has(action))
  );
}

/**
 * `HandlerSession`'s description parts with `actions`: each action by its
 * function, the logoff mark explained where the list is served. Tagged
 * read-only only where every action served is one the tag holds for
 * ({@link sessionReadOnly}); never hinted (`ORDERED_TOOLS`).
 */
export function handlerSessionParts(
  actions: readonly SessionAction[],
): DescriptionParts {
  return {
    ...(sessionReadOnly(actions) ? { tag: 'read-only' as const } : {}),
    purpose: pairsPurpose(actions.map((action) => TEXTS.pairs[action])),
    ...(actions.includes('leftover_list')
      ? { notes: [ownNote(SCRIPT_NOTE_TEXTS.leftoverLogoffMark)] }
      : {}),
  };
}

/** `HandlerSession`'s definition with `actions`: its schema built by the contract. */
export function handlerSessionDefinition(actions: readonly SessionAction[]) {
  return {
    description: toolDescription(handlerSessionParts(actions)),
    inputSchema: contractSchema(SESSION_CONTRACT, actions),
    members: actions,
  };
}

/** `HandlerSession`'s tool definition with `actions` served. */
export function handlerSessionTool(actions: readonly SessionAction[]) {
  return { name: HANDLER_SESSION, ...handlerSessionDefinition(actions) };
}

/** Whether `value` is one of {@link SESSION_ACTIONS}. */
export function isSessionAction(value: string): value is SessionAction {
  return SESSION_ACTIONS.some((action) => action === value);
}

/** `HandlerSession`'s arguments, each field given or absent. */
export interface HandlerSessionArgs {
  readonly action: string;
  readonly handle?: string | undefined;
}

export async function handleHandlerSession(
  context: HandlerContext,
  args: HandlerSessionArgs,
) {
  switch (args.action) {
    case 'leftover_list':
      return answerLeftoverList(context);
    case 'leftover_logoff': {
      // Required by the schema for leftover_logoff (SC12).
      const handle = args.handle;
      if (handle === undefined) {
        throw new Error('handle is required for leftover_logoff');
      }
      return answerLeftoverLogoff(context, handle);
    }
    case 'open':
      return openLongSession(context);
    case 'close':
      return closeLongSession(context);
    default:
      throw new Error(`HandlerSession: no action ${args.action}`);
  }
}
