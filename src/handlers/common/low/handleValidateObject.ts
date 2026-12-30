import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ValidateObject Handler - Validate ABAP object name via ADT API
 *
 * A dispatcher, not an object family of its own: one branch runs per call,
 * over the same family clients every other `validate` handler in this
 * migration uses. Each branch carries its own `resultsFor(xDocuments)` and
 * `analyseException`.
 *
 * **A name that is not admissible is an answer, not a failure.** Two families
 * of validation answer differently — class, domain and table refuse a taken
 * name with HTTP 400 and an `exc:exception`, while DDL and function groups
 * answer 200 with `SEVERITY=ERROR` — and only the first is a failed call.
 * `analyseException` draws exactly that line. For a while these handlers
 * carried `analyseValidation`, which refuses on the body verdict too, so
 * asking whether a name was free and hearing "no" came back as an error;
 * the pre-migration handlers answered `success: result.valid` with the
 * reason beside it, and the creates that call `validate` first ignored its
 * verdict entirely. `terseValidation` carries it now, as `admissible`.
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
  functionModuleDocuments,
  includeDocuments,
  interfaceDocuments,
  metadataExtensionDocuments,
  packageDocuments,
  programDocuments,
  structureDocuments,
  tableDocuments,
  tableTypeDocuments,
  typeGroupDocuments,
} from '@mcp-abap-adt/adt-clients';
import { VALIDATE_KINDS, type ValidateKind } from '../../../lib/adtProjections';
import { acceptedOf } from '../../../lib/adtTypeCode';
import { answer } from '../../../lib/answer';
import {
  createAdtClient,
  createOnPremAdtClient,
  variantOf,
} from '../../../lib/clients';
import { validateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { detailOf } from '../../../lib/strategies/detail';
import { project, terseValidation } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';
import type { XmlRead } from '../../../lib/xml/tree';

export const TOOL_DEFINITION = {
  name: 'ValidateObjectLow',
  available_in: ['onprem', 'cloud'] as const,
  description: validateTool({
    tag: 'low-level',
    object: 'the name of a new ABAP object of the type named',
    how: ', whether it is valid and free',
  }),
  inputSchema: z.object({
    object_name: z.string().describe('Object name to validate'),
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
      ])
      .describe(
        "Object type: 'class', 'program', 'interface', 'function_group', 'function_module' (object_name GROUP|MODULE), 'table', 'structure', 'ddl', 'domain', 'data_element', 'package', 'behavior_definition', 'behavior_implementation', 'metadata_extension'",
      ),
    super_package: z
      .string()
      .optional()
      .describe('Super package (package validation).'),
    superclass: z
      .string()
      .optional()
      .describe('Superclass name (class validation).'),
    behavior_definition: z
      .string()
      .optional()
      .describe(
        'Optional behavior definition name (required for behavior_implementation validation)',
      ),
    root_entity: z
      .string()
      .optional()
      .describe(
        'Root entity name (required for behavior_definition validation)',
      ),
    implementation_type: z
      .string()
      .optional()
      .describe(
        "Implementation type: 'Managed', 'Unmanaged', or 'External' (required for behavior_definition validation)",
      ),
    package_name: z
      .string()
      .optional()
      .describe(
        'Package of the object. Required for program, include, behavior_implementation and metadata_extension (and for behavior_definition with its other fields); elsewhere optional, used for a name in a namespace (/NS/…).',
      ),
    description: z
      .string()
      .optional()
      .describe(
        'Description sent with the validation. Required for function_module, metadata_extension and behavior_definition; elsewhere optional.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type ValidateObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

type ImplementationType = 'Managed' | 'Unmanaged' | 'Abstract' | 'Projection';
const VALID_IMPLEMENTATION_TYPES: ImplementationType[] = [
  'Managed',
  'Unmanaged',
  'Abstract',
  'Projection',
];

/**
 * Main handler for ValidateObject MCP tool
 */
/**
 * The tool's boundary: `object_type` is one of the kinds the declared
 * variant serves (`VALIDATE_KINDS`), either case; past it, {@link validateObject} takes
 * the kind typed and checks it no more.
 */
export async function handleValidateObject(
  context: HandlerContext,
  args: ValidateObjectArgs,
) {
  if (!args.object_name || !args.object_type) {
    return return_error(new Error('object_name and object_type are required'));
  }
  const variant = variantOf(context.connection);
  const kind = acceptedOf(args.object_type, VALIDATE_KINDS[variant]);
  if (kind === undefined) {
    return return_error(
      new Error(
        `Invalid object_type. Must be one of: ${VALIDATE_KINDS[variant].join(', ')}`,
      ),
    );
  }
  return validateObject(context, { ...args, object_type: kind });
}

/** The names of `args` left out or empty, in their order. */
function missingOf(args: Readonly<Record<string, string | undefined>>) {
  return Object.entries(args)
    .filter(([, value]) => !value)
    .map(([name]) => name);
}

/** One object of a kind checked at the tool's boundary. */
export async function validateObject(
  context: HandlerContext,
  args: Omit<ValidateObjectArgs, 'object_type'> & { object_type: ValidateKind },
) {
  const { connection, logger } = context;
  const {
    object_name,
    object_type,
    package_name,
    description,
    behavior_definition,
    root_entity,
    implementation_type,
    super_package,
    superclass,
  } = args;

  if (!object_name || !object_type) {
    return return_error(new Error('object_name and object_type are required'));
  }

  const normalizedType = object_type;

  // Family-specific required-argument checks. These stay ahead of the client
  // call, exactly where they lived before this migration: `validate()`'s
  // signature does not itself enforce them, so a request missing them would
  // otherwise reach the wire only to be refused there.
  let normalizedImplementationType: ImplementationType | undefined;
  if (normalizedType === 'behavior_definition') {
    if (!package_name || !description || !root_entity || !implementation_type) {
      const missing = missingOf({
        package_name,
        description,
        root_entity,
        implementation_type,
      });
      return return_error(
        new Error(
          `Behavior definition validation requires package_name, description, root_entity and implementation_type; missing: ${missing.join(', ')}`,
        ),
      );
    }
    const spelled =
      implementation_type.charAt(0).toUpperCase() +
      implementation_type.slice(1).toLowerCase();
    normalizedImplementationType = VALID_IMPLEMENTATION_TYPES.find(
      (known) => known === spelled,
    );
    if (normalizedImplementationType === undefined) {
      return return_error(
        new Error(
          `Invalid implementationType. Must be one of: ${VALID_IMPLEMENTATION_TYPES.join(', ')}`,
        ),
      );
    }
  }
  // A program's or an include's validation names its package: SAP's program
  // validation, which serves includes too, refuses an empty one (SEDI_ADT
  // 003). A call without it is refused before anything is sent.
  if (
    (normalizedType === 'program' || normalizedType === 'include') &&
    !package_name
  ) {
    return return_error(
      new Error(
        `${normalizedType === 'program' ? 'Program' : 'Include'} validation requires package_name; missing: package_name`,
      ),
    );
  }
  if (normalizedType === 'behavior_implementation' && !package_name) {
    return return_error(
      new Error('Behavior implementation validation requires package_name'),
    );
  }
  if (
    (normalizedType === 'metadata_extension' || normalizedType === 'ddlx/ex') &&
    (!package_name || !description)
  ) {
    const missing = missingOf({ description, package_name });
    return return_error(
      new Error(
        `Metadata extension validation requires description and package_name; missing: ${missing.join(', ')}`,
      ),
    );
  }

  // A function module is addressed under its group: GROUP|MODULE, as the
  // lock takes it, and its validation states a description: SAP answers
  // `400` without one (measured), so a call without it is refused before
  // anything is sent.
  // Set for a function module only, and read only for one.
  let functionGroupName = '';
  let functionModuleName = '';
  let functionModuleDescription = '';
  if (normalizedType === 'function_module') {
    if (!description) {
      return return_error(
        new Error(
          'Function module validation requires description; missing: description',
        ),
      );
    }
    functionModuleDescription = description;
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
  // An empty string collapses to absent, the same as every field the old
  // handler guarded with `|| undefined` — an empty `package_name` or
  // `description` reaching the wire is not the same request as the field
  // being left out, and the old handler never sent the former.
  const packageName = package_name || undefined;
  const normalizedDescription = description || undefined;
  // The description where one was given, its key left out otherwise: a
  // create config's `description` is `string` (interfaces-adt 33), so an
  // identity takes the key or nothing.
  const described =
    normalizedDescription === undefined
      ? {}
      : { description: normalizedDescription };

  return answer(
    { tool: 'ValidateObjectLow', detail },
    () => {
      switch (normalizedType) {
        case 'program':
          // A program is validated on premise only (`ADT_TYPES_ONPREM`).
          return createOnPremAdtClient(connection, logger)
            .getProgram(resultsFor(programDocuments))
            .validate(
              {
                programName: objectName,
                // Required for a program and an include, refused above when absent.
                packageName: packageName ?? '',
                ...described,
              },
              { analyse: analyseException },
            );
        case 'include':
          // An include is validated on premise only (`ADT_TYPES_ONPREM`).
          return createOnPremAdtClient(connection, logger)
            .getInclude(resultsFor(includeDocuments))
            .validate(
              {
                includeName: objectName,
                // Required for a program and an include, refused above when absent.
                packageName: packageName ?? '',
                ...described,
              },
              { analyse: analyseException },
            );
        case 'type_group':
          // Validated on both kinds (both tables list it): a free name
          // answers an empty `200`, a taken or too long one `400`
          // (adt-clients' ERRATA, "Type groups").
          return client.getTypeGroup(resultsFor(typeGroupDocuments)).validate(
            {
              typeGroupName: objectName,
              packageName,
              description: normalizedDescription,
            },
            { analyse: analyseException },
          );
        case 'adobe_form':
          // An Adobe form is validated on premise only (`ADT_TYPES_ONPREM`):
          // a free name answers `CHECK_RESULT` `X` (adt-clients' AdtAdobeForm).
          return createOnPremAdtClient(connection, logger)
            .getAdobeForm(resultsFor(adobeFormDocuments))
            .validate(
              {
                adobeFormName: objectName,
                packageName,
                description: normalizedDescription,
              },
              { analyse: analyseException },
            );
        case 'check_variant':
          // A check variant is validated on premise only (`ADT_TYPES_ONPREM`):
          // a free name answers `CHECK_RESULT` `X`, one a classic variant
          // has `400` (measured).
          return createOnPremAdtClient(connection, logger)
            .getCheckVariant(resultsFor(checkVariantDocuments))
            .validate(
              { checkVariantName: objectName, packageName, ...described },
              { analyse: analyseException },
            );
        case 'table_type':
          return client.getTableType(resultsFor(tableTypeDocuments)).validate(
            {
              tableTypeName: objectName,
              packageName,
              description: normalizedDescription,
            },
            { analyse: analyseException },
          );
        case 'class':
          return client.getClass(resultsFor(classDocuments)).validate(
            {
              className: objectName,
              packageName,
              description: normalizedDescription,
              superclass: superclass || undefined,
            },
            { analyse: analyseException },
          );
        case 'interface':
          return client.getInterface(resultsFor(interfaceDocuments)).validate(
            {
              interfaceName: objectName,
              packageName,
              ...described,
            },
            { analyse: analyseException },
          );
        case 'function_group':
          return client
            .getFunctionGroup(resultsFor(functionGroupDocuments))
            .validate(
              {
                functionGroupName: objectName,
                packageName,
                ...described,
              },
              { analyse: analyseException },
            );
        case 'function_module':
          return client
            .getFunctionModule(resultsFor(functionModuleDocuments))
            .validate(
              {
                functionGroupName,
                functionModuleName,
                description: functionModuleDescription,
              },
              { analyse: analyseException },
            );
        case 'table':
          return client.getTable(resultsFor(tableDocuments)).validate(
            {
              tableName: objectName,
              packageName,
              description: normalizedDescription,
            },
            { analyse: analyseException },
          );
        case 'structure':
          return client.getStructure(resultsFor(structureDocuments)).validate(
            {
              structureName: objectName,
              packageName,
              ...described,
            },
            { analyse: analyseException },
          );
        case 'ddl':
          return client.getDdl(resultsFor(ddlDocuments)).validate(
            {
              ddlName: objectName,
              packageName,
              description: normalizedDescription,
            },
            { analyse: analyseException },
          );
        case 'domain':
          return client.getDomain(resultsFor(domainDocuments)).validate(
            {
              domainName: objectName,
              packageName,
              description: normalizedDescription,
            },
            { analyse: analyseException },
          );
        case 'data_element':
          return client
            .getDataElement(resultsFor(dataElementDocuments))
            .validate(
              {
                dataElementName: objectName,
                packageName,
                description: normalizedDescription,
              },
              { analyse: analyseException },
            );
        case 'package':
          return client.getPackage(resultsFor(packageDocuments)).validate(
            {
              packageName: objectName,
              superPackage: super_package
                ? super_package.toUpperCase()
                : undefined,
              description: normalizedDescription,
            },
            { analyse: analyseException },
          );
        case 'behavior_definition':
          return client
            .getBehaviorDefinition(resultsFor(behaviorDefinitionDocuments))
            .validate(
              {
                name: objectName,
                packageName,
                ...described,
                rootEntity: root_entity,
                implementationType: normalizedImplementationType,
              },
              { analyse: analyseException },
            );
        case 'behavior_implementation':
          // A behavior implementation IS a class (`BDEF/BDO`'s implementation
          // is an ABAP class carrying `FOR BEHAVIOR OF`), so it reads back
          // through `classDocuments` — see adt-clients' own
          // `behaviorImplementation/types.ts`.
          return client
            .getBehaviorImplementation(resultsFor(classDocuments))
            .validate(
              {
                className: objectName,
                // Required for a behavior implementation, refused above when absent.
                packageName: packageName ?? '',
                behaviorDefinition: behavior_definition || '',
                ...(normalizedDescription
                  ? { description: normalizedDescription }
                  : {}),
              },
              { analyse: analyseException },
            );
        case 'metadata_extension':
        case 'ddlx/ex':
          return client
            .getMetadataExtension(resultsFor(metadataExtensionDocuments))
            .validate(
              {
                name: objectName,
                ...described,
                packageName,
              },
              { analyse: analyseException },
            );
      }
    },
    project(
      detail,
      normalizedType === 'type_group'
        ? terseTypeGroupValidation
        : terseValidation,
    ),
  );
}

/**
 * A type group's validation, read by its status (adt-clients' ERRATA, "Type
 * groups"): a free name answers an empty `200`, not a `CHECK_RESULT`
 * document, and a taken or too long one `400 InvalidTypeGroupName`, which is
 * the call's failure before this reads anything. So a `2xx` is admissible.
 */
function terseTypeGroupValidation(value: XmlRead, status: number) {
  return terseValidation(value, status) ?? { admissible: true };
}
