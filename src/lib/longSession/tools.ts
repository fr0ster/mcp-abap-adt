/**
 * What the session tools do (#308, spec §2), shared by the full sets'
 * `SessionOpen` and the compact sets' `HandlerSession`: each reaches the
 * instance's long session through its call's context (`longSession`), and
 * without one answers `long_session_unavailable`. Served only on the
 * Streamable HTTP binaries, whose host gives every instance its part.
 *
 * - open: marks the instance's long session open — the instance then holds
 *   state, so the pool keeps it — and answers the instance's state handle.
 *   On an instance that already holds state (the call carried its handle),
 *   or a session already open, the same handle. On an instance whose state
 *   is ending (the idle bound's or a stop's cleanup running), `state is not
 *   available`: an ending handle is never reopened. Nothing is sent and no
 *   connection taken.
 * - close: refused `long_session_locked` while a lock is held in the
 *   session — the instance's own or a running script run's (the system was
 *   changed under it): the answer lists each locked object, type and name,
 *   with its `lock_handle` (the session's own lock, to unlock) or the `run`
 *   whose script holds it (released when that run finishes or is stopped);
 *   nothing is stopped. Otherwise, on the instance the call's handle reached,
 *   asks for its close and answers that the session is closed, naming what
 *   the instance held (a batch, a debug session; `locks` is always 0, kept
 *   for the answer's shape). The close stops every script run of the session
 *   (`stopped_by: 'session_closed'`) and drops its tasks' routes: a task of
 *   the closed session answers not found. The close itself is the host's, once
 *   this answer is written: the pool takes the instance out of its index and
 *   runs the instance close (`closeInstance`) — every connection it owns
 *   logged off, which releases the locks; an open batch dropped with
 *   nothing sent. A call that reached an instance holding nothing (no
 *   handle) answers `state is not available`, as the pool answers an
 *   unknown handle.
 */
import type { HandlerContext } from '../../handlers/interfaces';
import type { McpResult } from '../answer';
import {
  LONG_SESSION_LOCKED_WORDS,
  ServerRefusal,
} from '../auth/serverRefusal';
import type { HeldLockEntry } from '../state/heldLocks';
import { STATE_UNAVAILABLE_WORDS } from '../state/InstanceState';
import type { SessionHolding, SessionLocks } from '../state/longSession';

/** Open: the long session marked open; answers `{ state_handle }`. */
export async function openLongSession(
  context: HandlerContext,
): Promise<McpResult> {
  const session = context.longSession;
  const state = context.state;
  if (session === undefined || state === undefined) {
    throw new ServerRefusal('long_session_unavailable');
  }
  // An ending state's handle is never taken up again: a new session is
  // opened without a handle and gets a new one.
  if (state.ending()) {
    return {
      isError: true,
      content: [{ type: 'text', text: STATE_UNAVAILABLE_WORDS }],
    };
  }
  session.open();
  return {
    isError: false,
    content: [
      {
        type: 'text',
        text: JSON.stringify(openedSession(state.handle)),
      },
    ],
  };
}

/** Close: the instance's close asked; answers `{ closed, held }`. */
export async function closeLongSession(
  context: HandlerContext,
): Promise<McpResult> {
  const session = context.longSession;
  const state = context.state;
  if (session === undefined || state === undefined) {
    throw new ServerRefusal('long_session_unavailable');
  }
  // A call without a handle reached a new instance: nothing to close.
  if (!state.holdsState()) {
    return {
      isError: true,
      content: [{ type: 'text', text: STATE_UNAVAILABLE_WORDS }],
    };
  }
  // A lock held in the session — the instance's own or a running script
  // run's: the system was changed under it, so the close is refused and
  // nothing is stopped (owner, 2026-12-15 and 2026-12-16).
  const locked = lockedObjects(session.heldLocks());
  if (locked.length > 0) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error: 'long_session_locked',
            message: LONG_SESSION_LOCKED_WORDS,
            locks: locked,
          }),
        },
      ],
    };
  }
  const held = session.close();
  return {
    isError: false,
    content: [
      {
        type: 'text',
        text: JSON.stringify(closedSession(held)),
      },
    ],
  };
}

/**
 * One locked object of a refused close: its type and name where the tool
 * that took the lock named them, and either its `lock_handle` (the
 * session's own lock, to unlock) or the `run` whose script holds it
 * (released when that run finishes or is stopped).
 */
export type LockedObjectEntry =
  | {
      readonly object_type?: string;
      readonly object_name?: string;
      readonly function_group_name?: string;
      readonly lock_handle: string;
    }
  | {
      readonly object_type?: string;
      readonly object_name?: string;
      readonly function_group_name?: string;
      readonly run: string;
    }
  | { readonly run: string; readonly in_flight: true };

/** The locked objects of a session, its own first, then each run's. */
export function lockedObjects(locks: SessionLocks): LockedObjectEntry[] {
  const named = (entry: HeldLockEntry) =>
    entry.object === undefined
      ? {}
      : {
          object_type: entry.object.object_type,
          object_name: entry.object.object_name,
          ...(entry.object.function_group_name !== undefined && {
            function_group_name: entry.object.function_group_name,
          }),
        };
  return [
    ...locks.own.map((entry) => ({
      ...named(entry),
      lock_handle: entry.lock_handle,
    })),
    ...locks.runs.flatMap(({ run, locks: held, inFlight }) => [
      ...held.map((entry) => ({ ...named(entry), run })),
      // A lock call still in flight: its object is locked once it answers.
      ...Array.from({ length: inFlight }, () => ({ run, in_flight: true })),
    ]),
  ];
}

/** What an open answers: the state handle every call of the session carries. */
export function openedSession(stateHandle: string) {
  return { state_handle: stateHandle };
}

/** What a close answers: the session closed, and what the instance held. */
export function closedSession(held: SessionHolding) {
  return { closed: true, held };
}
