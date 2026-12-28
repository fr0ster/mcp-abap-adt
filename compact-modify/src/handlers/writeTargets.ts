/**
 * `HandlerWrite`'s object writes (spec §7, §12): create, update and delete
 * call their targets directly, with the arguments the group's contract
 * checked and placed (`placedWriteArgs`) and the type's own rules
 * (`writeTypeIssues`) — no tool's schema parses them a second time.
 *
 * Each type's target: its create request alone (`handleCreateOnly`), its
 * write under the caller's `lock_handle` (`handleUpdateUnderLock`), its
 * deletion request or its include written empty (`handleDeleteOnly`); a
 * message class's and a message's, its core tool's, which takes its own
 * locks. Kept apart from the read half, so importing it cannot reach a write
 * handler (`compactCapabilitySplit.test.ts`).
 */

import {
  acceptedOf,
  COMPACT_CREATE,
  COMPACT_UPDATE,
  isMessageClassType,
  messageMemberArguments,
  type PlacedAction,
  type PlacedWriteArgs,
  subResourceRefusal,
  supported,
  writeTypeIssues,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  defineTool,
  type HandlerContext,
  invalidArgumentsWords,
  type ToolArgs,
  type ToolDefinition,
  type ToolResultLike,
  variantOf,
} from '@mcp-abap-adt/lib/handlers';
import {
  chainCreateRefusal,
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

/** A message class's or a message's write: its core tool's call. */
type MessageWrite = (
  context: HandlerContext,
  args: ToolArgs,
) => Promise<ToolResultLike>;

/**
 * A message class's or a message's write: its core tool's, the same requests
 * and answer — the locks and the deletion check it needs are its own. It is
 * handed only what it takes; anything else given is refused by name.
 */
function ofMessages<S extends z.ZodObject, R extends ToolResultLike>(
  definition: ToolDefinition<S>,
  handler: (context: HandlerContext, args: z.output<S>) => Promise<R>,
): MessageWrite {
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

const D = WRITE_DEFINITIONS;

/** The message class's and the message's writes, per action. */
const MESSAGE_WRITES: {
  readonly [A in PlacedAction]: {
    readonly [T in 'MESSAGE_CLASS' | 'MESSAGE_CLASS_MESSAGE']: MessageWrite;
  };
} = {
  create: {
    MESSAGE_CLASS: ofMessages(D.CreateMessageClass, handleCreateMessageClass),
    MESSAGE_CLASS_MESSAGE: ofMessages(
      D.CreateMessageClassMessage,
      handleCreateMessageClassMessage,
    ),
  },
  update: {
    MESSAGE_CLASS: ofMessages(D.UpdateMessageClass, handleUpdateMessageClass),
    MESSAGE_CLASS_MESSAGE: ofMessages(
      D.UpdateMessageClassMessage,
      handleUpdateMessageClassMessage,
    ),
  },
  delete: {
    MESSAGE_CLASS: ofMessages(D.DeleteMessageClass, handleDeleteMessageClass),
    MESSAGE_CLASS_MESSAGE: ofMessages(
      D.DeleteMessageClassMessage,
      handleDeleteMessageClassMessage,
    ),
  },
};

/** `action`'s message write of `type`, or `undefined` for any other type. */
function messageWriteOf(action: PlacedAction, type: string) {
  if (!isMessageClassType(type)) return undefined;
  return type === 'MESSAGE_CLASS'
    ? MESSAGE_WRITES[action].MESSAGE_CLASS
    : MESSAGE_WRITES[action].MESSAGE_CLASS_MESSAGE;
}

/** The words of a refusal before anything is sent. */
const refused = (words: string) => return_error(new Error(words));

/** The refusal of `args` by its type's rules, or `undefined`. */
function typeRefusal(action: PlacedAction, args: PlacedWriteArgs) {
  const issues = writeTypeIssues(action, args);
  return issues.length === 0
    ? undefined
    : refused(invalidArgumentsWords('HandlerWrite', issues));
}

/** create: the type's create alone (`handleCreateOnly`, spec §4.6); a message class's and a message's, its core tool's. */
export async function createObject(
  context: HandlerContext,
  args: PlacedWriteArgs,
): Promise<ToolResultLike> {
  const variant = variantOf(context.connection);
  const member = acceptedOf(args.object_type, COMPACT_CREATE[variant]);
  if (member === undefined) {
    // A type created by a chain of requests: the full set's tool, named.
    const chain = chainCreateRefusal(args.object_type);
    if (chain !== undefined) return chain;
    return refused(
      `Unsupported create for object_type: ${args.object_type}. ${supported(COMPACT_CREATE[variant])}`,
    );
  }
  const messages = messageWriteOf('create', member);
  if (messages !== undefined) return messages(context, args);
  // What a create does not send is refused, named, by `handleCreateOnly`;
  // an explicit false of the messages' own flag asks for nothing.
  const { self_explanatory, ...others } = args;
  return handleCreateOnly(context, {
    ...(self_explanatory === false ? others : args),
    object_type: member,
  });
}

/** update: the type's write under `lock_handle` (`handleUpdateUnderLock`, spec §4.6); a message class's and a message's takes its own locks. */
export async function updateObject(
  context: HandlerContext,
  args: PlacedWriteArgs,
): Promise<ToolResultLike> {
  const typeRefused = typeRefusal('update', args);
  if (typeRefused !== undefined) return typeRefused;
  const variant = variantOf(context.connection);
  const member = acceptedOf(args.object_type, COMPACT_UPDATE[variant]);
  if (member === undefined) {
    return refused(
      `Unsupported update for object_type: ${args.object_type}. ${supported(COMPACT_UPDATE[variant])}`,
    );
  }
  const legacy = subResourceRefusal(context, member);
  if (legacy !== undefined) return refused(legacy);
  const messages = messageWriteOf('update', member);
  if (messages !== undefined) return messages(context, args);
  // `part: edits` is the partial update's, served before this write.
  const { part, ...whole } = args;
  if (part === 'edits') {
    return refused('part edits is the partial update; nothing was sent');
  }
  return handleUpdateUnderLock(context, {
    ...whole,
    part,
    object_type: member,
    lock_handle: args.lock_handle,
  });
}

/** delete: the deletion request, or a class include written empty (`handleDeleteOnly`, spec §4.6); a message class's and a message's, its core tool's. */
export async function deleteObject(
  context: HandlerContext,
  args: PlacedWriteArgs,
): Promise<ToolResultLike> {
  const typeRefused = typeRefusal('delete', args);
  if (typeRefused !== undefined) return typeRefused;
  const messages = messageWriteOf('delete', args.object_type);
  if (messages !== undefined) return messages(context, args);
  return handleDeleteOnly(context, args);
}
