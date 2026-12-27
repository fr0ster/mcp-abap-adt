import type { HeldLockAnswer } from '@mcp-abap-adt/lib/compact-shared';
import {
  acceptedOf,
  byVariant,
  COMPACT_LOCK,
  COMPACT_LOCK_KINDS,
  compactLockParts,
  compactLockSchemaFor,
  LOCK_ACTIONS,
  subResourceRefusal,
  supported,
  toolDescription,
  UNLOCK_NEEDS_HANDLE_WORDS,
} from '@mcp-abap-adt/lib/compact-shared';
import { type HandlerContext, variantOf } from '@mcp-abap-adt/lib/handlers';
import {
  lockObjectAnswering,
  packageLockSession,
} from '@mcp-abap-adt/lib/handlers/write';
import { return_error } from '@mcp-abap-adt/lib/utils';
import type * as z from 'zod';
import { lockedNameOf } from './lockedName';
import { unlockAction } from './unlockAction';

export const TOOL_DEFINITION = {
  name: 'HandlerLock',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: toolDescription(compactLockParts(variant)),
    inputSchema: compactLockSchemaFor(COMPACT_LOCK[variant]),
    // Its actions are members beside its object types: the search texts
    // group the lock and unlock words under them.
    members: [...COMPACT_LOCK[variant], ...LOCK_ACTIONS],
  })),
} as const;

/** The words of a lock asked of an instance whose host keeps no held locks. */
export const LOCKS_NOT_KEPT_WORDS =
  'locks are not kept by this server instance: its host gave it no held locks, so a lock taken here could not be written under or released';

type HandlerLockArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export { UNLOCK_NEEDS_HANDLE_WORDS };

/** `action: 'lock'` (the default) locks the object; `action: 'unlock'` releases its lock. */
export async function handleHandlerLock(
  context: HandlerContext,
  args: HandlerLockArgs,
) {
  if (args.action === 'unlock') {
    // The schema refuses an unlock without its handle before anything is
    // sent; its type does not say so, so the handle is read here.
    if (args.lock_handle === undefined) {
      return return_error(new Error(UNLOCK_NEEDS_HANDLE_WORDS));
    }
    return unlockAction(context, {
      object_type: args.object_type,
      object_name: args.object_name,
      function_group_name: args.function_group_name,
      lock_handle: args.lock_handle,
    });
  }
  return lockAction(context, args);
}

/** The lock of the object, kept as the instance's state. */
async function lockAction(context: HandlerContext, args: HandlerLockArgs) {
  // The boundary of object_type: one of the declared variant's members
  // (`COMPACT_LOCK`); past it, the kind is typed (`COMPACT_LOCK_KINDS`).
  const variant = variantOf(context.connection);
  const member = acceptedOf(args.object_type, COMPACT_LOCK[variant]);
  if (member === undefined) {
    throw new Error(
      `Lock is not supported for object_type: ${args.object_type}. ${supported(COMPACT_LOCK[variant])}`,
    );
  }

  const legacy = subResourceRefusal(context, member);
  if (legacy !== undefined) return return_error(new Error(legacy));

  const name = lockedNameOf(member, args.object_name, args.function_group_name);
  if (name instanceof Error) return return_error(name);

  // A lock this instance cannot keep could not be written or released
  // under its handle here (`lockHeldHere`): none is taken.
  if (context.heldLocks === undefined) {
    return return_error(new Error(LOCKS_NOT_KEPT_WORDS));
  }

  // The lock answered from its typed handle: kept as the instance's state
  // (every transport's instance has its held locks; a package lock over RFC
  // lives in a session of its own, over HTTP in the caller's), and named
  // beside the instance's `state_handle`. An empty handle (a service binding
  // open in an editing session) holds nothing.
  const locks = context.heldLocks;
  const session =
    member === 'PACKAGE' ? packageLockSession(context.connection) : 'main';
  return lockObjectAnswering(
    context,
    { object_name: name, object_type: COMPACT_LOCK_KINDS[member] },
    'HandlerWrite',
    (lockHandle): HeldLockAnswer =>
      lockHandle !== '' && context.state !== undefined
        ? { lock_handle: lockHandle, state_handle: context.state.handle }
        : { lock_handle: lockHandle },
    (lockHandle) => {
      if (lockHandle !== '') {
        // Its release, for a host that releases what a caller left held
        // (a script run's cleanup): this tool's own unlock, in the session
        // the lock was taken in, sending nothing once the host's signal
        // aborted.
        locks.hold(
          lockHandle,
          session,
          async (signal) => {
            const unlocked = await unlockAction(
              context,
              {
                object_type: args.object_type,
                object_name: args.object_name,
                function_group_name: args.function_group_name,
                lock_handle: lockHandle,
              },
              signal,
            );
            return unlocked.isError !== true;
          },
          // As HandlerWrite's unlock takes it: a function include by its
          // own name, its group beside it as `parent_name`.
          {
            object_type: member,
            object_name: args.object_name,
            ...(args.function_group_name !== undefined && {
              parent_name: args.function_group_name,
            }),
          },
        );
      }
    },
  );
}
