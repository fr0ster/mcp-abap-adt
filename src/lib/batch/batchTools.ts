import type { ToolArgs } from '../handlers/interfaces.js';
import type { BatchKind } from './InstanceBatch';

/**
 * The batch tools: served while a batch is open, never recorded. Every other
 * tool, while a batch is open, is recorded when the open batch admits it, and
 * refused otherwise — but compact `HandlerDebug`'s batch actions
 * (`DEBUG_BATCH_CALLS`), which are calls of the batch too.
 */
export const BATCH_TOOLS: readonly string[] = [
  'DebugBatchBegin',
  'DebugBatchEnd',
  'DebugBatchAnswers',
  'HandlerBatch',
];

const LISTED = new Set(BATCH_TOOLS);

/** The tool whose `batch_*` actions are the debugger batch's calls, and those actions. */
const DEBUG_BATCH_TOOL = 'HandlerDebug';
const DEBUG_BATCH_CALLS: ReadonlySet<unknown> = new Set([
  'batch_begin',
  'batch_end',
  'batch_answers',
]);

/** Whether a call of `tool` with `args` is a call of the debugger batch's actions in `HandlerDebug`. */
function debugBatchCall(tool: string, args: ToolArgs | undefined): boolean {
  return (
    tool === DEBUG_BATCH_TOOL &&
    args !== undefined &&
    DEBUG_BATCH_CALLS.has(args.action)
  );
}

/** Whether `tool` (with `args`, where a tool's action decides it) is one of the batch tools. */
export function isBatchTool(tool: string, args?: ToolArgs): boolean {
  return LISTED.has(tool) || debugBatchCall(tool, args);
}

/**
 * The read envelopes' tools (#392, spec §2): served beside an open batch,
 * at once, never recorded — their `envelope_handle` is their own argument.
 */
export const ENVELOPE_TOOLS: readonly string[] = [
  'CreateReadEnvelope',
  'ExecuteReadEnvelope',
  'DiscardReadEnvelope',
  'ListReadEnvelopes',
];

const ENVELOPE_LISTED = new Set(ENVELOPE_TOOLS);

/** Whether `tool` is one of the read envelopes' tools. */
export function isEnvelopeTool(tool: string): boolean {
  return ENVELOPE_LISTED.has(tool);
}

/**
 * The long-session tools (Streamable HTTP, #308 spec §2): served while a
 * batch is open, at once, never recorded — as the batch tools — and the
 * batch stays open.
 */
export const LONG_SESSION_TOOLS: readonly string[] = [
  'SessionOpen',
  'SessionClose',
  'HandlerSession',
];

const SESSION_LISTED = new Set(LONG_SESSION_TOOLS);

/**
 * Whether a call of `tool` with `args` runs beside an open batch — at once,
 * never recorded, its description carrying no batch sentence: a batch tool
 * (`HandlerDebug` by its `batch_*` action) or a long-session tool. Without
 * `args`, by the tool alone.
 */
export function runsBesideBatch(tool: string, args?: ToolArgs): boolean {
  return (
    isBatchTool(tool, args) ||
    SESSION_LISTED.has(tool) ||
    ENVELOPE_LISTED.has(tool)
  );
}

/** What a batch tool's parsed arguments say of the numbers asked. */
export interface NumberArgs {
  readonly number?: number | undefined;
  readonly numbers?: readonly number[] | undefined;
}

/** Whether `args` ask for numbers: `number` or `numbers` given. */
export function asksNumbers(args: NumberArgs): boolean {
  return args.number !== undefined || args.numbers !== undefined;
}

/**
 * Whether a call's arguments, as the SDK hands them before the tool's
 * schema, name `action` `end` and ask for no numbers.
 */
function endAction(args: ToolArgs, end: string): boolean {
  return (
    args.action === end &&
    args.number === undefined &&
    args.numbers === undefined
  );
}

/**
 * Which batch a call of `tool` with `args` ends: the communication batch
 * (`HandlerBatch` with `action: 'end'`), the debugger batch
 * (`DebugBatchEnd`, `HandlerDebug` with `action: 'batch_end'`), or none. Its
 * failure before `execute()` ends that batch (`endBeforeExecute`).
 */
export function endsBatch(tool: string, args: ToolArgs): BatchKind | undefined {
  if (tool === 'DebugBatchEnd') return 'debugger';
  if (tool === 'HandlerBatch' && endAction(args, 'end')) return 'communication';
  if (tool === DEBUG_BATCH_TOOL && endAction(args, 'batch_end'))
    return 'debugger';
  return undefined;
}

/** Whether a call of `tool` with `args` ends the communication batch. */
export function endsCommunicationBatch(tool: string, args: ToolArgs): boolean {
  return endsBatch(tool, args) === 'communication';
}
