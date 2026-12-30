import * as z from 'zod';
import { updateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { return_error } from '../../../lib/utils';
import {
  activateLockObject,
  failure,
  getLockObjectXml,
  LOCK_OBJECT_ACCEPT,
  LOCK_OBJECT_CONTENT_TYPE,
  LOCK_OBJECT_TYPE,
  lockLockObject,
  lockObjectName,
  lockObjectUri,
  replaceLockObjectXml,
  success,
  unlockLockObject,
} from '../lockObjectApi';

export const TOOL_DEFINITION = {
  name: 'UpdateLockObject',
  available_in: ['onprem'] as const,
  description: updateTool({
    object: `an ABAP DDIC lock object (${LOCK_OBJECT_TYPE})`,
    how: ', changing its description, primary table, lock mode, RFC flag or lock parameters, activating it when asked',
    transported: true,
  }),
  inputSchema: z.object({
    lock_object_name: z.string().describe('Lock object name.'),
    description: z.string().optional().describe('New description.'),
    primary_table_name: z
      .string()
      .optional()
      .describe('New primary table name.'),
    lock_mode: z
      .string()
      .optional()
      .describe('New lock mode, usually E (exclusive) or S (shared).'),
    allow_rfc: z.boolean().optional().describe('Allow RFC lock modules.'),
    lock_parameters: z
      .array(z.string())
      .min(1)
      .optional()
      .describe('New lock key field names.'),
    transport_request: z
      .string()
      .optional()
      .describe('Transport request number, not a task.'),
    activate: z
      .boolean()
      .default(true)
      .optional()
      .describe('Activate the lock object after the update. Default: true.'),
  }),
} as const;

type UpdateLockObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateLockObject(
  context: HandlerContext,
  args: UpdateLockObjectArgs,
) {
  if (!args?.lock_object_name?.trim()) {
    return return_error(new Error('lock_object_name is required'));
  }
  const name = lockObjectName(args.lock_object_name);
  const uri = lockObjectUri(name);
  try {
    const lockHandle = await lockLockObject(context.connection, uri);
    let putStatus: number | undefined;
    try {
      const current = await getLockObjectXml(
        context.connection,
        name,
        'workingArea',
      );
      const patched = replaceLockObjectXml(current.xml, {
        description: args.description,
        primaryTable: args.primary_table_name,
        lockMode: args.lock_mode,
        allowRfc: args.allow_rfc,
        lockParameters: args.lock_parameters,
      });
      const transport = args.transport_request?.trim();
      const query =
        `lockHandle=${encodeURIComponent(lockHandle)}` +
        (transport ? `&corrNr=${encodeURIComponent(transport)}` : '');
      const updated = await context.connection.makeAdtRequest({
        url: `${uri}?${query}`,
        method: 'PUT',
        timeout: 0,
        data: patched,
        headers: {
          Accept: LOCK_OBJECT_ACCEPT,
          'Content-Type': LOCK_OBJECT_CONTENT_TYPE,
        },
      });
      putStatus = updated.status;
    } finally {
      await unlockLockObject(context.connection, uri, lockHandle);
    }
    const shouldActivate = args.activate !== false;
    let activationStatus: number | undefined;
    if (shouldActivate) {
      const activated = await activateLockObject(context.connection, name);
      activationStatus = activated.status;
    }
    return success({
      success: true,
      lock_object_name: name,
      updated_status: putStatus,
      activated: shouldActivate,
      activation_status: activationStatus,
    });
  } catch (error) {
    return failure(error);
  }
}
