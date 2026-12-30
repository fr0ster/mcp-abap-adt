import * as z from 'zod';
/**
 * ActivateObjects Handler - Group/mass activation of ABAP repository objects
 *
 * Activates one or multiple objects in a single call, through
 * `handleActivateObject`: one object of a type with a family is that family's
 * activate; any other call is a group activation, parts of one class alone on
 * `/activation`, the rest on the endpoint the system's discovery offers (the
 * activation runs, else `/activation`).
 */

import type { ProjectionVariant } from '../../../lib/adtProjections';
import { activationParentDescription } from '../../../lib/adtTypeCode';
import { activateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
import { byVariant } from '../../../lib/variantDefinition';
import {
  activationTypeDescription,
  handleActivateObject,
  preauditDescription,
} from '../low/handleActivateObject';

export const TOOL_DEFINITION = {
  name: 'ActivateObjects',
  available_in: ['onprem', 'cloud'] as const,
  ...byVariant((variant) => ({
    description: activateTool({
      object: 'several ABAP repository objects of any type together',
      how: 'in one activation, such as domains, data elements and tables at once',
    }),
    inputSchema: activateObjectsSchema(variant),
  })),
} as const;

/** ActivateObjects' input on `variant`. */
function activateObjectsSchema(variant: ProjectionVariant) {
  return z.object({
    objects: z
      .array(
        z.object({
          name: z.string().describe('Object name in uppercase'),
          type: z.string().describe(activationTypeDescription(variant)),
          parentName: z
            .string()
            .optional()
            .describe(activationParentDescription(variant)),
        }),
      )
      .describe(
        "Array of objects to activate. Each object must have 'name' and 'type', and 'parentName' where its type needs one.",
      ),
    preaudit: z.boolean().optional().describe(preauditDescription(variant)),
    ...DETAIL_SHAPE,
  });
}

export async function handleActivateObjects(
  context: HandlerContext,
  args: z.output<ReturnType<typeof activateObjectsSchema>>,
) {
  return handleActivateObject(context, args, TOOL_DEFINITION.name);
}
