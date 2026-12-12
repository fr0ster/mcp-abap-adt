import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { HandlerContext } from '../../handlers/interfaces';
import type { DebuggerInstance } from './DebuggerInstance';
import type { DebuggingMode } from './DebugSession';

/** Only this module reaches the call's own context behind an out-of-flow one. */
const call: unique symbol = Symbol('the call behind an out-of-flow context');

/**
 * A call's context without its connection: what a helper that never reads it
 * takes. `recordedFrom` goes too — a recorded call's own context, a whole
 * `HandlerContext` whose `connection` is the call's.
 */
export type ContextWithoutConnection = Omit<
  HandlerContext,
  'connection' | 'recordedFrom'
>;

/**
 * The context a debugger tool outside the main flow
 * (`DEBUGGER_OWN_CONNECTION_TOOLS`) is handed: the call's context without
 * `connection` and `recordedFrom`. Neither is in its type — reading
 * `context.connection` or `context.recordedFrom` does not compile — and
 * neither is on the object (`outOfFlowContext` leaves them out). The call's
 * own context stays behind a module-private symbol, for this module alone:
 * `requireDebugger` binds the debug sessions to it (or to the context a
 * recorded call came from; they open their own connections from it) and
 * `debugBatchRecorder` hands on the recorder a recorded call is given as its
 * connection. What this does not hold: a definition typed as a plain
 * `ToolDefinition` (its name a `string`) passes `defineTool`'s refusal of
 * a listed name — the shipped definitions are `as const`, their names
 * literals; the registration test checks each listed name is registered
 * out of the flow.
 */
export type OutOfFlowContext = ContextWithoutConnection & {
  readonly [call]: HandlerContext;
};

/** The out-of-flow context of a call: its context, its connection and `recordedFrom` left out. */
export function outOfFlowContext(context: HandlerContext): OutOfFlowContext {
  const { connection, recordedFrom, ...rest } = context;
  void connection;
  void recordedFrom;
  return { ...rest, [call]: context };
}

/**
 * A debugger tool's handler outside the main flow, registered as an ordinary
 * one: each call hands it the out-of-flow context of the call's context.
 */
export function outOfFlowHandler<A, R>(
  handler: (context: OutOfFlowContext, args: A) => Promise<R>,
): (context: HandlerContext, args: A) => Promise<R> {
  return (context, args) => handler(outOfFlowContext(context), args);
}

/**
 * create: a starting tool — nothing of ours refuses it; SAP's answer to a
 * listener of the same user (see `ids.ts`) reaches the model as it is.
 * use: the handle must be this instance's with state held. Either way the
 * sessions are bound to this call's context. In a script's call the state
 * and the debugger are its run's own (`runDebugger`): the handle checked is
 * the run's, and the model's session on the instance is not reached.
 */
export function requireDebugger(
  context: OutOfFlowContext,
  args: { state_handle: string },
  mode: 'use',
): DebuggerInstance;
export function requireDebugger(
  context: OutOfFlowContext,
  args: object,
  mode: { create: 'abap' | 'amdp' },
): DebuggerInstance;
export function requireDebugger(
  context: OutOfFlowContext,
  args: { state_handle?: string | undefined },
  mode: { create: 'abap' | 'amdp' } | 'use',
): DebuggerInstance {
  if (!context.state || !context.debugger) {
    throw new Error('debugging is not served by this server');
  }
  if (mode === 'use') context.state.check(args.state_handle);
  const instance = context.debugger();
  // A recorded call binds its own context, never its recorder.
  const own = context[call];
  const origin = own.recordedFrom ?? own;
  instance.abap.bind(origin);
  instance.amdp.bind(origin);
  return instance;
}

/**
 * The debug state of this call: the one `requireDebugger` admitted the call
 * with; refused in its words where the server serves no debugging.
 */
export function debugState(
  context: ContextWithoutConnection,
): NonNullable<ContextWithoutConnection['state']> {
  if (!context.state) throw new Error('debugging is not served by this server');
  return context.state;
}

/**
 * What a debugger answer states beside its reading (`debugAnswer`'s
 * `extraOf` and `failureExtraOf`): the handle, the SAP ids, the identity in
 * force, each a string; a member left `undefined` is left out of the text.
 */
export type DebugExtra = Readonly<Record<string, string | undefined>>;

/**
 * For a start's error answer: the handle, while the state still holds
 * something (a start that could not undo everything) — the model stops it
 * with this handle. Nothing held: nothing to answer.
 */
export function heldStateHandle(context: ContextWithoutConnection): DebugExtra {
  return context.state?.holdsState()
    ? { state_handle: context.state.handle }
    : {};
}

/** What a start answers beside its state: the handle, the SAP ids, and the identity in force. */
/** What a start answers beside its state. */
export type StartedExtra = {
  readonly state_handle: string;
  readonly terminal_id: string;
  readonly ide_id: string;
  readonly debugging_mode?: DebuggingMode | undefined;
  readonly request_user?: string | undefined;
};

export function startedExtra(context: ContextWithoutConnection): StartedExtra {
  const { debugger: debuggerOf, state } = context;
  if (debuggerOf === undefined || state === undefined) {
    throw new Error('A started debug session has no debugger or state here');
  }
  const abap = debuggerOf().abap;
  const identity = abap.currentIdentity();
  return {
    state_handle: state.handle,
    terminal_id: identity?.terminalId ?? abap.ids.terminalId,
    ide_id: abap.ids.ideId,
    ...(identity ? { debugging_mode: identity.debuggingMode } : {}),
    ...(identity?.debuggingMode === 'user'
      ? { request_user: identity.requestUser }
      : {}),
  };
}

/**
 * The per-call recorder of the debugger batch, when this call is recorded in
 * it: the dispatch hands a recorded call its recorder as the call's
 * connection. `undefined` outside the debugger batch.
 */
export function debugBatchRecorder(
  context: OutOfFlowContext,
): IAbapConnection | undefined {
  return context.batch?.mode() === 'debugger'
    ? context[call].connection
    : undefined;
}

/**
 * After a complete debugger stop: when the debug state holds nothing any
 * more, the kept answers of a debugger batch go with it, so the state's
 * handle ends with the stop. A communication batch's answers stay.
 */
export function endDebugBatchAnswers(context: ContextWithoutConnection): void {
  const held = context.debugger?.();
  if (held === undefined || held.holdsState()) return;
  context.batch?.dropDebuggerAnswers();
}
