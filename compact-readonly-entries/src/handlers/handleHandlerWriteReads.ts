/**
 * `HandlerWrite`'s reads (spec §7, SC14): delete_check, validate,
 * binding_types, and an activation run's status and results. Served under
 * `ro`; in the `rw` set they and the write half (`compact-modify`) are one
 * tool. Each action's object is `object_type` + `object_name`, its holder
 * `parent_name`; `routeArgumentsOf` places them where today's route reads
 * them, and the route's own schema checks what the type takes before
 * anything is sent.
 */

import {
  type HandlerWriteArgs,
  handlerWriteToolDefinition,
  routeArgumentsOf,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  type HandlerContext,
  invalidArgumentsWords,
  type ToolArgs,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleGetActivationResults,
  handleGetActivationStatus,
} from '@mcp-abap-adt/lib/handlers/read';
import { return_error } from '@mcp-abap-adt/lib/utils';
import type * as z from 'zod';
import {
  TOOL_DEFINITION as DELETION_CHECK,
  handleHandlerDeletionCheck,
} from './handleHandlerDeletionCheck';
import { handleHandlerServiceBindingListTypes } from './handleHandlerServiceBindingListTypes';
import {
  handleHandlerValidate,
  TOOL_DEFINITION as VALIDATE,
} from './handleHandlerValidate';

export const TOOL_DEFINITION = handlerWriteToolDefinition('reads');

type ReadArgs = HandlerWriteArgs;

/** The words of a refusal before anything is sent. */
const refused = (words: string) => return_error(new Error(words));

/** `args` parsed by today's route schema `schema`, then run by `run`. */
async function routed<S extends z.ZodType, R>(
  schema: S,
  args: ToolArgs,
  run: (parsed: z.output<S>) => Promise<R>,
) {
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    return refused(invalidArgumentsWords('HandlerWrite', parsed.error.issues));
  }
  return run(parsed.data);
}

export async function handleHandlerWriteReads(
  context: HandlerContext,
  args: ReadArgs,
) {
  switch (args.action) {
    case 'delete_check': {
      const route = routeArgumentsOf('delete_check', args);
      if (!route.ok) return refused(route.words);
      return routed(DELETION_CHECK.inputSchema, route.args, (parsed) =>
        handleHandlerDeletionCheck(context, parsed),
      );
    }
    case 'validate': {
      const route = routeArgumentsOf('validate', args);
      if (!route.ok) return refused(route.words);
      return routed(VALIDATE.inputSchema, route.args, (parsed) =>
        handleHandlerValidate(context, parsed),
      );
    }
    case 'binding_types':
      return handleHandlerServiceBindingListTypes(context, {
        response_format: args.response_format,
      });
    case 'activation_status':
      return handleGetActivationStatus(context, {
        run_id: String(args.run_id),
        with_long_polling: args.with_long_polling,
      });
    case 'activation_results':
      return handleGetActivationResults(context, {
        run_id: String(args.run_id),
      });
    default:
      return refused(
        `HandlerWrite: action ${String(args.action)} is not served here; nothing was sent`,
      );
  }
}
