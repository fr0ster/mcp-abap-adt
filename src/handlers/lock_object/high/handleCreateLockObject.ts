import * as z from 'zod';
import { createTool } from '../../../lib/description';
import { createArguments } from '../../../lib/handlers/createArguments';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { return_error } from '../../../lib/utils';
import { validateTransportRequest } from '../../../utils/transportValidation';
import {
  activateLockObject,
  buildLockObjectXml,
  failure,
  LOCK_OBJECT_ACCEPT,
  LOCK_OBJECT_CONTENT_TYPE,
  LOCK_OBJECT_TYPE,
  lockObjectName,
  success,
} from '../lockObjectApi';

export const TOOL_DEFINITION = {
  name: 'CreateLockObject',
  available_in: ['onprem'] as const,
  description: createTool({
    object: `an ABAP DDIC lock object (${LOCK_OBJECT_TYPE})`,
    how: ', with its primary table, lock mode, RFC flag and lock parameters, activating it when asked',
    transported: true,
  }),
  inputSchema: createArguments('CreateLockObject', {
    lock_object_name: z.string().describe('Lock object name.'),
    package_name: z.string().describe('Package name.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    description: z
      .string()
      .optional()
      .describe(
        'Lock object description. If not provided, lock_object_name is used.',
      ),
    primary_table_name: z.string().describe('Primary table name.'),
    lock_mode: z
      .string()
      .default('E')
      .optional()
      .describe('Lock mode, usually E (exclusive) or S (shared).'),
    allow_rfc: z
      .boolean()
      .default(false)
      .optional()
      .describe('Allow RFC lock modules. Default: false.'),
    lock_parameters: z
      .array(z.string())
      .min(1)
      .describe('Lock key field names. At least one is required.'),
    activate: z
      .boolean()
      .default(true)
      .optional()
      .describe('Activate the lock object after creation. Default: true.'),
  }),
} as const;

type CreateLockObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCreateLockObject(
  context: HandlerContext,
  args: CreateLockObjectArgs,
) {
  if (!args?.lock_object_name?.trim()) {
    return return_error(new Error('lock_object_name is required'));
  }
  if (!args.package_name?.trim()) {
    return return_error(new Error('package_name is required'));
  }
  if (!args.primary_table_name?.trim()) {
    return return_error(new Error('primary_table_name is required'));
  }
  if (!args.lock_parameters || args.lock_parameters.length === 0) {
    return return_error(new Error('lock_parameters is required'));
  }

  validateTransportRequest(args.package_name, args.transport_request);

  const name = lockObjectName(args.lock_object_name);
  try {
    const xml = buildLockObjectXml({
      name,
      description: args.description || name,
      packageName: args.package_name,
      primaryTable: args.primary_table_name,
      lockMode: args.lock_mode || 'E',
      allowRfc: args.allow_rfc === true,
      lockParameters: args.lock_parameters,
    });
    const transport = args.transport_request?.trim();
    const url =
      '/sap/bc/adt/ddic/lockobjects/sources' +
      (transport ? `?corrNr=${encodeURIComponent(transport)}` : '');
    const created = await context.connection.makeAdtRequest({
      url,
      method: 'POST',
      timeout: 0,
      data: xml,
      headers: {
        Accept: LOCK_OBJECT_ACCEPT,
        'Content-Type': LOCK_OBJECT_CONTENT_TYPE,
      },
    });
    const shouldActivate = args.activate !== false;
    let activationStatus: number | undefined;
    if (shouldActivate) {
      const activated = await activateLockObject(context.connection, name);
      activationStatus = activated.status;
    }
    return success({
      success: true,
      lock_object_name: name,
      package_name: args.package_name.toUpperCase(),
      created_status: created.status,
      activated: shouldActivate,
      activation_status: activationStatus,
    });
  } catch (error) {
    return failure(error);
  }
}
