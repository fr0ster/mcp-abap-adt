import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { return_error } from '../../../lib/utils';
import {
  failure,
  getLockObjectXml,
  LOCK_OBJECT_TYPE,
  lockObjectName,
  success,
} from '../lockObjectApi';

export const TOOL_DEFINITION = {
  name: 'GetLockObject',
  available_in: ['onprem'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      `Reads an ABAP DDIC lock object (${LOCK_OBJECT_TYPE}): its primary table, lock mode, RFC flag and lock parameters, at the version asked for.`,
    ),
  }),
  inputSchema: z.object({
    lock_object_name: z.string().describe('Lock object name.'),
    version: z
      .enum(['active', 'inactive', 'workingArea'])
      .default('active')
      .optional()
      .describe('Version to read. Default: active.'),
  }),
} as const;

type GetLockObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetLockObject(
  context: HandlerContext,
  args: GetLockObjectArgs,
) {
  if (!args?.lock_object_name?.trim()) {
    return return_error(new Error('lock_object_name is required'));
  }
  const name = lockObjectName(args.lock_object_name);
  const version = args.version ?? 'active';
  try {
    const result = await getLockObjectXml(context.connection, name, version);
    return success({
      success: true,
      lock_object_name: name,
      version,
      status: result.status,
      metadata: result.xml,
    });
  } catch (error) {
    return failure(error);
  }
}
