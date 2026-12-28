/**
 * `HandlerWrite`'s reads (spec §7, SC14): delete_check, validate,
 * binding_types, and an activation run's status and results. Served under
 * `ro`; in the `rw` set they and the write half (`compact-modify`) are one
 * tool. Each action's object is `object_type` + `object_name`, its holder
 * `parent_name`; `routeArgumentsOf` refuses what the action's type does not
 * take, and each action calls its target with the group's own arguments
 * (`HandlerWriteArgs`, checked by the group's contract).
 */

import {
  acceptedOf,
  COMPACT_VALIDATE,
  COMPACT_VALIDATE_KINDS,
  type HandlerWriteArgs,
  handlerWriteToolDefinition,
  routeArgumentsOf,
  routedObjectName,
  supported,
} from '@mcp-abap-adt/lib/compact-shared';
import { type HandlerContext, variantOf } from '@mcp-abap-adt/lib/handlers';
import {
  handleDeletionCheck,
  handleGetActivationResults,
  handleGetActivationStatus,
  handleListServiceBindingTypes,
  handleValidateServiceBinding,
  PACKAGE_NAME_REQUIRED,
  SERVICE_BINDING_NAME_REQUIRED,
  SERVICE_DEFINITION_NAME_REQUIRED,
  validateObject,
} from '@mcp-abap-adt/lib/handlers/read';
import { return_error } from '@mcp-abap-adt/lib/utils';

export const TOOL_DEFINITION = handlerWriteToolDefinition('reads');

type ReadArgs = HandlerWriteArgs;

/** The words of a refusal before anything is sent. */
const refused = (words: string) => return_error(new Error(words));

/**
 * validate of `args`, its name `objectName` as the route reads it. No
 * `detail` is forwarded: both validations answer at their default, terse
 * (`handleValidateObject` and `handleValidateServiceBinding` project it).
 */
async function validate(
  context: HandlerContext,
  args: ReadArgs,
  objectName: string | undefined,
) {
  // The boundary of object_type: one of the declared variant's members
  // (`COMPACT_VALIDATE`); past it, the kind is typed
  // (`COMPACT_VALIDATE_KINDS`).
  const variant = variantOf(context.connection);
  const member = acceptedOf(
    String(args.object_type),
    COMPACT_VALIDATE[variant],
  );
  if (member === undefined) {
    throw new Error(
      `Validate is not supported for object_type: ${String(args.object_type)}. ${supported(COMPACT_VALIDATE[variant])}`,
    );
  }

  if (member === 'SERVICE_BINDING') {
    // The callee's arguments require both names; an absent one is refused
    // here in the callee's words and order, as the callee refuses it, and
    // nothing is sent. An empty or blank package reaches the callee, which
    // refuses it in the same words.
    const definition = args.service_definition_name;
    const packageName = args.package_name;
    if (!objectName) {
      return return_error(new Error(SERVICE_BINDING_NAME_REQUIRED));
    }
    if (!definition) {
      return return_error(new Error(SERVICE_DEFINITION_NAME_REQUIRED));
    }
    if (packageName === undefined) {
      return return_error(new Error(PACKAGE_NAME_REQUIRED));
    }
    return handleValidateServiceBinding(context, {
      service_binding_name: objectName,
      service_definition_name: definition,
      service_binding_version: args.service_binding_version,
      package_name: packageName,
      description: args.description,
    });
  }

  return validateObject(context, {
    // The contract's needs hold object_name given; its type cannot show it.
    object_name: objectName ?? '',
    object_type: COMPACT_VALIDATE_KINDS[member],
    package_name: args.package_name,
    description: args.description,
    super_package: args.super_package,
    superclass: args.superclass,
    behavior_definition: args.behavior_definition,
    root_entity: args.root_entity,
    implementation_type: args.implementation_type,
  });
}

export async function handleHandlerWriteReads(
  context: HandlerContext,
  args: ReadArgs,
) {
  switch (args.action) {
    case 'delete_check': {
      const route = routeArgumentsOf('delete_check', args);
      if (!route.ok) return refused(route.words);
      return handleDeletionCheck(context, {
        object_type: args.object_type,
        object_name: routedObjectName('delete_check', args),
      });
    }
    case 'validate': {
      const route = routeArgumentsOf('validate', args);
      if (!route.ok) return refused(route.words);
      return validate(context, args, routedObjectName('validate', args));
    }
    case 'binding_types':
      return handleListServiceBindingTypes(context, {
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
