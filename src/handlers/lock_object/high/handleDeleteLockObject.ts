import * as z from 'zod';
import { deleteTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { return_error } from '../../../lib/utils';
import { bodyTextOf } from '../../../lib/wireValue';
import {
  deletionCheckRefused,
  failure,
  LOCK_OBJECT_TYPE,
  lockObjectName,
  lockObjectUri,
  success,
  xmlEscape,
} from '../lockObjectApi';

export const TOOL_DEFINITION = {
  name: 'DeleteLockObject',
  available_in: ['onprem'] as const,
  description: deleteTool({
    object: `an ABAP DDIC lock object (${LOCK_OBJECT_TYPE})`,
    transported: true,
  }),
  inputSchema: z.object({
    lock_object_name: z.string().describe('Lock object name.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable objects.',
      ),
  }),
} as const;

type DeleteLockObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleDeleteLockObject(
  context: HandlerContext,
  args: DeleteLockObjectArgs,
) {
  if (!args?.lock_object_name?.trim()) {
    return return_error(new Error('lock_object_name is required'));
  }
  const name = lockObjectName(args.lock_object_name);
  const uri = lockObjectUri(name);
  try {
    const checkBody =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<del:checkRequest xmlns:del="http://www.sap.com/adt/deletion" ` +
      `xmlns:adtcore="http://www.sap.com/adt/core">` +
      `<del:object adtcore:uri="${uri}"/></del:checkRequest>`;
    const checked = await context.connection.makeAdtRequest({
      url: '/sap/bc/adt/deletion/check',
      method: 'POST',
      timeout: 0,
      data: checkBody,
      headers: {
        Accept: 'application/vnd.sap.adt.deletion.check.response.v1+xml',
        'Content-Type': 'application/vnd.sap.adt.deletion.check.request.v1+xml',
      },
    });
    const checkText = bodyTextOf(checked);
    if (deletionCheckRefused(checkText)) {
      throw new Error(`Lock object ${name} is not deletable: ${checkText}`);
    }
    const transport = args.transport_request?.trim();
    const transportTag = transport
      ? `<del:transportNumber>${xmlEscape(transport)}</del:transportNumber>`
      : '<del:transportNumber/>';
    const deleteBody =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<del:deletionRequest xmlns:del="http://www.sap.com/adt/deletion" ` +
      `xmlns:adtcore="http://www.sap.com/adt/core">` +
      `<del:object adtcore:uri="${uri}">${transportTag}</del:object>` +
      `</del:deletionRequest>`;
    const deleted = await context.connection.makeAdtRequest({
      url: '/sap/bc/adt/deletion/delete',
      method: 'POST',
      timeout: 0,
      data: deleteBody,
      headers: {
        Accept: 'application/vnd.sap.adt.deletion.response.v1+xml',
        'Content-Type': 'application/vnd.sap.adt.deletion.request.v1+xml',
      },
    });
    return success({
      success: true,
      lock_object_name: name,
      deleted_status: deleted.status,
    });
  } catch (error) {
    return failure(error);
  }
}
