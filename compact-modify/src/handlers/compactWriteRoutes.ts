/**
 * The compact WRITE routes: `object_type` to the handlers that change it.
 *
 * `create`, `update` and `delete`, kept apart from the read routes so that
 * importing the read half cannot reach a write handler. Nothing here is reachable
 * from `compactReadRoutes`, and a test asserts that of the module graph, not of
 * the intention.
 */

import type {
  CompactCrudOperation,
  CompactObjectType,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  type CompactHandler,
  type CompactRouterMap,
  compactCreateParts,
  compactCreateSchema,
  compactDeleteParts,
  compactDeleteSchema,
  compactUpdateParts,
  compactUpdateSchema,
  dispatchCompact,
  isMessageClassType,
  messageMemberArguments,
  toolDescription,
} from '@mcp-abap-adt/lib/compact-shared';
import type {
  HandlerContext,
  ToolArgs,
  ToolDefinition,
  ToolResultLike,
} from '@mcp-abap-adt/lib/handlers';
import { defineTool } from '@mcp-abap-adt/lib/handlers';
import {
  handleCreateMessageClass,
  handleCreateMessageClassMessage,
  handleCreateOnly,
  handleDeleteMessageClass,
  handleDeleteMessageClassMessage,
  handleDeleteOnly,
  handleUpdateMessageClass,
  handleUpdateMessageClassMessage,
  handleUpdateUnderLock,
  WRITE_DEFINITIONS,
  withCriticalSection,
} from '@mcp-abap-adt/lib/handlers/write';
import { return_error } from '@mcp-abap-adt/lib/utils';
import type * as z from 'zod';

/*
 * Each route parses its arguments with the compact schema it serves: a
 * wrong-typed argument is refused with the schema's words, and a key the
 * schema does not declare is dropped (spec §3).
 */

/**
 * The create of every type: its create request alone, one `POST`
 * (`handleCreateOnly`, spec §4.6) — UNIT_TEST and CDS_UNIT_TEST, whose create
 * is a chain, refused there before anything is sent.
 */
const create: CompactHandler = defineTool(
  {
    name: 'HandlerCreate',
    // The route is the tool's own call: it carries the tool's description.
    description: toolDescription(compactCreateParts('onprem')),
    inputSchema: compactCreateSchema,
  },
  handleCreateOnly,
).call;

/**
 * The update of every type: its one write under the caller's `lock_handle`
 * (`handleUpdateUnderLock`, spec §4.6).
 */
const update: CompactHandler = defineTool(
  {
    name: 'HandlerUpdate',
    description: toolDescription(compactUpdateParts('onprem')),
    inputSchema: compactUpdateSchema,
  },
  handleUpdateUnderLock,
).call;

/**
 * The delete of every type: one request (`handleDeleteOnly`, spec §4.6) — the
 * deletion request alone, or for a class include and the unit tests the
 * include written empty under the caller's `lock_handle`.
 */
const remove: CompactHandler = defineTool(
  {
    name: 'HandlerDelete',
    description: toolDescription(compactDeleteParts('onprem')),
    inputSchema: compactDeleteSchema,
  },
  handleDeleteOnly,
).call;

const D = WRITE_DEFINITIONS;

/**
 * A message class's or a message's write: its core tool's, the same requests
 * and answer — the locks and the deletion check it needs are its own. It is
 * handed only what it takes; anything else given is refused by name.
 */
function ofMessages<S extends z.ZodObject, R extends ToolResultLike>(
  definition: ToolDefinition<S>,
  handler: (context: HandlerContext, args: z.output<S>) => Promise<R>,
): CompactHandler {
  const entry = defineTool(definition, handler);
  const taken = Object.keys(definition.inputSchema.shape);
  // Uninterruptible for the whole call, as core's Create/Update/Delete tools.
  const inSection = (context: HandlerContext, args: ToolArgs) =>
    withCriticalSection(entry.call, () => context.connection)(context, args);
  return async (context, { object_type, ...args }) => {
    const given = messageMemberArguments(String(object_type), args, taken);
    return given.ok
      ? inSection(context, given.args)
      : return_error(new Error(given.refusal));
  };
}

export const compactWriteRouterMap: CompactRouterMap = {
  ENHANCEMENT_IMPLEMENTATION: {},
  ENHANCEMENT_SPOT: {},
  FORM: {},
  STYLE: {},
  STANDARD_TEXT: {},
  LONG_TEXT: {},
  APPLICATION_LOG: {},
  PROGRAM_VARIANT: {},
  // Read alone (HandlerRead): no write.
  TRANSACTION: {},
  TRANSFORMATION: {},
  ACCESS_CONTROL: {},
  PACKAGE: {
    create,
    update,
    delete: remove,
  },
  DOMAIN: {
    create,
    update,
    delete: remove,
  },
  DATA_ELEMENT: {
    create,
    update,
    delete: remove,
  },
  // Written by HandlerTransport alone.
  TRANSPORT: {},
  TABLE: {
    create,
    update,
    delete: remove,
  },
  STRUCTURE: {
    create,
    update,
    delete: remove,
  },
  TABLE_TYPE: {
    create,
    update,
    delete: remove,
  },
  DDL: {
    create,
    update,
    delete: remove,
  },
  SERVICE_DEFINITION: {
    create,
    update,
    delete: remove,
  },
  SERVICE_BINDING: {
    create,
    update,
    delete: remove,
  },
  CLASS: {
    create,
    update,
    delete: remove,
  },
  UNIT_TEST: {
    create,
    update,
    delete: remove,
  },
  CDS_UNIT_TEST: {
    create,
    update,
    delete: remove,
  },
  LOCAL_TEST_CLASS: {
    update,
    delete: remove,
  },
  LOCAL_TYPES: {
    update,
    delete: remove,
  },
  LOCAL_DEFINITIONS: {
    update,
    delete: remove,
  },
  LOCAL_MACROS: {
    update,
    delete: remove,
  },
  PROGRAM: {
    create,
    update,
    delete: remove,
  },
  INCLUDE: {
    create,
    update,
    delete: remove,
  },
  TYPE_GROUP: {
    create,
    update,
    delete: remove,
  },
  ADOBE_FORM: {
    create,
    update,
    delete: remove,
  },
  INTERFACE: {
    create,
    update,
    delete: remove,
  },
  FUNCTION_GROUP: {
    create,
    update,
    delete: remove,
  },
  FUNCTION_MODULE: {
    create,
    update,
    delete: remove,
  },
  BEHAVIOR_DEFINITION: {
    create,
    update,
    delete: remove,
  },
  BEHAVIOR_IMPLEMENTATION: {
    create,
    update,
    delete: remove,
  },
  METADATA_EXTENSION: {
    create,
    update,
    delete: remove,
  },
  MESSAGE_CLASS: {
    create: ofMessages(D.CreateMessageClass, handleCreateMessageClass),
    update: ofMessages(D.UpdateMessageClass, handleUpdateMessageClass),
    delete: ofMessages(D.DeleteMessageClass, handleDeleteMessageClass),
  },
  MESSAGE_CLASS_MESSAGE: {
    create: ofMessages(
      D.CreateMessageClassMessage,
      handleCreateMessageClassMessage,
    ),
    update: ofMessages(
      D.UpdateMessageClassMessage,
      handleUpdateMessageClassMessage,
    ),
    delete: ofMessages(
      D.DeleteMessageClassMessage,
      handleDeleteMessageClassMessage,
    ),
  },
  // No CRUD: a profiler run and a dump are read through their own tools.
  RUNTIME_PROFILE: {},
  RUNTIME_DUMP: {},
  // Locked and unlocked alone (HandlerLock), for HandlerUpdatePartial.
  FUNCTION_INCLUDE: {},
  // Written under the caller's lock; no create or delete of their own.
  PROGRAM_TEXT_ELEMENTS: { update },
  FUNCTION_GROUP_TEXT_ELEMENTS: { update },
  CLASS_TEXT_ELEMENTS: { update },
  TABLE_SETTINGS: { update },
};

/** Route a compact write: `create`, `update` or `delete`. */
export async function routeCompactWrite(
  context: Parameters<typeof dispatchCompact>[0],
  operation: Exclude<CompactCrudOperation, 'get'>,
  args: { readonly object_type?: CompactObjectType | undefined } & ToolArgs,
): Promise<ToolResultLike> {
  const { object_type } = args;
  if (object_type === undefined || isMessageClassType(object_type)) {
    return dispatchCompact(context, compactWriteRouterMap, operation, args);
  }
  if (operation === 'create') {
    // What a create does not send is refused, named, by `handleCreateOnly`;
    // an explicit false of the messages' own flag asks for nothing.
    const { self_explanatory, ...others } = args;
    return dispatchCompact(
      context,
      compactWriteRouterMap,
      operation,
      self_explanatory === false ? { ...others, object_type } : args,
    );
  }
  return dispatchCompact(context, compactWriteRouterMap, operation, args);
}
