import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CheckObject Handler - Syntax check for ABAP objects via ADT API.
 *
 * A dispatcher: one branch runs per call, over the same family clients every
 * low-level CheckX handler in this migration uses. Each branch carries its
 * own `resultsFor(xDocuments)` and `analyseCheckTool`.
 *
 * **Why not `analyseCheck`.** A check tool's answer IS its findings. The
 * shipped `analyseCheck` turns a `chkrun:checkMessage` of type `E` into a
 * refusal, which makes a check that did its job — ran, found something, said
 * what — look like a call that failed. Before this migration these handlers
 * answered `return_response` every time, with `success` inside and the
 * findings beside it; a caller read the messages either way. That is the
 * behaviour restored here, in the new shape: `terseCheck` answers `ran`,
 * `status_text` and `messages`. A check that never ran (`notProcessed`) is
 * the one answer that is a failure: `analyseCheckTool` refuses it, beside
 * what `analyseException` refuses — an `exc:exception`, a non-2xx, a
 * connection that broke (#351).
 */

import {
  behaviorDefinitionDocuments,
  classDocuments,
  dataElementDocuments,
  ddlDocuments,
  domainDocuments,
  functionGroupDocuments,
  functionModuleDocuments,
  interfaceDocuments,
  metadataExtensionDocuments,
  packageDocuments,
  programDocuments,
  structureDocuments,
  tableDocuments,
  tableTypeDocuments,
} from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { CHECK_KINDS, type CheckKind } from '../../../lib/adtProjections';
import { acceptedOf } from '../../../lib/adtTypeCode';
import { answer, answerFailure } from '../../../lib/answer';
import { createAdtClient, variantOf } from '../../../lib/clients';
import { checkTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseCheckTool } from '../../../lib/strategies/checkRun';
import {
  type CheckedVersion,
  withProgramVersionOn,
} from '../../../lib/strategies/checkVersion';
import { detailOf } from '../../../lib/strategies/detail';
import {
  inCheckedGroupOn,
  withModuleGroup,
} from '../../../lib/strategies/functionModuleGroup';
import { project, terseCheck } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'CheckObjectLow',
  available_in: ['onprem', 'cloud'] as const,
  description: checkTool({
    tag: 'low-level',
    object: 'an ABAP repository object of any type',
    how: 'by its name and type, leaving it as it is',
  }),
  inputSchema: z.object({
    object_name: z.string().describe('Object name'),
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
        'metadata_extension',
      ])
      .describe('Object type'),
    source_code: z
      .string()
      .optional()
      .describe(
        'Source to check instead of the saved one (class, structure, ddl only); nothing is saved.',
      ),
    version: z
      .enum(['active', 'inactive'])
      .optional()
      .describe(
        "Version to check: 'active' or 'inactive' (default active). For a program, 'inactive' checks the inactive version, or the active version with your inactive includes when the program has no inactive version. For a function group, both values check the active version with your inactive function modules and includes; an inactive main program of the group is not checked.",
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type CheckObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The types whose check can take source that is not saved. */
const SOURCE_TYPES = ['class', 'structure', 'ddl'];

/**
 * The tool's boundary: `object_type` is one of the kinds the declared
 * variant serves (`CHECK_KINDS`), either case; past it, {@link checkObject} takes
 * the kind typed and checks it no more.
 */
export async function handleCheckObject(
  context: HandlerContext,
  args: CheckObjectArgs,
) {
  if (!args.object_name || !args.object_type) {
    return return_error(new Error('object_name and object_type are required'));
  }
  const variant = variantOf(context.connection);
  const kind = acceptedOf(args.object_type, CHECK_KINDS[variant]);
  if (kind === undefined) {
    return return_error(
      new Error(
        `Invalid object_type. Must be one of: ${CHECK_KINDS[variant].join(', ')}`,
      ),
    );
  }
  return checkObject(context, { ...args, object_type: kind });
}

/** One object of a kind checked at the tool's boundary. */
export async function checkObject(
  context: HandlerContext,
  args: Omit<CheckObjectArgs, 'object_type'> & { object_type: CheckKind },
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
  const {
    object_name,
    object_type,
    version = 'active',
    source_code,
  } = grouped.getResult().value;

  if (!object_name || !object_type) {
    return return_error(new Error('object_name and object_type are required'));
  }

  const objectType = object_type;

  const checkVersion =
    version.toLowerCase() === 'inactive' ? 'inactive' : 'active';
  let checkedVersion: CheckedVersion | undefined;

  if (source_code !== undefined && !SOURCE_TYPES.includes(objectType)) {
    return return_error(
      new Error(`source_code is checked only for: ${SOURCE_TYPES.join(', ')}`),
    );
  }

  // A function module is addressed under its group: GROUP|MODULE, as the
  // lock takes it.
  // Set for a function module only, and read only for one.
  let functionGroupName = '';
  let functionModuleName = '';
  if (objectType === 'function_module') {
    const [group, module] = object_name.toUpperCase().split('|');
    if (!group || !module) {
      return return_error(
        new Error('Function module name must be in format GROUP|FM_NAME'),
      );
    }
    functionGroupName = group;
    functionModuleName = module;
  }

  const objectName = object_name.toUpperCase();
  const detail = detailOf(args);
  const client = createAdtClient(connection, logger);

  return answer(
    {
      tool: 'CheckObjectLow',
      detail,
      beside: () =>
        checkedVersion === undefined ? undefined : { version: checkedVersion },
    },
    () => {
      switch (objectType) {
        case 'class':
          checkedVersion = checkVersion;
          return withAdtHeaders(context, 'class.check', (headers) =>
            client
              .getClass(resultsFor(classDocuments))
              .check(
                { className: objectName, source: source_code },
                checkVersion,
                { headers, analyse: analyseCheckTool },
              ),
          );
        case 'program':
          return withProgramVersionOn(
            client,
            objectName,
            checkVersion,
            (version) => {
              checkedVersion = version;
              return withAdtHeaders(context, 'program.check', (headers) =>
                client
                  .getProgram(resultsFor(programDocuments))
                  .check({ programName: objectName }, version, {
                    headers,
                    analyse: analyseCheckTool,
                  }),
              );
            },
          );
        case 'interface':
          checkedVersion = checkVersion;
          return withAdtHeaders(context, 'interface.check', (headers) =>
            client
              .getInterface(resultsFor(interfaceDocuments))
              .check({ interfaceName: objectName }, checkVersion, {
                headers,
                analyse: analyseCheckTool,
              }),
          );
        case 'function_group':
          // A function group is always checked active (#498).
          checkedVersion = 'active';
          return withAdtHeaders(context, 'functionGroup.check', (headers) =>
            client
              .getFunctionGroup(resultsFor(functionGroupDocuments))
              .check({ functionGroupName: objectName }, 'active', {
                headers,
                analyse: analyseCheckTool,
              }),
          );
        case 'table':
          checkedVersion = checkVersion;
          return withAdtHeaders(context, 'table.check', (headers) =>
            client
              .getTable(resultsFor(tableDocuments))
              .check({ tableName: objectName }, checkVersion, {
                headers,
                analyse: analyseCheckTool,
              }),
          );
        case 'table_type':
          checkedVersion = checkVersion;
          return withAdtHeaders(context, 'tableType.check', (headers) =>
            client
              .getTableType(resultsFor(tableTypeDocuments))
              .check({ tableTypeName: objectName }, checkVersion, {
                headers,
                analyse: analyseCheckTool,
              }),
          );
        case 'structure':
          checkedVersion = checkVersion;
          return withAdtHeaders(context, 'structure.check', (headers) =>
            client
              .getStructure(resultsFor(structureDocuments))
              .check(
                { structureName: objectName, source: source_code },
                checkVersion,
                { headers, analyse: analyseCheckTool },
              ),
          );
        case 'ddl':
          checkedVersion = checkVersion;
          return withAdtHeaders(context, 'ddl.check', (headers) =>
            client
              .getDdl(resultsFor(ddlDocuments))
              .check(
                { ddlName: objectName, source: source_code },
                checkVersion,
                { headers, analyse: analyseCheckTool },
              ),
          );
        case 'domain':
          checkedVersion = checkVersion;
          return withAdtHeaders(context, 'domain.check', (headers) =>
            client
              .getDomain(resultsFor(domainDocuments))
              .check({ domainName: objectName }, checkVersion, {
                headers,
                analyse: analyseCheckTool,
              }),
          );
        case 'data_element':
          checkedVersion = checkVersion;
          return withAdtHeaders(context, 'dataElement.check', (headers) =>
            client
              .getDataElement(resultsFor(dataElementDocuments))
              .check({ dataElementName: objectName }, checkVersion, {
                headers,
                analyse: analyseCheckTool,
              }),
          );
        case 'behavior_definition':
          checkedVersion = checkVersion;
          return withAdtHeaders(
            context,
            'behaviorDefinition.check',
            (headers) =>
              client
                .getBehaviorDefinition(resultsFor(behaviorDefinitionDocuments))
                .check({ name: objectName }, checkVersion, {
                  headers,
                  analyse: analyseCheckTool,
                }),
          );
        case 'metadata_extension':
          checkedVersion = checkVersion;
          return withAdtHeaders(context, 'metadataExtension.check', (headers) =>
            client
              .getMetadataExtension(resultsFor(metadataExtensionDocuments))
              .check({ name: objectName }, checkVersion, {
                headers,
                analyse: analyseCheckTool,
              }),
          );
        case 'function_module':
          // SAP ignores the group of the address (#2): the check is sent
          // after the module's metadata names the group given.
          return inCheckedGroupOn(
            client,
            functionGroupName,
            functionModuleName,
            () => {
              checkedVersion = checkVersion;
              return withAdtHeaders(
                context,
                'functionModule.check',
                (headers) =>
                  client
                    .getFunctionModule(resultsFor(functionModuleDocuments))
                    .check(
                      {
                        functionGroupName,
                        functionModuleName,
                      },
                      checkVersion,
                      { headers, analyse: analyseCheckTool },
                    ),
              );
            },
          );
        case 'package':
          // A package check runs on the active version, like every check.
          checkedVersion = 'active';
          return withAdtHeaders(context, 'package.check', (headers) =>
            client
              .getPackage(resultsFor(packageDocuments))
              .check({ packageName: objectName }, 'active', {
                headers,
                analyse: analyseCheckTool,
              }),
          );
      }
    },
    project(detail, terseCheck),
  );
}
