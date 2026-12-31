import type {
  IAdtError,
  IAdtHeaders,
  IAdtResponse,
  IAdtUpdateOptions,
} from '@mcp-abap-adt/interfaces-adt';
import type { IServerAdtClient } from '../../../lib/adtClientContract';
import type { AdtReading } from '../../../lib/strategies/reading';
/**
 * The compact update: one write under the lock the caller holds (spec §4.6).
 *
 * The caller locked the object itself (`HandlerWrite` lock) and passes the handle;
 * this sends the one write of its type under that handle — the `PUT` of the
 * source, the metadata document or the class include, or for a service binding
 * its one publication request — and answers SAP's result. Locking, unlocking,
 * checking and activating are the consumer's own calls.
 *
 * PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP and TABLE_TYPE write their
 * metadata document, and INCLUDE does with `part: 'metadata'`: `source_code`
 * is that whole document and is sent as given — a replace, so the caller
 * reads it (`HandlerRead` part `metadata`), changes it and passes all of it
 * back. `part` is taken by INCLUDE and ADOBE_FORM alone (`UPDATE_PARTS`);
 * any other type given one is refused before anything is sent. An
 * ADOBE_FORM names the part it writes (`updateAdobeFormPart`). A
 * CHECK_VARIANT is read, changed and written back
 * (`updateCheckVariantUnderLock`).
 *
 * Arguments arrive in the compact update's names and are translated here.
 */

import {
  classDocuments,
  dataElementDocuments,
  domainDocuments,
  functionGroupDocuments,
  includeDocuments,
  packageDocuments,
  serviceDefinitionDocuments,
  serviceDocuments,
  tableTypeDocuments,
  typeGroupDocuments,
} from '@mcp-abap-adt/adt-clients';
import {
  SERVICE_BINDING_VARIANT_MAP,
  type ServiceBindingVariant,
} from '@mcp-abap-adt/interfaces-adt';
import {
  type AdtObjectWith,
  adtOperation,
} from '../../../lib/adtHeaders/defaultPairs';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import {
  createAdtClient,
  createOnPremAdtClient,
  variantOf,
} from '../../../lib/clients';
import type { CompactUpdateArgs } from '../../../lib/compact/compactSchemas';
import {
  defineTool,
  type HandlerContext,
  type ToolArgs,
} from '../../../lib/handlers/interfaces';
import { connectionHoldingPackageLock } from '../../../lib/packageSessions';
import { analyseException, analysePublication } from '../../../lib/readings';
import { lockHeldHere, lockNotHeldWords } from '../../../lib/state/heldLocks';
import { project, terseWrite } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import type { ToolResultLike } from '../../../lib/toolResult';
import { return_error } from '../../../lib/utils';
import type { XmlRead } from '../../../lib/xml/tree';
import {
  type AdobeFormPartWrite,
  writeAdobeFormPart,
} from '../../adobe_form/low/adobeFormPartUnderLock';
import { updateCheckVariantUnderLock } from '../../atc/low/updateCheckVariantUnderLock';
import {
  handleUpdateBehaviorDefinition,
  TOOL_DEFINITION as UpdateBehaviorDefinition_Tool,
} from '../../behavior_definition/low/handleUpdateBehaviorDefinition';
import {
  handleUpdateClass,
  TOOL_DEFINITION as UpdateClass_Tool,
} from '../../class/low/handleUpdateClass';
import {
  handleUpdateDdl,
  TOOL_DEFINITION as UpdateDdl_Tool,
} from '../../ddl/low/handleUpdateDdl';
import {
  handleUpdateMetadataExtension,
  TOOL_DEFINITION as UpdateMetadataExtension_Tool,
} from '../../ddlx/low/handleUpdateMetadataExtension';
import {
  handleUpdateFunctionModule,
  TOOL_DEFINITION as UpdateFunctionModule_Tool,
} from '../../function/low/handleUpdateFunctionModule';
import {
  handleUpdateInterface,
  TOOL_DEFINITION as UpdateInterface_Tool,
} from '../../interface/low/handleUpdateInterface';
import {
  handleUpdateProgram,
  TOOL_DEFINITION as UpdateProgram_Tool,
} from '../../program/low/handleUpdateProgram';
import {
  handleUpdateStructure,
  TOOL_DEFINITION as UpdateStructure_Tool,
} from '../../structure/low/handleUpdateStructure';
import { patchTableSettingsUnderLock } from '../../table/high/handleUpdateTableSettings';
import {
  handleUpdateTable,
  TOOL_DEFINITION as UpdateTable_Tool,
} from '../../table/low/handleUpdateTable';
import { writeTextElementsUnderLock } from '../../text_elements/high/handleUpdateTextElements';

/** The object types the compact update writes, each one request under `lock_handle`. */
export const UNDER_LOCK_TYPES = [
  'PACKAGE',
  'DOMAIN',
  'DATA_ELEMENT',
  'FUNCTION_GROUP',
  'TABLE_TYPE',
  'TABLE',
  'STRUCTURE',
  'DDL',
  'SERVICE_DEFINITION',
  'SERVICE_BINDING',
  'CLASS',
  'LOCAL_TEST_CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
  'UNIT_TEST',
  'CDS_UNIT_TEST',
  'PROGRAM',
  'INCLUDE',
  'TYPE_GROUP',
  'ADOBE_FORM',
  'CHECK_VARIANT',
  'INTERFACE',
  'FUNCTION_MODULE',
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'METADATA_EXTENSION',
  'TABLE_SETTINGS',
  'PROGRAM_TEXT_ELEMENTS',
  'FUNCTION_GROUP_TEXT_ELEMENTS',
  'CLASS_TEXT_ELEMENTS',
] as const;

/** The text elements' types, each with the kind UpdateTextElements names. */
const TEXT_KINDS = {
  PROGRAM_TEXT_ELEMENTS: 'program',
  FUNCTION_GROUP_TEXT_ELEMENTS: 'function_group',
  CLASS_TEXT_ELEMENTS: 'class',
} as const;

/** The argument that names the object of each text elements kind. */
const NAME_FIELDS = {
  program: 'program_name',
  function_group: 'function_group_name',
  class: 'class_name',
} as const;

/**
 * The parts `HandlerWrite` update writes, per type that takes `part`: an
 * include's source or metadata, an Adobe form's metadata, layout or source
 * (its data provider) — the form's in the one order SAP keeps them.
 */
export const UPDATE_PARTS = {
  INCLUDE: ['source', 'metadata'],
  ADOBE_FORM: ['metadata', 'layout', 'source'],
} as const satisfies Readonly<Record<string, readonly string[]>>;

/** The types `part` is taken by. */
export const PART_TYPES = [
  'INCLUDE',
  'ADOBE_FORM',
] as const satisfies readonly (keyof typeof UPDATE_PARTS)[];

/**
 * The refusal of a `part` given where it is not taken, or of a part the
 * type has not; `undefined` when the call's part is one it takes.
 */
function partRefusal(args: Args): Error | undefined {
  if (args.part === undefined) return undefined;
  const type = String(args.object_type);
  const taker = PART_TYPES.find((member) => member === type);
  if (taker === undefined) {
    return new Error(
      `part is taken only by ${PART_TYPES.map((member) => `${member} (${UPDATE_PARTS[member].join(' or ')})`).join(', ')}; leave it out for ${type}`,
    );
  }
  const parts: readonly string[] = UPDATE_PARTS[taker];
  if (!parts.includes(args.part)) {
    return new Error(
      `part is ${parts.join(' or ')} for ${type}, not ${String(args.part)}`,
    );
  }
  return undefined;
}

/** HandlerWrite update's arguments, placed as its type's update reads them. */
type Args = CompactUpdateArgs;

/**
 * The writes a type delegates to: each the target tool's entry, so the
 * arguments are parsed with the target's own schema.
 */
const update = {
  BEHAVIOR_DEFINITION: defineTool(
    UpdateBehaviorDefinition_Tool,
    handleUpdateBehaviorDefinition,
  ).call,
  CLASS: defineTool(UpdateClass_Tool, handleUpdateClass).call,
  DDL: defineTool(UpdateDdl_Tool, handleUpdateDdl).call,
  METADATA_EXTENSION: defineTool(
    UpdateMetadataExtension_Tool,
    handleUpdateMetadataExtension,
  ).call,
  FUNCTION_MODULE: defineTool(
    UpdateFunctionModule_Tool,
    handleUpdateFunctionModule,
  ).call,
  INTERFACE: defineTool(UpdateInterface_Tool, handleUpdateInterface).call,
  PROGRAM: defineTool(UpdateProgram_Tool, handleUpdateProgram).call,
  STRUCTURE: defineTool(UpdateStructure_Tool, handleUpdateStructure).call,
  TABLE: defineTool(UpdateTable_Tool, handleUpdateTable).call,
} as const;

/** `source_code` and the source fields some types name otherwise. */
const source = (args: Args, field: TextField): string | undefined =>
  args[field] ?? args.source_code;

const text = (value: string | undefined): string | undefined =>
  value !== undefined && value !== '' ? value : undefined;

/** `value` when it is a non-empty string; else the error naming `field`. */
const requiredText = (
  field: string,
  value: string | undefined,
): string | Error => text(value) ?? new Error(`${field} is required`);

const upper = (value: string | undefined): string =>
  (value ?? '').toUpperCase();

const ANSWER = { tool: 'HandlerWrite', detail: 'terse' } as const;

/** The one write's answer, as every compact write answers it. */
const written = (
  call: () => Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>>,
) => answer(ANSWER, call, project('terse', terseWrite));

type AdtClient = IServerAdtClient;
export type IncludeWriter = {
  update(
    config: object,
    options: IAdtUpdateOptions & { headers: IAdtHeaders },
  ): Promise<IAdtResponse<AdtReading<XmlRead>, IAdtError>>;
};

/**
 * The class includes: the source argument each takes (beside `source_code`),
 * the object type of its `update`, and the accessor that writes it, under
 * the class's lock.
 */
/** The arguments of HandlerWrite update whose value is text. */
type TextField = {
  [K in keyof Args]-?: Args[K] extends string | undefined ? K : never;
}[keyof Args];

export const CLASS_INCLUDES: Record<
  string,
  [TextField, AdtObjectWith<'update'>, (client: AdtClient) => IncludeWriter]
> = {
  LOCAL_TEST_CLASS: [
    'test_class_code',
    'localTestClass',
    (c) => c.getLocalTestClass(resultsFor(classDocuments)),
  ],
  LOCAL_TYPES: [
    'local_types_code',
    'localTypes',
    (c) => c.getLocalTypes(resultsFor(classDocuments)),
  ],
  LOCAL_DEFINITIONS: [
    'definitions_code',
    'localDefinitions',
    (c) => c.getLocalDefinitions(resultsFor(classDocuments)),
  ],
  LOCAL_MACROS: [
    'macros_code',
    'localMacros',
    (c) => c.getLocalMacros(resultsFor(classDocuments)),
  ],
  UNIT_TEST: [
    'test_class_source',
    'localTestClass',
    (c) => c.getLocalTestClass(resultsFor(classDocuments)),
  ],
  CDS_UNIT_TEST: [
    'test_class_source',
    'localTestClass',
    (c) => c.getLocalTestClass(resultsFor(classDocuments)),
  ],
  BEHAVIOR_IMPLEMENTATION: [
    'implementation_code',
    'behaviorImplementation',
    (c) => c.getBehaviorImplementation(resultsFor(classDocuments)),
  ],
};

export async function handleUpdateUnderLock(
  context: HandlerContext,
  args: Args,
): Promise<ToolResultLike> {
  const partRefused = partRefusal(args);
  if (partRefused) return return_error(partRefused);
  // A service binding's lock may answer no handle (the binding open in an
  // editing session): its publication runs under the empty one.
  const emptyBindingHandle =
    args.object_type === 'SERVICE_BINDING' && args.lock_handle === '';
  const lockHandle = emptyBindingHandle ? '' : text(args.lock_handle);
  if (lockHandle === undefined) {
    return return_error(
      new Error(
        'lock_handle is required: lock the object with HandlerWrite lock first and pass the handle it answered.',
      ),
    );
  }
  if (!emptyBindingHandle && !lockHeldHere(context.heldLocks, lockHandle)) {
    return return_error(new Error(lockNotHeldWords(context.heldLocks)));
  }
  const { connection, logger } = context;
  const transportRequest = text(args.transport_request);
  const common = {
    lock_handle: lockHandle,
    transport_request: args.transport_request,
  } as const;
  const client = () => createAdtClient(connection, logger);
  const required = (
    field: string,
    value: string | undefined,
  ): Error | undefined =>
    text(value) === undefined ? new Error(`${field} is required`) : undefined;
  const transport = transportRequest ? { transportRequest } : {};

  switch (args.object_type) {
    case 'PACKAGE': {
      const missing = required('package_name', args.package_name);
      const sourceCode = requiredText('source_code', args.source_code);
      if (missing) return return_error(missing);
      if (typeof sourceCode !== 'string') return return_error(sourceCode);
      // The package lock lives in a session of its own over RFC; the write
      // runs in that session, where the handle is valid.
      return written(() =>
        withAdtHeaders(context, 'package.updateMetadata', (headers) =>
          createAdtClient(
            connectionHoldingPackageLock(connection, lockHandle),
            logger,
          )
            .getPackage(resultsFor(packageDocuments))
            .updateMetadata(
              { packageName: upper(args.package_name), ...transport },
              {
                headers,
                source: sourceCode,
                lockHandle,
                analyse: analyseException,
              },
            ),
        ),
      );
    }
    case 'DOMAIN': {
      const missing = required('domain_name', args.domain_name);
      const sourceCode = requiredText('source_code', args.source_code);
      if (missing) return return_error(missing);
      if (typeof sourceCode !== 'string') return return_error(sourceCode);
      return written(() =>
        withAdtHeaders(context, 'domain.updateMetadata', (headers) =>
          client()
            .getDomain(resultsFor(domainDocuments))
            .updateMetadata(
              { domainName: upper(args.domain_name), ...transport },
              {
                headers,
                source: sourceCode,
                lockHandle,
                analyse: analyseException,
              },
            ),
        ),
      );
    }
    case 'DATA_ELEMENT': {
      const missing = required('data_element_name', args.data_element_name);
      const sourceCode = requiredText('source_code', args.source_code);
      if (missing) return return_error(missing);
      if (typeof sourceCode !== 'string') return return_error(sourceCode);
      return written(() =>
        withAdtHeaders(context, 'dataElement.updateMetadata', (headers) =>
          client()
            .getDataElement(resultsFor(dataElementDocuments))
            .updateMetadata(
              {
                dataElementName: upper(args.data_element_name),
                ...transport,
              },
              {
                headers,
                source: sourceCode,
                lockHandle,
                analyse: analyseException,
              },
            ),
        ),
      );
    }
    case 'FUNCTION_GROUP': {
      const missing = required('function_group_name', args.function_group_name);
      const sourceCode = requiredText('source_code', args.source_code);
      if (missing) return return_error(missing);
      if (typeof sourceCode !== 'string') return return_error(sourceCode);
      return written(() =>
        withAdtHeaders(context, 'functionGroup.updateMetadata', (headers) =>
          client()
            .getFunctionGroup(resultsFor(functionGroupDocuments))
            .updateMetadata(
              {
                functionGroupName: upper(args.function_group_name),
                ...transport,
              },
              {
                headers,
                source: sourceCode,
                lockHandle,
                analyse: analyseException,
              },
            ),
        ),
      );
    }
    case 'TABLE_TYPE': {
      const name = text(args.table_type_name);
      const document = text(args.source_code);
      if (name === undefined) {
        return return_error(new Error('table_type_name is required'));
      }
      if (document === undefined) {
        return return_error(new Error('source_code is required'));
      }
      return answer(
        ANSWER,
        () =>
          withAdtHeaders(context, 'tableType.updateMetadata', (headers) =>
            client()
              .getTableType(resultsFor(tableTypeDocuments))
              .updateMetadata(
                { tableTypeName: name.toUpperCase(), ...transport },
                {
                  headers,
                  source: document,
                  lockHandle,
                  analyse: analyseException,
                },
              ),
          ),
        project('terse', terseWrite),
      );
    }
    case 'INCLUDE': {
      const name = text(args.include_name);
      const body = text(args.source_code);
      if (name === undefined) {
        return return_error(new Error('include_name is required'));
      }
      if (body === undefined) {
        return return_error(new Error('source_code is required'));
      }
      // An include is written on premise only (`ADT_TYPES_ONPREM`).
      const include = () =>
        createOnPremAdtClient(connection, logger).getInclude(
          resultsFor(includeDocuments),
        );
      const config = { includeName: name.toUpperCase(), ...transport };
      return answer(
        ANSWER,
        () =>
          args.part === 'metadata'
            ? withAdtHeaders(context, 'include.updateMetadata', (headers) =>
                include().updateMetadata(config, {
                  headers,
                  source: body,
                  lockHandle,
                  analyse: analyseException,
                }),
              )
            : withAdtHeaders(context, 'include.update', (headers) =>
                include().update(config, {
                  headers,
                  source: body,
                  lockHandle,
                  analyse: analyseException,
                }),
              ),
        project('terse', terseWrite),
      );
    }
    case 'TYPE_GROUP': {
      const name = text(args.type_group_name);
      const body = text(args.source_code);
      if (name === undefined) {
        return return_error(new Error('type_group_name is required'));
      }
      if (body === undefined) {
        return return_error(new Error('source_code is required'));
      }
      // A type group is written on premise only (`ADT_TYPES_ONPREM`; ABAP
      // cloud refuses its create `403` EU/519, measured).
      return answer(
        ANSWER,
        () =>
          withAdtHeaders(context, 'typeGroup.update', (headers) =>
            createOnPremAdtClient(connection, logger)
              .getTypeGroup(resultsFor(typeGroupDocuments))
              .update(
                { typeGroupName: name.toUpperCase(), ...transport },
                {
                  headers,
                  source: body,
                  lockHandle,
                  analyse: analyseException,
                },
              ),
          ),
        project('terse', terseWrite),
      );
    }
    case 'ADOBE_FORM':
      return updateAdobeFormPart(context, args, lockHandle);
    case 'CHECK_VARIANT':
      return updateCheckVariantUnderLock(context, args, lockHandle);
    case 'SERVICE_DEFINITION': {
      const missing = required(
        'service_definition_name',
        args.service_definition_name,
      );
      const sourceCode = requiredText('source_code', args.source_code);
      if (missing) return return_error(missing);
      if (typeof sourceCode !== 'string') return return_error(sourceCode);
      return written(() =>
        withAdtHeaders(context, 'serviceDefinition.update', (headers) =>
          client()
            .getServiceDefinition(resultsFor(serviceDefinitionDocuments))
            .update(
              {
                serviceDefinitionName: upper(args.service_definition_name),
                ...transport,
              },
              {
                headers,
                source: sourceCode,
                lockHandle,
                analyse: analyseException,
              },
            ),
        ),
      );
    }
    case 'SERVICE_BINDING': {
      const missing =
        required('service_binding_name', args.service_binding_name) ??
        required('desired_publication_state', args.desired_publication_state) ??
        required('binding_variant', args.binding_variant);
      if (missing) return return_error(missing);
      const state = args.desired_publication_state;
      if (state !== 'published' && state !== 'unpublished') {
        return return_error(
          new Error('desired_publication_state is published or unpublished'),
        );
      }
      const variants: Readonly<
        Record<string, { serviceType: 'odatav2' | 'odatav4' } | undefined>
      > = SERVICE_BINDING_VARIANT_MAP;
      const variant = variants[String(args.binding_variant)];
      if (variant === undefined) {
        return return_error(
          new Error(
            `binding_variant is one of ${Object.keys(SERVICE_BINDING_VARIANT_MAP).join(', ')}`,
          ),
        );
      }
      const { serviceType } = variant;
      if (serviceType === 'odatav2') {
        const noName = required('service_name', args.service_name);
        if (noName) return return_error(noName);
      }
      const bindingName = String(args.service_binding_name)
        .trim()
        .toUpperCase();
      return written(() =>
        withAdtHeaders(context, 'serviceBinding.update', (headers) =>
          client()
            .getServiceBinding(resultsFor(serviceDocuments))
            .update(
              serviceType === 'odatav2'
                ? {
                    bindingName,
                    desiredPublicationState: state,
                    serviceType,
                    serviceName: String(args.service_name).trim().toUpperCase(),
                    serviceVersion: String(
                      args.service_version ?? '0001',
                    ).trim(),
                  }
                : {
                    bindingName,
                    desiredPublicationState: state,
                    serviceType,
                  },
              // The publication takes no lock handle (adt-clients 48: a
              // lock-free write); the lock around it stays the caller's.
              {
                headers,
                timeout: 0,
                analyse: analysePublication,
              },
            ),
        ),
      );
    }
    case 'LOCAL_TEST_CLASS':
    case 'LOCAL_TYPES':
    case 'LOCAL_DEFINITIONS':
    case 'LOCAL_MACROS':
    case 'UNIT_TEST':
    case 'CDS_UNIT_TEST':
    case 'BEHAVIOR_IMPLEMENTATION': {
      const [field, includeType, include] = CLASS_INCLUDES[args.object_type];
      const missing = required('class_name', args.class_name);
      const body = requiredText(field, source(args, field));
      if (missing) return return_error(missing);
      if (typeof body !== 'string') return return_error(body);
      return written(() =>
        withAdtHeaders(
          context,
          adtOperation(includeType, 'update'),
          (headers) =>
            include(client()).update(
              { className: upper(args.class_name), ...transport },
              {
                headers,
                source: body,
                lockHandle,
                analyse: analyseException,
              },
            ),
        ),
      );
    }
    case 'TABLE':
      return update.TABLE(context, {
        ...common,
        table_name: args.table_name,
        ddl_code: source(args, 'ddl_code'),
      });
    case 'STRUCTURE':
      return update.STRUCTURE(context, {
        ...common,
        structure_name: args.structure_name,
        ddl_code: source(args, 'ddl_code'),
      });
    case 'DDL':
      return update.DDL(context, {
        ...common,
        ddl_name: args.ddl_name,
        ddl_source: source(args, 'ddl_source'),
      });
    case 'CLASS':
      return update.CLASS(context, {
        ...common,
        class_name: args.class_name,
        source_code: args.source_code,
      });
    case 'PROGRAM':
      return update.PROGRAM(context, {
        ...common,
        program_name: args.program_name,
        source_code: args.source_code,
      });
    case 'INTERFACE':
      return update.INTERFACE(context, {
        ...common,
        interface_name: args.interface_name,
        source_code: args.source_code,
      });
    case 'FUNCTION_MODULE':
      return update.FUNCTION_MODULE(context, {
        ...common,
        function_module_name: args.function_module_name,
        function_group_name: args.function_group_name,
        source_code: args.source_code,
      });
    case 'BEHAVIOR_DEFINITION':
      return update.BEHAVIOR_DEFINITION(context, {
        ...common,
        name: args.name,
        source_code: args.source_code,
      });
    case 'METADATA_EXTENSION':
      return update.METADATA_EXTENSION(context, {
        ...common,
        name: args.name,
        source_code: args.source_code,
      });
    case 'TABLE_SETTINGS': {
      // The settings' write under the settings' lock: the read, the patch
      // (`patchTableSettings`) and the guarded PUT, nothing else.
      const name = text(args.table_name);
      if (name === undefined) {
        return return_error(new Error('table_name is required'));
      }
      if (
        args.is_writable_by_amdp !== undefined &&
        variantOf(connection) !== 'cloud'
      ) {
        return return_error(
          new Error(
            'is_writable_by_amdp is a cloud setting; leave it out on this system',
          ),
        );
      }
      return answer(
        ANSWER,
        () =>
          patchTableSettingsUnderLock(
            context,
            {
              table_name: name,
              transport_request: args.transport_request,
              data_class: args.data_class,
              size_category: args.size_category,
              buffering: args.buffering,
              storage_type: args.storage_type,
              sharing_type: args.sharing_type,
              load_unit: args.load_unit,
              translation: args.translation,
              logging_enabled: args.logging_enabled,
              is_writable_by_amdp: args.is_writable_by_amdp,
              activate: false,
            },
            lockHandle,
          ),
        project('terse', terseWrite),
      );
    }
    case 'PROGRAM_TEXT_ELEMENTS':
    case 'FUNCTION_GROUP_TEXT_ELEMENTS':
    case 'CLASS_TEXT_ELEMENTS': {
      // The text elements' one operation under their lock: one PUT per part
      // given, each its whole list.
      const kind = TEXT_KINDS[args.object_type];
      const name = text(
        kind === 'program'
          ? args.program_name
          : kind === 'function_group'
            ? args.function_group_name
            : args.class_name,
      );
      if (name === undefined) {
        return return_error(new Error(`${NAME_FIELDS[kind]} is required`));
      }
      if (
        kind === 'class' &&
        (args.selections !== undefined || args.headings !== undefined)
      ) {
        return return_error(new Error('A class has text symbols only'));
      }
      return answer(
        ANSWER,
        () =>
          writeTextElementsUnderLock(
            context,
            {
              object_kind: kind,
              object_name: name,
              symbols: args.symbols,
              selections: args.selections,
              headings: args.headings,
              transport_request: args.transport_request,
            },
            lockHandle,
          ),
        project('terse', terseWrite),
      );
    }
    default:
      return return_error(
        new Error(
          `Unsupported update for object_type: ${String(args.object_type)}`,
        ),
      );
  }
}

/**
 * An Adobe form's one write under the caller's lock (`writeAdobeFormPart`),
 * `part` required: its metadata document as read back (`source_code`), its
 * layout (`layout`) or its data provider (`data_provider`), each checked
 * against what SAP kept. The form is written on premise only
 * (`ADT_TYPES_ONPREM`); the order of the calls is the caller's.
 */
async function updateAdobeFormPart(
  context: HandlerContext,
  args: Args,
  lockHandle: string,
): Promise<ToolResultLike> {
  const adobeFormName = text(args.adobe_form_name);
  if (adobeFormName === undefined) {
    return return_error(new Error('adobe_form_name is required'));
  }
  const target = {
    adobeFormName,
    lockHandle,
    transportRequest: text(args.transport_request),
  };
  const write = (part: AdobeFormPartWrite) =>
    answer(
      ANSWER,
      () => writeAdobeFormPart(context, part),
      project<string | undefined, 'SUCCESS' | undefined>('terse', terseWrite),
    );
  switch (args.part) {
    case undefined:
      return return_error(
        new Error(
          `part is required for ADOBE_FORM: ${UPDATE_PARTS.ADOBE_FORM.join(', ')}, written in that order`,
        ),
      );
    case 'metadata': {
      const content = text(args.source_code);
      return content === undefined
        ? return_error(
            new Error(
              'source_code is required: the whole metadata document, as HandlerRead part metadata read it',
            ),
          )
        : write({ ...target, part: 'metadata', content });
    }
    case 'layout': {
      const content = text(args.layout);
      return content === undefined
        ? return_error(new Error('layout is required: the whole XDP document'))
        : write({ ...target, part: 'layout', content });
    }
    case 'source': {
      const dataProvider = text(args.data_provider);
      return dataProvider === undefined
        ? return_error(
            new Error(
              'data_provider is required: the service definition the form reads its data from',
            ),
          )
        : write({ ...target, part: 'source', dataProvider });
    }
  }
}
