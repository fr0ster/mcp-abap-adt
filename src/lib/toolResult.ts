import type { CallAnswer } from '../embeddable/admission/admitAndExecute';
import type { AnswerValue, JsonObject } from './json';
import type { ScriptTaskMeta } from './protocol/modern';
import { return_error } from './utils';

/**
 * Shape a handler returns. `content` items may carry a custom `json` type that
 * the MCP SDK does not know about.
 */
export interface ToolContentItem {
  type?: string;
  json?: AnswerValue;
  text?: string;
}

export interface ToolResultLike {
  structuredContent?: JsonObject;
  isError?: boolean;
  content?: ToolContentItem[];
  /** A run started as a task: the marker the host's shim reads (`SCRIPT_TASK_MARKER`). */
  _meta?: ScriptTaskMeta;
}

/**
 * Normalizes handler content into what the MCP SDK accepts: `json` items are
 * serialized to text, everything else is coerced to a text item.
 *
 * Used by both registration paths (BaseMcpServer and BaseHandlerGroup) so they
 * cannot drift apart. The `!== undefined` test is deliberate: an item with
 * `text: ''` must normalize to an empty string, not to a stringified object.
 */
export function normalizeToolContent(
  result: ToolResultLike,
): { type: 'text'; text: string }[] {
  return (result.content ?? []).map((item) => {
    if (item.type === 'json' && item.json !== undefined) {
      return { type: 'text' as const, text: JSON.stringify(item.json) };
    }
    return {
      type: 'text' as const,
      text: item.text !== undefined ? String(item.text) : String(item || ''),
    };
  });
}

/** Whether a handler's answer says it failed: its `isError`. */
export function isErrorResult(result: ToolResultLike): boolean {
  return result.isError === true;
}

/**
 * The plain registration's conversion of a settled handler call: a result
 * through `normalizeToolContent` with its `isError` kept; a rejection
 * through `return_error`. One function for `registerOnServer` and the
 * exporter's run context, so the two cannot drift. A result's `_meta` (a
 * task's marker) is kept as it is.
 */
export function plainToolAnswer(
  settled: { result: ToolResultLike } | { thrown: unknown },
): CallAnswer {
  if ('thrown' in settled) return return_error(settled.thrown);
  const result = settled.result;
  return {
    content: normalizeToolContent(result),
    ...(result.isError ? { isError: true as const } : {}),
    ...(result.structuredContent === undefined
      ? {}
      : { structuredContent: result.structuredContent }),
    ...(result._meta === undefined ? {} : { _meta: result._meta }),
  };
}

/** Final MCP delivery only; direct and scripted calls keep both channels. */
export function mcpToolAnswer(
  answer: CallAnswer,
  structuredContent: boolean,
): CallAnswer {
  if (structuredContent) return answer;
  const { structuredContent: _structured, ...legacy } = answer;
  return legacy;
}
