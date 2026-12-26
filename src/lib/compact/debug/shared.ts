import type { McpResult } from '../../answer';
import type { DebugExtra, OutOfFlowContext } from '../../debugger/access';
import {
  type DebuggerInstance,
  type DebugView,
  debugAnswer,
  type OnceIdentity,
  requireDebugger,
} from '../../debugger/index';
import type { DetailArgs } from '../../strategies/detail';
import { requiredForWords } from '../sharedFields';

/**
 * The compact debugger, `HandlerDebug`, covering ABAP and AMDP: every call is
 * one `AbapDebugger` / `AmdpDebugger` request, chosen by its `action`.
 */
export type DebugKind = 'abap' | 'amdp';

/** A call of one kind is refused while the instance holds the other. */
export function refuseOtherKind(
  context: OutOfFlowContext,
  wanted: DebugKind,
): void {
  const held = context.debugger?.();
  if (!held) return;
  const other = wanted === 'abap' ? held.amdp : held.abap;
  if (other.holdsState()) {
    throw new Error(
      `a ${wanted === 'abap' ? 'amdp' : 'abap'} debug session is already open on this server; HandlerDebug action end, with its state_handle, ends it`,
    );
  }
}

/**
 * The instance's debugger for this call — in a script's call its run's own,
 * with the run's state. `opens`: the tool may open the debug state — without
 * a handle while the debugger holds none; a handle given is checked as on
 * every other call.
 */
export function debuggerFor(
  context: OutOfFlowContext,
  args: { state_handle?: string | undefined },
  kind: DebugKind,
  opens: boolean,
): DebuggerInstance {
  let d: DebuggerInstance;
  if (args.state_handle === undefined && opens) {
    // The debugger's own state, not the instance's: a long session holds
    // state too (Streamable HTTP), and a call in it carrying its handle in
    // the header opens the debug state here.
    if (context.debugger?.().holdsState())
      throw new Error(
        'state_handle: this server holds a debug state; the call takes its handle, and HandlerDebug action end ends that state',
      );
    d = requireDebugger(context, args, { create: kind });
  } else {
    d = requireDebugger(
      context,
      { state_handle: args.state_handle ?? '' },
      'use',
    );
  }
  refuseOtherKind(context, kind);
  return d;
}

/** The identity a call states. */
export function identityOf(args: {
  request_user?: string | undefined;
  debugging_mode?: 'user' | 'terminal' | undefined;
}): OnceIdentity {
  if (args.request_user !== undefined && !args.request_user.trim())
    throw new Error('request_user is empty');
  return {
    ...(args.request_user !== undefined
      ? { requestUser: args.request_user.trim() }
      : {}),
    ...(args.debugging_mode ? { debuggingMode: args.debugging_mode } : {}),
  };
}

/** The handle while the state holds something, and the ABAP identity once fixed. */
function heldExtra(context: OutOfFlowContext): DebugExtra {
  if (!context.state?.holdsState()) return {};
  const identity = context.debugger?.().abap.currentIdentity();
  return {
    state_handle: context.state.handle,
    ...(identity
      ? {
          terminal_id: identity.terminalId,
          ide_id: identity.ideId,
          debugging_mode: identity.debuggingMode,
          ...(identity.debuggingMode === 'user'
            ? { request_user: identity.requestUser }
            : {}),
        }
      : {}),
  };
}

/**
 * A field `action` requires (the schema refused its absence in SC12's
 * words), narrowed; a blank string is refused in the same words.
 */
export function needed<T>(
  value: T | undefined,
  field: string,
  action: string,
): T {
  if (value === undefined || (typeof value === 'string' && !value.trim()))
    throw new Error(requiredForWords(field, action));
  return value;
}

/**
 * One call: the debugger chosen (and the state opened where the tool may),
 * the one request, the answer with the handle. Whatever is refused before the
 * request, or failed, is the tool error.
 */
export function onceAnswer<T, P = T>(
  context: OutOfFlowContext,
  args: { state_handle?: string | undefined } & DetailArgs,
  kind: DebugKind,
  opens: boolean,
  work: (d: DebuggerInstance) => Promise<DebugView<T>>,
  terse?: (v: T) => P,
): Promise<McpResult> {
  const run = async () => work(debuggerFor(context, args, kind, opens));
  const extra = () => heldExtra(context);
  return terse === undefined
    ? debugAnswer(
        args,
        run,
        (v) => v,
        (v) => v,
        extra,
        extra,
      )
    : debugAnswer(args, run, terse, (v) => v, extra, extra);
}

/** An action the kind does not take, refused before any request. */
export function refuseAction(
  kind: DebugKind,
  action: string,
  takes: readonly string[],
): never {
  throw new Error(
    `action: kind ${kind} takes ${takes.join(', ')}; ${action} is outside them`,
  );
}

/**
 * The end of the debug state, whatever kind it holds: the handle is checked,
 * the connections the state opened are logged off, and the handle ends once
 * nothing is held.
 */
export function endAnswer(
  context: OutOfFlowContext,
  args: { state_handle?: string | undefined } & DetailArgs,
): Promise<McpResult> {
  return debugAnswer(
    args,
    async () => {
      const d = requireDebugger(
        context,
        { state_handle: args.state_handle ?? '' },
        'use',
      );
      context.state?.endWhenEmpty();
      return d.endOnce();
    },
    (v) => v,
    (v) => v,
    () => heldExtra(context),
    () => heldExtra(context),
  );
}
