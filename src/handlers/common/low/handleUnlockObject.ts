import type { IAdtError } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { groupMemberOf } from './groupMember';
/**
 * UnlockObject Handler - Unlock ABAP object after modification via ADT API
 *
 * A dispatcher: one branch runs per call, over the same family clients every
 * low-level UnlockX handler in this migration uses.
 *
 * `unlock()` takes `analyseException` too (adt-clients 23), and its success
 * value is SAP's reply, read by nothing. There is no `AdtReading` to read a status off (unlock does not
 * go through the result-set strategies at all), so the synthetic 200 below is
 * a stand-in for "the call answered ok" rather than a status read off the
 * wire — `answer()` only reaches this projection once `ok` is already `true`.
 */

import {
  adobeFormDocuments,
  behaviorDefinitionDocuments,
  checkVariantDocuments,
  classDocuments,
  dataElementDocuments,
  ddlDocuments,
  domainDocuments,
  functionGroupDocuments,
  functionIncludeDocuments,
  functionModuleDocuments,
  includeDocuments,
  interfaceDocuments,
  metadataExtensionDocuments,
  packageDocuments,
  programDocuments,
  serviceDefinitionDocuments,
  serviceDocuments,
  structureDocuments,
  tableDocuments,
  tableTypeDocuments,
  typeGroupDocuments,
} from '@mcp-abap-adt/adt-clients';
import { UNLOCK_KINDS, type UnlockKind } from '../../../lib/adtProjections';
import { acceptedOf } from '../../../lib/adtTypeCode';
import { answer, answerFailure } from '../../../lib/answer';
import {
  createAdtClient,
  createOnPremAdtClient,
  variantOf,
} from '../../../lib/clients';
import { purpose, toolDescription } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import {
  connectionHoldingPackageLock,
  releasePackageLockSession,
} from '../../../lib/packageSessions';
import { analyseException } from '../../../lib/readings';
import {
  currentRequestSignal,
  throwIfRequestAborted,
} from '../../../lib/requestSignal';
import {
  inCheckedGroupOn,
  withModuleGroup,
} from '../../../lib/strategies/functionModuleGroup';
import { terseWrite } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';
import { unlockSubResource } from './subResourceLocks';

export const TOOL_DEFINITION = {
  name: 'UnlockObjectLow',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'low-level',
    purpose: purpose(
      'Releases the lock an ABAP object holds under the lock handle given.',
    ),
  }),
  inputSchema: z.object({
    object_name: z
      .string()
      .describe(
        'Object name. A function module as GROUP|FM_NAME, or its name alone: then the group the repository search names.',
      ),
    object_type: z
      .enum([
        'class',
        'program',
        'interface',
        'function_group',
        'function_module',
        'table',
        'structure',
        'ddl',
        'domain',
        'data_element',
        'package',
        'behavior_definition',
        'behavior_implementation',
        'metadata_extension',
        'service_definition',
        'service_binding',
      ])
      .describe('Object type'),
    lock_handle: z.string().describe('Lock handle from LockObject operation'),
  }),
} as const;

type UnlockObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * The tool's boundary: `object_type` is one of the kinds the declared
 * variant serves (`UNLOCK_KINDS`), either case; past it, {@link unlockObject} takes
 * the kind typed and checks it no more.
 */
export async function handleUnlockObject(
  context: HandlerContext,
  args: UnlockObjectArgs,
) {
  if (!args.object_name || !args.object_type || !args.lock_handle) {
    return return_error(
      new Error('object_name, object_type and lock_handle are required'),
    );
  }
  const variant = variantOf(context.connection);
  const kind = acceptedOf(args.object_type, UNLOCK_KINDS[variant]);
  if (kind === undefined) {
    return return_error(
      new Error(
        `Invalid object_type. Must be one of: ${UNLOCK_KINDS[variant].join(', ')}`,
      ),
    );
  }
  return unlockObject(context, { ...args, object_type: kind });
}

/** One object of a kind checked at the tool's boundary. */
export async function unlockObject(
  context: HandlerContext,
  args: Omit<UnlockObjectArgs, 'object_type'> & { object_type: UnlockKind },
  /** Hears the unlock's failed verdict, typed, before it is answered. */
  onFailure?: (error: IAdtError) => void,
  /**
   * A host's release signal (a script run's cleanup, `LockRelease`); absent,
   * the request's signal (`currentRequestSignal`: an explicit unlock, a
   * model's or a script's). Checked right before the UNLOCK is sent, after
   * any read that precedes it; once aborted, nothing is sent.
   */
  signal?: AbortSignal,
) {
  const { connection, logger } = context;
  // A function module named alone: under the group the repository search
  // names (one search), as GROUP|MODULE.
  const grouped = await withModuleGroup(
    context,
    { ...args, object_name: args.object_name ?? '' },
    args.object_type === 'function_module' && Boolean(args.object_name),
  );
  if (!grouped.ok) return answerFailure(grouped.getError());
  const { object_name, object_type, lock_handle } = grouped.getResult().value;

  if (!object_name || !object_type || !lock_handle) {
    return return_error(
      new Error('object_name, object_type and lock_handle are required'),
    );
  }

  const objectType = object_type;

  // Request-shape check that stays ahead of the client call, exactly where it
  // lived before this migration: `unlock()`'s config does not itself enforce
  // it.
  // Set for a function module or a function include only, and read only
  // for one.
  let functionGroupName = '';
  let functionModuleName = '';
  let functionIncludeName = '';
  if (objectType === 'function_module') {
    const named = groupMemberOf(object_name);
    if (named === undefined) {
      return return_error(
        new Error('Function module name must be in format GROUP|FM_NAME'),
      );
    }
    [functionGroupName, functionModuleName] = named;
  }
  if (objectType === 'function_include') {
    const named = groupMemberOf(object_name);
    if (named === undefined) {
      return return_error(
        new Error('Function include name must be in format GROUP|INCLUDE_NAME'),
      );
    }
    [functionGroupName, functionIncludeName] = named;
  }

  const objectName = object_name.toUpperCase();
  const client = createAdtClient(connection, logger);

  // The host's release signal, else the request's, read right before the
  // UNLOCK goes out.
  const stop = signal ?? currentRequestSignal();
  const beforeSend = () => {
    if (stop !== undefined) throwIfRequestAborted(stop);
  };
  const sent = () => {
    beforeSend();
    switch (objectType) {
      case 'class':
        return client
          .getClass(resultsFor(classDocuments))
          .unlock({ className: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'program':
        // A program is locked on premise only (`ADT_TYPES_ONPREM`).
        return createOnPremAdtClient(connection, logger)
          .getProgram(resultsFor(programDocuments))
          .unlock({ programName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'include':
        // An include is unlocked on premise only (`ADT_TYPES_ONPREM`).
        return createOnPremAdtClient(connection, logger)
          .getInclude(resultsFor(includeDocuments))
          .unlock({ includeName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'type_group':
        // A type group is unlocked on premise only (`ADT_TYPES_ONPREM`).
        return createOnPremAdtClient(connection, logger)
          .getTypeGroup(resultsFor(typeGroupDocuments))
          .unlock({ typeGroupName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'adobe_form':
        // An Adobe form is unlocked on premise only (`ADT_TYPES_ONPREM`).
        return createOnPremAdtClient(connection, logger)
          .getAdobeForm(resultsFor(adobeFormDocuments))
          .unlock({ adobeFormName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'check_variant':
        // A check variant is unlocked on premise only (`ADT_TYPES_ONPREM`).
        return createOnPremAdtClient(connection, logger)
          .getCheckVariant(resultsFor(checkVariantDocuments))
          .unlock({ checkVariantName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'table_type':
        return client
          .getTableType(resultsFor(tableTypeDocuments))
          .unlock({ tableTypeName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'interface':
        return client
          .getInterface(resultsFor(interfaceDocuments))
          .unlock({ interfaceName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'function_group':
        return client
          .getFunctionGroup(resultsFor(functionGroupDocuments))
          .unlock({ functionGroupName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'function_module':
        // SAP ignores the group of the address (#2): the unlock is sent
        // after the module's metadata names the group given.
        return inCheckedGroupOn(
          client,
          functionGroupName,
          functionModuleName,
          () => {
            // The group check was a read: the release signal again.
            beforeSend();
            return client
              .getFunctionModule(resultsFor(functionModuleDocuments))
              .unlock(
                {
                  functionGroupName,
                  functionModuleName,
                },
                lock_handle,
                { analyse: analyseException },
              );
          },
        );
      case 'function_include':
        // The function include's own unlock, as UpdateFunctionInclude sends it.
        return client
          .getFunctionInclude(resultsFor(functionIncludeDocuments))
          .unlock(
            { functionGroupName, includeName: functionIncludeName },
            lock_handle,
            { analyse: analyseException },
          );
      case 'table':
        return client
          .getTable(resultsFor(tableDocuments))
          .unlock({ tableName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'structure':
        return client
          .getStructure(resultsFor(structureDocuments))
          .unlock({ structureName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'ddl':
        return client
          .getDdl(resultsFor(ddlDocuments))
          .unlock({ ddlName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'domain':
        return client
          .getDomain(resultsFor(domainDocuments))
          .unlock({ domainName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'data_element':
        return client
          .getDataElement(resultsFor(dataElementDocuments))
          .unlock({ dataElementName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'table_settings':
      case 'program_text_elements':
      case 'function_group_text_elements':
      case 'class_text_elements':
        return unlockSubResource(context, objectType, objectName, lock_handle);
      case 'package':
        // Sent on the session holding the lock, which is then released
        // whatever the unlock answered.
        return createAdtClient(
          connectionHoldingPackageLock(connection, lock_handle),
          logger,
        )
          .getPackage(resultsFor(packageDocuments))
          .unlock({ packageName: objectName }, lock_handle, {
            analyse: analyseException,
          })
          .finally(() => releasePackageLockSession(lock_handle, logger));
      case 'behavior_definition':
        return client
          .getBehaviorDefinition(resultsFor(behaviorDefinitionDocuments))
          .unlock({ name: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'metadata_extension':
        return client
          .getMetadataExtension(resultsFor(metadataExtensionDocuments))
          .unlock({ name: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'behavior_implementation':
        // The implementation class's own unlock, pairing the lock.
        return client
          .getBehaviorImplementation(classDocuments)
          .unlock({ className: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'service_definition':
        return client
          .getServiceDefinition(resultsFor(serviceDefinitionDocuments))
          .unlock({ serviceDefinitionName: objectName }, lock_handle, {
            analyse: analyseException,
          });
      case 'service_binding':
        return client
          .getServiceBinding(resultsFor(serviceDocuments))
          .unlock({ bindingName: objectName }, lock_handle, {
            analyse: analyseException,
          });
    }
  };
  return answer(
    { tool: 'UnlockObjectLow', detail: 'terse' },
    async () => {
      const verdict = await sent();
      if (!verdict.ok) onFailure?.(verdict.getError());
      return verdict;
    },
    (value) => terseWrite(value, 200),
  );
}
