/**
 * The shared sentences a tool's description ends with, each a typed note —
 * the words of `withLongToolAdvice` and `withBatchSentence`, unchanged.
 */

import { batchSentence, envelopeSentence } from '../batch/sentence';
import { LONG_TOOL_ADVICE } from '../longTools';

/** Only this module mints a note. */
const minted: unique symbol = Symbol('note');

/** A shared sentence of a description; only this module's factories make one — nominal. */
export class Note {
  readonly #note = true;

  constructor(
    token: typeof minted,
    readonly text: string,
  ) {
    void token;
    void this.#note;
  }
}

/** A tool that runs on an ABAP session of its own, answered by a run handle. */
export const longRunning: Note = new Note(minted, LONG_TOOL_ADVICE);

/** A tool that works under a lock a server instance holds: its state handle goes with every call. */
export const underLock: Note = new Note(
  minted,
  "Over Streamable HTTP it runs under the lock's state_handle: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header).",
);

/** HandlerLock's lock: the state handle a lock with a lock handle answers. */
export const lockAnswersStateHandle: Note = new Note(
  minted,
  'Over Streamable HTTP a lock that gives a non-empty lock_handle gives a state_handle too: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header).',
);

/** HandlerLock's unlock: it runs under the state handle the lock gave. */
export const unlockUnderLock: Note = new Note(
  minted,
  'Over Streamable HTTP an unlock runs under the state_handle the lock gave: send it as the state_handle argument (or in the x-mcp-state-handle header).',
);

/** A tool that answers a state handle every later call of its state carries. */
export const stateHandleAnswered: Note = new Note(
  minted,
  'Over Streamable HTTP the state_handle it gives goes with every later call: send it as the state_handle argument of every call (or in the x-mcp-state-handle header).',
);

/** GetClass: the local includes of a class have reads of their own. */
export const classLocalIncludes: Note = new Note(
  minted,
  'The local definitions, local types and implementations, local macros and local test classes of the class have read tools of their own.',
);

/** GetObjectOutline: its two views. */
export const outlineViews: Note = new Note(
  minted,
  'With a view: the kinds of its elements with their counts, or every element with its address and the interface of each piece, for reading a source in parts.',
);

/** GetSourcePart: how its elements are named and what it answers. */
export const sourcePartTargets: Note = new Note(
  minted,
  "Each element is named by its address or ref from the outline's parts view; each comes with its text as SAP holds it, where it stands in its include and the include's hash.",
);

/** UpdateSourcePart: where its base comes from, and what a changed source means. */
export const sourcePartUpdate: Note = new Note(
  minted,
  "The include and source_hash come from the read of the part at its default version, the active one; version inactive changes one's own unactivated change, its base the source_hash this tool gave; source_changed means the source changed since it was read: read the part again.",
);

/**
 * RunScript: how the program calls a tool, and which tools of the session
 * it cannot call (spec §8, §6.2): the session-bound ones, the background-run
 * tools and the script tools.
 */
export const scriptCallableTools: Note = new Note(
  minted,
  'In the program, mcp.call(name, args) calls a tool and resolves to its result; every tool of the session is callable but the session-bound ones (long and leftover sessions, batch mode, recorded reads, the debugger), the background-run tools and the script tools.',
);

/** Whether and how `tool` runs in batch mode. */
export function batchable(tool: string): Note {
  return new Note(minted, batchSentence(tool));
}

/** Whether and how `tool` is recorded into a read envelope: its note, or none for a tool no core entry admits. */
export function envelopable(tool: string): Note | undefined {
  const sentence = envelopeSentence(tool);
  return sentence === undefined ? undefined : new Note(minted, sentence);
}
