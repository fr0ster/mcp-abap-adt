/**
 * The `state_handle` argument a host whose instances last one request each
 * (Streamable HTTP) declares on every tool: the pool routes a call by it, and
 * an LLM — which sets no header — can only send what a schema declares.
 * stdio keeps its instance between calls and declares nothing.
 */
import * as z from 'zod';
import type { ToolArgs } from '../handlers/interfaces.js';

/** The declared argument's description (spec §1). */
export const STATE_HANDLE_ARGUMENT_WORDS =
  'The state_handle SessionOpen (compact HandlerSession open) answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused.';

/**
 * The arguments a tool that does not declare `state_handle` receives: those
 * of the call without it, as the schema's strip gave it before the host
 * declared the argument — it routes the call and reaches no handler.
 */
export function withoutStateHandle(args: ToolArgs): ToolArgs {
  if (!('state_handle' in args)) return args;
  const { state_handle: _routed, ...rest } = args;
  return rest;
}

/**
 * `inputSchema` with an optional string `state_handle` added, described by
 * `words` (the family's own; core's by default). A schema that already
 * declares `state_handle` (the debugger's) is answered as it is, required
 * where it is required.
 */
export function withStateHandle(
  inputSchema: z.ZodObject,
  words: string = STATE_HANDLE_ARGUMENT_WORDS,
): z.ZodObject {
  if (Object.keys(inputSchema.shape).includes('state_handle')) {
    return inputSchema;
  }
  const extended = inputSchema.extend({
    state_handle: z.string().optional().describe(words),
  });
  // What the schema states of its listing (`listedClosed`) holds for this one.
  const stated = inputSchema.meta();
  return stated === undefined ? extended : extended.meta(stated);
}
