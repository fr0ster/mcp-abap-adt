/**
 * The committed decision of which calls create caller-visible state (spec
 * §2.1, `stateCreation.test.ts`), for every tool bound to state — a tool a
 * script may not call because it is bound to a session, a batch, an
 * envelope, the debugger, the background runs or the script runs, and
 * every connectionless tool — and for every tool that declares one. A
 * state-bound tool with no row fails the test: add its row when its entry
 * is added.
 *
 * Beside these, every call that runs in the background creates state,
 * whatever its tool (`callCreatesState`): not a row of its own.
 */
import type { StateCreation } from '../../../lib/handlers/interfaces';

/** The tools some of whose calls create state, with the calls that do. */
export const STATE_CREATING: Readonly<Record<string, StateCreation>> = {
  // Lock acquisition: the lock answers its lock_handle to the caller; an
  // unlock releases it. A call stating no action locks.
  HandlerLock: { argument: 'action', values: ['lock'], absent: 'lock' },
  // Debugger start: every form that begins a debug session.
  DebugStartListener: true,
  DebugTakeOverListener: true,
  AmdpDebugStart: true,
  // The compact debugger's operations that open the debug state when no
  // state_handle is given (its `state_handle` description names them), each
  // on its kind: abap's fix the identity and open the control connection
  // (stopListener too: `onceIdentity`), amdp start opens the AMDP session;
  // amdp breakpoints work on a started session.
  HandlerDebugSession: [
    {
      argument: 'operation',
      values: ['checkListener', 'listen', 'stopListener', 'attach'],
      when: { argument: 'kind', values: ['abap'] },
    },
    {
      argument: 'operation',
      values: ['start'],
      when: { argument: 'kind', values: ['amdp'] },
    },
  ],
  HandlerDebugBreakpoints: {
    argument: 'operation',
    values: ['setBreakpoints', 'syncBreakpoints'],
    when: { argument: 'kind', values: ['abap'] },
  },
  // Batch recording: the instance's batch (and the debugger's) begins.
  DebugBatchBegin: true,
  HandlerDebugBatch: { argument: 'action', values: ['begin'] },
  HandlerBatch: { argument: 'action', values: ['begin'] },
  // Read envelopes.
  CreateReadEnvelope: true,
  // Resources.
  WriteResource: true,
  WriteScript: true,
  // Runs.
  RunScript: true,
  RunScripts: true,
  HandlerScriptRun: true,
  HandlerScriptRuns: true,
};

/**
 * The state-bound tools whose calls create none, each with why: they work
 * on state a call made before, end it, or read it — or they work on no
 * caller-visible state at all.
 */
export const CREATES_NONE: Readonly<Record<string, string>> = {
  // The long session itself: its open is what every state-creating call
  // needs, not state such a call creates (spec §1.2's first row).
  SessionOpen: 'opens the long session',
  SessionClose: 'ends the long session',
  HandlerSession: 'opens or ends the long session',
  // The leftover SAP sessions are the process's, not a caller's state.
  ListLeftoverSessions: "lists the process's leftover SAP sessions",
  LogoffLeftoverSession: "logs off one of the process's leftover SAP sessions",
  HandlerLeftoverSessionList: "lists the process's leftover SAP sessions",
  HandlerLeftoverSessionLogoff:
    "logs off one of the process's leftover SAP sessions",
  // Envelopes, after their creation.
  ExecuteReadEnvelope: 'executes an envelope created before',
  DiscardReadEnvelope: 'discards an envelope created before',
  ListReadEnvelopes: 'lists the envelopes',
  // The debugger, on a debug session begun before (state_handle required).
  AmdpDebugCancel: 'works on a started AMDP session',
  AmdpDebugGetTable: 'works on a started AMDP session',
  AmdpDebugSetBreakpoints: 'works on a started AMDP session',
  AmdpDebugStep: 'works on a started AMDP session',
  AmdpDebugStop: 'ends a started AMDP session',
  AmdpDebugWait: 'works on a started AMDP session',
  DebugCreateMemorySnapshot: 'works on a started debug session',
  DebugCreateWatchpoint: 'works on a started debug session',
  DebugDeleteBreakpoint: 'works on a started debug session',
  DebugDeleteWatchpoint: 'works on a started debug session',
  DebugGetMemorySizes: 'works on a started debug session',
  DebugGetStack: 'works on a started debug session',
  DebugGetVariables: 'works on a started debug session',
  DebugListBreakpoints: 'works on a started debug session',
  DebugListWatchpoints: 'works on a started debug session',
  DebugSetBreakpoints: 'works on a started debug session',
  DebugSetSettings: 'works on a started debug session',
  DebugSetStackPosition: 'works on a started debug session',
  DebugSetVariable: 'works on a started debug session',
  DebugStep: 'works on a started debug session',
  DebugStepToLine: 'works on a started debug session',
  DebugStop: 'ends a started debug session',
  DebugTerminate: 'works on a started debug session',
  DebugWait: 'works on a started debug session',
  HandlerDebugStep: 'works on a started debug session',
  HandlerDebugMaintain: 'works on a started debug session',
  DebugBatchEnd: 'ends the debugger batch begun before',
  DebugBatchAnswers: "reads the debugger batch's kept answers",
  // Runs, after their start.
  StopScript: 'stops a run started before',
  GetScriptRun: 'reads a run started before',
  HandlerScriptStop: 'stops a run started before',
  HandlerScriptGet: 'reads a run started before',
  GetBackgroundRun: 'reads a run started before',
  ListBackgroundRuns: 'lists the runs',
  DiscardBackgroundRun: 'discards a run started before',
  HandlerBackgroundRunGet: 'reads a run started before',
  HandlerBackgroundRunList: 'lists the runs',
  HandlerBackgroundRunDiscard: 'discards a run started before',
  // Resources, read, listed or discarded.
  ReadResource: 'reads a resource written before',
  ListResources: 'lists the resources written before',
  DiscardResource: 'discards a resource written before',
};

/**
 * The debugger tools that take no `state_handle` and begin nothing: a
 * debugger tool without one is otherwise a start (`stateCreation.test.ts`).
 */
export const DEBUGGER_WITHOUT_HANDLE_BEGINS_NOTHING: ReadonlySet<string> =
  new Set(['DebugBatchEnd', 'DebugBatchAnswers']);
