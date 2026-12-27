/**
 * The compact tools that change the system, or run code on it.
 *
 * The other half of the capability split described in
 * `CompactReadOnlyHandlersGroup`. Everything here either writes to the repository
 * (`HandlerWrite`'s create, update, delete and activate, `HandlerTransport`),
 * takes an enqueue (`HandlerWrite` lock and unlock — a lock changes state and
 * blocks other users), or runs code (`HandlerRun`: a class or a report run,
 * a profiler trace scheduled, an ABAP Unit run, an ATC run — what they leave
 * is read through the read-only half's HandlerRead and HandlerTest).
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
  TOOL_DEFINITION as HandlerRun_Tool,
  handleHandlerRun,
} from './handlers/handleHandlerRun';
import {
  TOOL_DEFINITION as HandlerTransport_Tool,
  handleHandlerTransport,
} from './handlers/handleHandlerTransport';
import {
  TOOL_DEFINITION as HandlerWrite_Tool,
  handleHandlerWrite,
  writeHeldLockOf,
} from './handlers/handleHandlerWrite';

/**
 * The entries: each takes the call's context at the call, as the read-only
 * half's do.
 */
export function compactModifyEntries(): HandlerEntry[] {
  return [
    {
      ...defineTool(HandlerWrite_Tool, handleHandlerWrite),
      heldLockOf: writeHeldLockOf,
      // A lock outlives the call.
      takesLock: (args) => args.action === 'lock',
      // The lock answers its lock_handle to the caller: state of the long
      // session (an unlock releases it).
      createsState: stateCreatingCalls(HandlerWrite_Tool, 'action', ['lock']),
    },
    defineTool(HandlerTransport_Tool, handleHandlerTransport),
    ...compactRunEntries(),
  ];
}

/**
 * The entries of this half that run code and change no development object:
 * `HandlerRun`, every run. The set `ro` serves them (writing code is `rw`,
 * running it is `ro`).
 */
export function compactRunEntries(): HandlerEntry[] {
  return [defineTool(HandlerRun_Tool, handleHandlerRun)];
}

export class CompactModifyHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'CompactModifyHandlers';

  getHandlers(): HandlerEntry[] {
    return compactModifyEntries();
  }
}
