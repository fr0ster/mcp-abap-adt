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
import { COMPACT_STATE_HANDLE_WORDS } from '../ownFields';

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
 * requires, and its own fields: the leftover session's `handle` (SC11) and
 * the long session's `state_handle` in the host's words (a shared-name
 * exception, `SHARED_EXCEPTIONS`), declared by the group so the host's
 * declaration (`withStateHandle`) leaves the schema as it is.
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
    state_handle: { schema: z.string(), text: COMPACT_STATE_HANDLE_WORDS },
  },
  shared: {},
  fields: {
    leftover_list: { takes: [], needs: [] },
    leftover_logoff: { takes: ['handle'], needs: ['handle'] },
    open: { takes: ['state_handle'], needs: [] },
    close: { takes: ['state_handle'], needs: [] },
  },
  actionText: (open) =>
    open.map((action) => TEXTS.action_words[action]).join(' '),
});

/**
 * `HandlerSession`'s description parts with `actions`: each action by its
 * function, the logoff mark explained where the list is served. Tagged
 * read-only: no action changes a development object (a logoff ends a
 * session at SAP, which frees its locks), as an ordered tool is tagged
 * (`ORDERED_TOOLS`).
 */
export function handlerSessionParts(
  actions: readonly SessionAction[],
): DescriptionParts {
  return {
    tag: 'read-only',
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
