/**
 * `HandlerWrite`'s activate (spec §12): the single form's object, by its
 * type or its ADT code, or the list form's objects, activated in one run.
 * `HandlerWrite` places the names (`activationArgs`) and checks what its
 * contract declares before it is called.
 */

import {
  acceptedOf,
  activationCallOf,
  COMPACT_ACTIVATE,
  COMPACT_ACTIVATE_ROUTES,
  subResourceRefusal,
} from '@mcp-abap-adt/lib/compact-shared';
import { type HandlerContext, variantOf } from '@mcp-abap-adt/lib/handlers';
import {
  activatePlanOnce,
  activationPlan,
  compactActivatableTypes,
  handleActivateObjectOnce,
  withModuleParents,
} from '@mcp-abap-adt/lib/handlers/write';
import { return_error } from '@mcp-abap-adt/lib/utils';

/**
 * A function module is activated in a group activation addressed under its
 * function group (`FUGR/FF` with the group as `parentName`): the group comes
 * from `object_name` as `GROUP|MODULE` or from `function_group_name` (what
 * HandlerWrite's `parent_name` is placed as), or — the module named alone — from
 * SAP's repository search, one search before anything else is sent
 * (`withModuleParents`). Both may be given when they name the same group.
 */
function functionModuleReference(
  objectName: string,
  functionGroupName: string | undefined,
): { name: string; parentName?: string } | string {
  const separate = (functionGroupName ?? '').trim().toUpperCase();
  const segments = objectName.split('|');
  const named = segments.length > 1;
  const [first = '', second = ''] = named ? segments : ['', objectName];
  const group = named ? first.trim().toUpperCase() : separate;
  const module = second.trim().toUpperCase();
  if (segments.length > 2 || (named && !group) || !module) {
    return 'FUNCTION_MODULE is named GROUP|MODULE in object_name, with function_group_name, or alone: the module is required, and a group given is not blank; nothing was sent';
  }
  if (named && separate && separate !== group) {
    return `object_name names group ${group}, function_group_name names ${separate}: give the group once; nothing was sent`;
  }
  return group === '' ? { name: module } : { name: module, parentName: group };
}

/** One object of the list form, as the activation reads it. */
export interface ActivationItem {
  readonly name: string;
  readonly type: string;
  readonly uri?: string | undefined;
  readonly parentName?: string | undefined;
}

/**
 * What an activation takes: the single form's type or ADT code, name and
 * parent (a function module's group as `function_group_name`), or the list
 * form's objects; the pre-audit flag on either.
 */
export interface ActivationArgs {
  readonly object_type?: string | undefined;
  readonly object_name?: string | undefined;
  readonly function_group_name?: string | undefined;
  readonly object_adt_type?: string | undefined;
  readonly parentName?: string | undefined;
  readonly objects?: readonly ActivationItem[] | undefined;
  readonly preaudit?: boolean | undefined;
}

export async function activateObjects(
  context: HandlerContext,
  args: ActivationArgs,
) {
  const called = activationCallOf(args);
  if (called.by === 'list') {
    return handleActivateObjectOnce(context, {
      objects: [...called.objects],
      preaudit: args.preaudit,
    });
  }

  if (!args.object_name) {
    throw new Error(
      'Provide either objects[] or object_name + (object_type or object_adt_type) for activation',
    );
  }

  // An ADT type code given as such is the list form's one object, with the
  // parent the caller named, checked at that boundary (`objects[].type`,
  // `objects[].parentName`).
  if (called.by === 'code') {
    return handleActivateObjectOnce(context, {
      objects: [
        {
          name: args.object_name,
          type: called.code,
          ...(args.parentName ? { parentName: args.parentName } : {}),
        },
      ],
      preaudit: args.preaudit,
    });
  }
  if (called.by === 'nothing') {
    throw new Error(
      'Provide either objects[] or object_name + (object_type or object_adt_type) for activation',
    );
  }

  // The boundary of object_type: one of the names the declared variant's
  // table activates (`COMPACT_ACTIVATE`), each with its code
  // (`COMPACT_ACTIVATE_ROUTES`). Its code goes on as the list form's one
  // object (`activationPlan`): one object of a type its own API activates
  // directly through that API, every other one in a group activation typed
  // by the declared variant.
  const variant = variantOf(context.connection);
  const member = acceptedOf(called.name, COMPACT_ACTIVATE[variant]);
  if (member === undefined) {
    throw new Error(
      `HandlerWrite activate cannot turn object_type "${called.name}" into an ADT type code — pass object_adt_type instead (e.g. "CLAS/OC"). Known without it: ${compactActivatableTypes(context.connection).join(', ')}.`,
    );
  }
  const legacy = subResourceRefusal(context, member);
  if (legacy !== undefined) return return_error(legacy);
  const reference =
    member === 'FUNCTION_MODULE'
      ? functionModuleReference(args.object_name, args.function_group_name)
      : member === 'FUNCTION_GROUP_TEXT_ELEMENTS'
        ? // A function group's text elements are addressed under the group.
          {
            name: args.object_name.toUpperCase(),
            parentName: args.object_name.toUpperCase(),
          }
        : { name: args.object_name.toUpperCase() };
  if (typeof reference === 'string') return return_error(reference);
  const parented = await withModuleParents(context, [
    { ...reference, type: COMPACT_ACTIVATE_ROUTES[member] },
  ]);
  if ('failed' in parented) return parented.failed;
  const plan = activationPlan(parented.objects, variant);
  if (typeof plan === 'string') return return_error(plan);
  return activatePlanOnce(context, plan, args.preaudit);
}
