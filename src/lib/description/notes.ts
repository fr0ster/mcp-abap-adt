/**
 * The shared sentences a tool's description ends with, each a typed note —
 * the words of `withLongToolAdvice`, unchanged.
 */

import { envelopeSentence } from '../batch/sentence';
import { LONG_TOOL_ADVICE } from '../longTools';
import type { ToolFields } from '../schemaFields';
import { ELEMENT_TYPES } from '../sourceParts/elementTypes';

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

/**
 * A note in a tool family's own words (compact's text table,
 * `src/lib/compact/fieldTexts.ts`): a sentence of the description like any
 * other, with no kind of its own.
 */
export function ownNote(text: string): Note {
  return new Note(minted, text);
}

/** A tool that runs on an ABAP session of its own, answered by a run handle. */
export const longRunning: Note = new Note(minted, LONG_TOOL_ADVICE);

/** HandlerTest's ATC status read: it is read in the call (the ATC run itself is HandlerRun's). */
export const atcRunInCall: Note = new Note(
  minted,
  "An ATC run's status is read in the call, on the instance's connection.",
);

/**
 * GetATCResult and HandlerTest atc_result: what a stored result's findings
 * are (#497) — read after the run, possibly fixed since, placed by message
 * and statement.
 */
export const atcStoredResult: Note = new Note(
  minted,
  "Read a result only after its run has finished. The findings carry SAP's long texts where the worklist the result is loaded into holds them (SAP keeps that worklist seven days); otherwise the answer says first that the texts are short, and why. A finding can already be fixed. Place a finding by its message and statement: its position can be that of a later run (seen on another release).",
);

/** A tool that works under a lock a server instance holds: its state handle goes with every call. */
export const underLock: Note = new Note(
  minted,
  "Over Streamable HTTP it runs under the lock's state_handle: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header).",
);

/** HandlerWrite lock's lock: the state handle a lock with a lock handle answers. */
export const lockAnswersStateHandle: Note = new Note(
  minted,
  'Over Streamable HTTP a lock is taken inside a long session, and a lock that gives a non-empty lock_handle gives the state_handle of that session: send it as the state_handle argument of every call under the lock, the lock itself included (or in the x-mcp-state-handle header).',
);

/** HandlerWrite lock's unlock: it runs under the state handle the lock gave. */
export const unlockUnderLock: Note = new Note(
  minted,
  'Over Streamable HTTP an unlock runs under the state_handle the lock gave: send it as the state_handle argument (or in the x-mcp-state-handle header).',
);

/** A tool that answers a state handle every later call of its state carries. */
export const stateHandleAnswered: Note = new Note(
  minted,
  'Over Streamable HTTP it runs inside a long session, and the state_handle it gives (the state_handle of that session) goes with every later call: send it as the state_handle argument of every call (or in the x-mcp-state-handle header).',
);

/** `stateHandleAnswered` as a script has it: what the call begins is its session key's. */
export const sessionKeyHeld: Note = new Note(
  minted,
  "It is the state of one session key: make every later call of it with the same { session: n } of mcp.call; calls on the run's other keys are not recorded.",
);

/**
 * ListResources: the listing is one answer, and descriptions have no bound
 * of their own; the transport frame is the ceiling (owner, 2026-12-12).
 */
export const resourceListingFrame: Note = new Note(
  minted,
  'Very large resource descriptions can make the answer exceed one transport frame, about 9 MiB on stdio; keep descriptions short.',
);

/** GetClass: the local includes of a class have reads of their own. */
export const classLocalIncludes: Note = new Note(
  minted,
  'The local definitions, local types and implementations, local macros and local test classes of the class have read tools of their own.',
);

/** GetEnhancements: what an entry says beside the source (2026-12-20). */
export const enhancementAnchors: Note = new Note(
  minted,
  'A source code plug-in comes with its enhancement option, its mode and its position.',
);

/** GetEnhancements: which source of a host its answer covers (measured on premise, 2026-12-19). */
export const enhancementHosts: Note = new Note(
  minted,
  'A program or function group lists those of its main source; an include and a function module have their own. The include of a module is named L, the name of the group, U and the number of the module.',
);

/** GetEnhancementImpl: what the metadata of an implementation holds (ADT's documents, on premise, 2026-12-20). */
export const enhancementMetadata: Note = new Note(
  minted,
  'The metadata names the objects the implementation uses or enhances, each with its usage, and each implementation of a BAdI with its BAdI definition, its implementing class and whether it is active.',
);

/**
 * SearchSource and HandlerSearch's search_source: the scan reads every source
 * of the packages it is given (bench, 2026-12-21: 10–27 s a call over standard
 * packages, the same answer reached by where-used and reads alone).
 */
export const searchSourceCost: Note = new Note(
  minted,
  "The source search reads every source of the packages it is given, seconds per package and longer for a wide mask such as /FTI/*; where-used, an object's outline or a read of a known object come first.",
);

/** GetProgram: the includes of a program have a read of their own (bench 2026-12-17). */
export const programIncludes: Note = new Note(
  minted,
  'Each include of the program is an object of its own, with a read tool of its own.',
);

/**
 * GetObjectOutline: the smallest read first (owner, 2026-12-16) — kinds or
 * the default outline, then parts narrowed by the filters; a view answers
 * terse at every detail, and medium on the default outline is its full
 * answer (`detailOf`).
 */
export const outlineViews: Note = new Note(
  minted,
  'View "kinds" counts the elements by type and include, the smallest view; view "parts" gives the elements of the types chosen with their interfaces and addresses, narrowed by element_types, element_name and parent. Detail shapes the default outline alone.',
);

/** GetSourcePart: where to obtain its targets. */
export const sourcePartTargets: Note = new Note(
  minted,
  `An address is the element's type and name: a form ${ELEMENT_TYPES.programForm} (${ELEMENT_TYPES.functionGroupForm} in a function group), an event ${ELEMENT_TYPES.programEvent}, a dialog module ${ELEMENT_TYPES.programDialogModule}, a local class PROG/PL and its method PROG/PLM, a class method ${ELEMENT_TYPES.classMethod}, an interface method ${ELEMENT_TYPES.interfaceMethod}, a function module FUGR/FF; include, scope, side and occurrence single out one of several elements of one name, as the outline parts view shows them, or its ref does. An event handler that crosses an include is read through its includes, in reading order, when the call reads the active version of a whole element.`,
);

/** UpdateSourcePart: where its base comes from, and what a changed source means. */
export const sourcePartUpdate: Note = new Note(
  minted,
  "Copy include, source_hash and include-relative first_line/last_line from the source-part read; for inactive use the last update's hash; reread on source_changed. A diff holds the bare code: the read's numbers are left out.",
);

/**
 * HandlerWrite's update with `part` `edits`: where the numbers and the hash
 * come from. The object's own source is the default; a class's local part
 * and an include of a program or a function group are named by the fields
 * that name them, not by the read's link.
 */
export const editsUpdate: Note = new Note(
  minted,
  "With part edits, send the source_hash and the first_line/last_line the source-part read gave; for inactive use the last update's hash; reread on source_changed. A diff holds the bare code: the read's numbers are left out.",
);

/**
 * RunScript: how the program calls a tool, and which tools of the session
 * it cannot call (spec §8, §6.2): the session-bound ones, the debugger
 * batch, the background-run tools and the script tools but the wait-mode
 * run of one script, which a script may start down to the nesting depth.
 */
export const scriptCallableTools: Note = new Note(
  minted,
  "In the program, mcp.call(name, args) calls a tool and resolves to its result: where structuredContent.answer.data is there, read it, as the text in content may name the same things otherwise; every tool of the session is callable but the session-bound ones (long and leftover sessions, the debugger batch), the background-run tools and the script tools, except that the program may start a script and wait for it, down to the server's nesting depth.",
);

/**
 * RunScript: a program that may run again is saved once as a resource and
 * run by its uri, not sent through the context again (#455).
 */
export const scriptSavedRun: Note = new Note(
  minted,
  'Where the resource tools are available, a program that may run again is better saved once as a script and run by its uri as script_uri than sent again through the context; args carry what changes between runs.',
);

/**
 * RunScript and RunScripts: a long read is one waiting call, the client's
 * per-tool time limit bounds it, and larger work is split into runs that
 * each fit (owner, 2026-12-15, measured on the bench).
 */
export const scriptLongRun: Note = new Note(
  minted,
  "A call that waits ends with the run. The client's per-tool time limit bounds that wait, and a call cut by it stops its run; work larger than that limit is split into runs (by root, package or objects) that each fit.",
);

/**
 * RunScript, RunScripts and GetScriptRun: a large answer arrives as a
 * summary and session resources (script answer handler, 2026-12-23).
 */
export const scriptLargeAnswer: Note = new Note(
  minted,
  "A result above the server's size limit comes as data_stored (the uris of session resources, plus its summary when the script answered one); where storing fails it comes whole, with a warning.",
);

/**
 * ListLeftoverSessions and HandlerSession leftover_list: a session whose
 * logoff its ended process wrote, its answer unseen, is marked (owner,
 * 2026-12-16; task 14b).
 */
export const leftoverLogoffMark: Note = new Note(
  minted,
  "Each session's logoff is written-unanswered when its ended process wrote the logoff before SAP's answer arrived, so SAP has very probably ended it, and unwritten otherwise.",
);

/**
 * RunScript: how many SAP sessions a run has on this server and how a
 * call names one — the owner's bound, stated per server.
 */
export function scriptParallelCalls(bound: number): Note {
  const note = new Note(
    minted,
    `Runs up to ${bound} SAP sessions at once: the third argument of mcp.call, an object whose session is n from 0 to ${bound - 1}, runs a call on its own SAP session n; calls on one session run in order; calls that omit session run on session 0.`,
  );
  boundNotes.add(note);
  return note;
}

/** The notes `scriptParallelCalls` minted, whatever their bound. */
const boundNotes = new WeakSet<Note>();

/** Whether `note` is a bound note (`scriptParallelCalls`), whatever its bound. */
export function isScriptParallelCalls(note: Note): boolean {
  return boundNotes.has(note);
}

/**
 * RunScripts: how many of the call's scripts run at once — the owner's
 * bound of one call, stated per server — and what the call's scripts are
 * not (no place of the session's runs, no handle).
 */
export function scriptRunsParallel(bound: number): Note {
  const note = new Note(
    minted,
    `At most ${bound} run at once; the rest wait in order and start as these end. They run outside the session's runs and its limit, and only the call's result reports them.`,
  );
  callBoundNotes.add(note);
  return note;
}

/** The notes `scriptRunsParallel` minted, whatever their bound. */
const callBoundNotes = new WeakSet<Note>();

/** Whether `note` is a call's bound note (`scriptRunsParallel`), whatever its bound. */
export function isScriptRunsParallel(note: Note): boolean {
  return callBoundNotes.has(note);
}

/** Whether and how `tool` is recorded into a read envelope, in the values `fields` offers: its note, or none for a tool no core entry admits. */
export function envelopable(
  tool: string,
  fields?: ToolFields,
): Note | undefined {
  const sentence = envelopeSentence(tool, fields);
  return sentence === undefined ? undefined : new Note(minted, sentence);
}
