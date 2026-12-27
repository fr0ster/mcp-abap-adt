/**
 * The compact tools that change the system, or run code on it.
 *
 * The other half of the capability split described in
 * `CompactReadOnlyHandlersGroup`. Everything here either writes to the repository
 * (`HandlerCreate`, `HandlerUpdate`, `HandlerUpdatePartial`, `HandlerDelete`,
 * `HandlerActivate`,
 * `HandlerTransport`), takes an enqueue (`HandlerLock`, lock and unlock — a
 * lock changes state and blocks other users), or schedules a trace or
 * executes ABAP and leaves traces (`HandlerUnitTestRun`, `HandlerProfile`'s
 * schedule and run — its reads are the read-only half's).
 *
 * A consumer that wants the whole compact surface takes this group beside the
 * read-only one, which is what `CompactHandlersGroup` does and what the compact
 * binaries serve.
 */

import {
  BaseHandlerGroup,
  defineTool,
  type HandlerEntry,
  stateCreatingCalls,
} from '@mcp-abap-adt/lib/handlers';
import {
  TOOL_DEFINITION as HandlerActivate_Tool,
  handleHandlerActivate,
} from './handlers/handleHandlerActivate';
import {
  TOOL_DEFINITION as HandlerCreate_Tool,
  handleHandlerCreate,
} from './handlers/handleHandlerCreate';
import {
  TOOL_DEFINITION as HandlerDelete_Tool,
  handleHandlerDelete,
} from './handlers/handleHandlerDelete';
import {
  TOOL_DEFINITION as HandlerLock_Tool,
  handleHandlerLock,
} from './handlers/handleHandlerLock';
import {
  TOOL_DEFINITION as HandlerProfile_Tool,
  handleHandlerProfileRuns,
} from './handlers/handleHandlerProfileRuns';
import {
  TOOL_DEFINITION as HandlerTransport_Tool,
  handleHandlerTransport,
} from './handlers/handleHandlerTransport';
import {
  TOOL_DEFINITION as HandlerUnitTestRun_Tool,
  handleHandlerUnitTestRun,
} from './handlers/handleHandlerUnitTestRun';
import {
  TOOL_DEFINITION as HandlerUpdate_Tool,
  handleHandlerUpdate,
} from './handlers/handleHandlerUpdate';
import {
  TOOL_DEFINITION as HandlerUpdatePartial_Tool,
  handleHandlerUpdatePartial,
} from './handlers/handleHandlerUpdatePartial';
import {
  deleteHeldLockOf,
  lockHeldLockOf,
  updateHeldLockOf,
} from './handlers/heldLockOf';

/**
 * The entries: each takes the call's context at the call, as the read-only
 * half's do.
 */
export function compactModifyEntries(): HandlerEntry[] {
  return [
    defineTool(HandlerCreate_Tool, handleHandlerCreate),
    {
      ...defineTool(HandlerUpdate_Tool, handleHandlerUpdate),
      heldLockOf: updateHeldLockOf,
    },
    {
      ...defineTool(HandlerUpdatePartial_Tool, handleHandlerUpdatePartial),
      heldLockOf: updateHeldLockOf,
    },
    {
      ...defineTool(HandlerDelete_Tool, handleHandlerDelete),
      heldLockOf: deleteHeldLockOf,
    },
    defineTool(HandlerActivate_Tool, handleHandlerActivate),
    defineTool(HandlerTransport_Tool, handleHandlerTransport),
    {
      ...defineTool(HandlerLock_Tool, handleHandlerLock),
      heldLockOf: lockHeldLockOf,
      // A lock (the default action) outlives the call.
      takesLock: (args) => args.action !== 'unlock',
      // The lock answers its lock_handle to the caller: state of the long
      // session (an unlock releases it, a lock absent its action locks).
      createsState: stateCreatingCalls(
        HandlerLock_Tool,
        'action',
        ['lock'],
        'lock',
      ),
    },
    ...compactRunEntries(),
  ];
}

/**
 * The entries of this half that run code and change no development object:
 * the unit-test run, and `HandlerProfile`'s schedule and class and program run.
 * The set `ro` serves them (writing code is `rw`, running it is `ro`).
 */
export function compactRunEntries(): HandlerEntry[] {
  return [
    defineTool(HandlerUnitTestRun_Tool, handleHandlerUnitTestRun),
    // HandlerProfile's run and schedule; the read-only half states its reads.
    defineTool(HandlerProfile_Tool, handleHandlerProfileRuns),
  ];
}

export class CompactModifyHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactModifyHandlers';

  getHandlers(): HandlerEntry[] {
    return compactModifyEntries();
  }
}
