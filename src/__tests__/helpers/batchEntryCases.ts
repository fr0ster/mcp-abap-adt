/**
 * The sample calls that prove `tools/batch-handlers.json`, entry by entry
 * (`BATCH_ENTRY_CASES`: the compact sets' tools, the only ones the table
 * lists), and the full set's beside them (`SAMPLE_CALLS`):
 * `oneRequestPerEntry.test.ts` runs each against a counting connection and
 * requires exactly one request; `batchHandlers.test.ts` requires every entry
 * to be admitted by at least one case, and every value an entry's `equals`
 * names to be sampled.
 *
 * A case may carry `body`: the answer to its one request when the handler
 * needs a document of that shape to finish (a document of another shape would
 * end the call before it shows what it sends next).
 */

import { batchEntries } from '../../lib/batch/eligibility';
import { structureDocument } from '../unit/ddicFields/elementInfoStandIn';
import {
  SETTINGS_MEDIA_TYPE,
  settingsDocument,
} from '../unit/tableSettings/settingsStandIn';
import { corpusBody } from './adtCorpus';
import { traceListOf } from './traceEntry';
import { versionFeedOf } from './versionFeed';

export interface BatchEntryCase {
  tool: string;
  args: Record<string, unknown>;
  /** The connection the case runs over; `http` when not given. */
  connection?: 'http' | 'rfc';
  /** The answer's body, when the handler needs one of its own shape. */
  body?: string;
  /** The answer's headers, when the handler reads one (a run's `location`). */
  headers?: Record<string, string>;
  /** The call's own requests chain (a `chain` entry): proven in and out of batch mode instead. */
  chained?: true;
  /** For a chained call: `METHOD path` (lower case, no query) → the corpus exchange SAP answers it with. */
  corpus?: Readonly<Record<string, string>>;
  /** For a chained call: `METHOD path` (lower case, no query) → the document SAP answers it with, where the corpus holds none. */
  documents?: Readonly<Record<string, string>>;
  /** For a chained call: the user the request states it is logged on as, where the call reads whose the object is. */
  login?: string;
}

const LOCK_HANDLE = 'LOCK_HANDLE_PLACEHOLDER';

/** The element info of a structure with a field typed by a structure: read, then that structure's. */
const NESTED_FIELDS: Readonly<Record<string, string>> = {
  'GET /sap/bc/adt/ddic/elementinfo': structureDocument('tab_a', 'stru_in'),
};

/**
 * A stored ATC result whose worklist left objects out (#497, the corpus's
 * `atc-result-texts-left-out`): its five steps — the result, the worklist
 * created and loaded, the worklist, its set of kind ALL.
 */
const ATC_RESULT_ID = '0CC47A1E68C11FE1BDF34303C57655CB';
const ATC_RESULT_WORKLIST = '0cc47a1e68c11fe280e75eab7a1635ce';
const ATC_RESULT_CORPUS = {
  [`GET /sap/bc/adt/atc/results/${ATC_RESULT_ID.toLowerCase()}`]:
    'atc-result-texts-left-out--01-results-0cc47a1e68c11fe1bdf34303c57655cb',
  'POST /sap/bc/adt/atc/worklists':
    'atc-result-texts-left-out--02-atc-worklists',
  [`PUT /sap/bc/adt/atc/result/worklist/${ATC_RESULT_WORKLIST}/${ATC_RESULT_ID.toLowerCase()}`]:
    'atc-result-texts-left-out--03-result-worklist-0cc47a1e68c11fe280e75eab7a1635ce',
  [`GET /sap/bc/adt/atc/worklists/${ATC_RESULT_WORKLIST}`]:
    'atc-result-texts-left-out--04-worklists-0cc47a1e68c11fe280e75eab7a1635ce',
  [`GET /sap/bc/adt/atc/worklists/${ATC_RESULT_WORKLIST}/00000000000000000000000000000000`]:
    'atc-result-texts-left-out--05-worklists-0cc47a1e68c11fe280e75eab7a1635ce-all',
};

/**
 * The function module of the corpus metadata document the harness answers
 * (`read-metadata-function-module--01`), at the group it states.
 */
const CORPUS_MODULE = {
  function_module_name: 'Z_MCP_SHR_FM',
  function_group_name: 'ZMCP_SHR_FGRP',
};
const TRANSPORT = 'XXXK900001';
/** The arguments naming the object of each per-type version tool. */
const VERSION_NAMES: Readonly<Record<string, Record<string, string>>> = {
  Class: { class_name: 'ZCL_A' },
  Program: { program_name: 'PROG_A' },
  Interface: { interface_name: 'INTF_A' },
  FunctionModule: CORPUS_MODULE,
  Table: { table_name: 'TAB_A' },
  Structure: { structure_name: 'STRU_A' },
  Ddl: { ddl_name: 'DDL_A' },
  BehaviorDefinition: { behavior_definition_name: 'BDEF_A' },
  MetadataExtension: { metadata_extension_name: 'DDLX_A' },
};
/** SAP's side of an object of two versions: its feed at `resource`, and each version's content. */
const versionsAt = (resource: string): Readonly<Record<string, string>> => {
  const feed = `/sap/bc/adt/${resource}/versions`;
  return {
    [`GET ${feed}`]: versionFeedOf(feed, ['00001', '00002']),
    [`GET ${feed}/20260101000000/00001/content`]: '* one',
    [`GET ${feed}/20260101000000/00002/content`]: '* two',
  };
};
const CLASS_VERSIONS = versionsAt('oo/classes/zcl_a/includes/main');

const INACTIVE_OBJECTS =
  '<?xml version="1.0" encoding="utf-8"?><ioc:inactiveObjects xmlns:ioc="http://www.sap.com/abapxml/inactiveCtsObjects"/>';
const OBJECT_STRUCTURE =
  '<?xml version="1.0" encoding="utf-8"?><projectexplorer:objectstructure xmlns:projectexplorer="http://www.sap.com/adt/projectexplorer"/>';
/** A node level with objects and child nodes: a reader that walked them would send more. */
/** The check catalogue, one read: the defaults are asked only of a check with parameters. */
const ATC_CHECKS_CORPUS: Readonly<Record<string, string>> = {
  'GET /sap/bc/adt/atc/checkvariants/formtemplate':
    'atc-check-catalogue--01-formtemplate',
};
/** A repository check variant ADT serves. */
const CHECK_VARIANT_CORPUS: Readonly<Record<string, string>> = {
  'GET /sap/bc/adt/atc/checkvariants/sap_cp_readiness':
    'atc-check-variant-repository--01-checkvariants-sap_cp_readiness',
};

/** A check variant of the stand's user, written under the lock given. */
const OWN_CHECK_VARIANT_CORPUS: Readonly<Record<string, string>> = {
  'GET /sap/bc/adt/atc/checkvariants/zmcp_own_checks':
    'atc-check-variant-own--01-checkvariants-zmcp_own_checks',
};

const NODE_LEVEL = corpusBody(
  'read-package-contents-structure--01-nodestructure',
);
const ACTIVATED = corpusBody('activation-success-verdict--01-activation');
const CHECKED = corpusBody('check-success-verdict--01-checkrun');
const DELETED = corpusBody('delete-success--01-deletion-delete');
const UNIT_RESULT = corpusBody(
  'unittest-run-passing--03-results-fa53c505dd7b1fd1abb8599833a05d44',
);
const DELETABLE = corpusBody('deletion-check-allows--01-deletion-check');
const NAME_FREE = corpusBody(
  'validation-name-free-class--01-validation-objectname',
);
const TRANSPORT_DOCUMENT =
  '<?xml version="1.0" encoding="utf-8"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="XXXK900001"><tm:request tm:number="XXXK900001"/></tm:root>';

/** A transaction's object properties, the shape ADT answers. */
const TRANSACTION_PROPERTIES =
  '<?xml version="1.0" encoding="utf-8"?><opr:objectProperties xmlns:opr="http://www.sap.com/adt/objectproperties"><opr:object text="Transaction text" name="TRAN_A" package="PKG_A" type="TRAN/T" expandable="true"/><opr:property facet="TYPE" name="TRAN/T" displayName="Type"/></opr:objectProperties>';

/** A message class document holding message `001`, the shape ADT answers. */
const MESSAGE_CLASS_DOCUMENT =
  '<?xml version="1.0" encoding="utf-8"?><mc:messageClass xmlns:mc="http://www.sap.com/adt/MessageClass" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="MSAG_A"><mc:messages mc:msgno="001" mc:msgtext="Text" mc:selfexplainatory="false"/></mc:messageClass>';

/** The `Get<Type>` reads with a `part`: each part one request. */
const PART_READS: Array<[string, Record<string, unknown>]> = [
  ['GetClass', { class_name: 'CLAS_A' }],
  ['GetInterface', { interface_name: 'INTF_A' }],
  ['GetProgram', { program_name: 'PROG_A' }],
  ['GetTable', { table_name: 'TAB_A' }],
  ['GetStructure', { structure_name: 'STRU_A' }],
  ['GetDdl', { ddl_name: 'DDL_A' }],
  ['GetServiceDefinition', { service_definition_name: 'SRVD_A' }],
  ['GetServiceBinding', { service_binding_name: 'SRVB_A' }],
  ['GetBehaviorDefinition', { behavior_definition_name: 'BDEF_A' }],
  ['GetBehaviorImplementation', { behavior_implementation_name: 'BIMP_A' }],
  ['GetMetadataExtension', { metadata_extension_name: 'DDLX_A' }],
  [
    'GetFunctionInclude',
    { function_group_name: 'FUGR_A', include_name: 'INCL_A' },
  ],
];

/** The full set's single-request reads. */
const FULL: BatchEntryCase[] = [
  { tool: 'GetPackage', args: { package_name: 'PKG_A' } },
  { tool: 'GetDomain', args: { domain_name: 'DOM_A' } },
  { tool: 'GetTableType', args: { table_type_name: 'TTYP_A' } },
  { tool: 'GetDataElement', args: { data_element_name: 'DTEL_A' } },
  { tool: 'GetTable', args: { table_name: 'TAB_A' } },
  { tool: 'GetStructure', args: { structure_name: 'STRU_A' } },
  { tool: 'GetDdl', args: { ddl_name: 'DDL_A' } },
  { tool: 'GetServiceDefinition', args: { service_definition_name: 'SRVD_A' } },
  { tool: 'GetServiceBinding', args: { service_binding_name: 'SRVB_A' } },
  { tool: 'ListServiceBindingTypes', args: {} },
  { tool: 'GetClass', args: { class_name: 'CLAS_A' } },
  // A version: still the one request (a source range, cut from the answer
  // locally, is `envelopeProjection.test.ts`'s).
  { tool: 'GetClass', args: { class_name: 'CLAS_A', version: 'inactive' } },
  { tool: 'GetLocalTestClass', args: { class_name: 'CLAS_A' } },
  { tool: 'GetLocalTypes', args: { class_name: 'CLAS_A' } },
  { tool: 'GetLocalDefinitions', args: { class_name: 'CLAS_A' } },
  { tool: 'GetLocalMacros', args: { class_name: 'CLAS_A' } },
  { tool: 'GetProgram', args: { program_name: 'PROG_A' } },
  { tool: 'GetInterface', args: { interface_name: 'INTF_A' } },
  { tool: 'GetFunctionGroup', args: { function_group_name: 'FUGR_A' } },
  {
    tool: 'GetBehaviorDefinition',
    args: { behavior_definition_name: 'BDEF_A' },
  },
  {
    tool: 'GetBehaviorImplementation',
    args: { behavior_implementation_name: 'BIMP_A' },
  },
  {
    tool: 'GetMetadataExtension',
    args: { metadata_extension_name: 'DDLX_A' },
  },
  { tool: 'GetMessageClass', args: { message_class_name: 'MSAG_A' } },
  {
    tool: 'GetObjectOutline',
    args: { object_type: 'CLAS/OC', object_name: 'CLAS_A' },
    body: corpusBody('read-outline-class--01-objectstructure'),
    headers: {
      'content-type': 'application/vnd.sap.adt.objectstructure.v2+xml',
    },
  },
  {
    tool: 'GetTransaction',
    args: { transaction_name: 'TRAN_A' },
    body: TRANSACTION_PROPERTIES,
  },
  {
    tool: 'GetTableSettings',
    args: { table_name: 'TAB_A' },
    body: settingsDocument('TAB_A', 'active'),
    headers: { 'content-type': SETTINGS_MEDIA_TYPE },
  },
  { tool: 'GetMainPrograms', args: { include_name: 'INCL_A' } },
  {
    chained: true,
    tool: 'GetDdicFields',
    args: { object_name: 'TAB_A' },
    documents: NESTED_FIELDS,
  },
  {
    tool: 'GetMessageClassMessage',
    args: { message_class_name: 'MSAG_A', msgno: '001' },
    body: MESSAGE_CLASS_DOCUMENT,
  },
  ...PART_READS.flatMap(([tool, names]) =>
    ['source', 'metadata'].map((part) => ({ tool, args: { ...names, part } })),
  ),
  // A function module's metadata is the one request, its group checked
  // against the group the document states: the corpus module, at its group.
  {
    tool: 'GetFunctionModule',
    args: { ...CORPUS_MODULE, part: 'metadata' },
  },
  { tool: 'GetInclude', args: { include_name: 'INCL_A' } },
  {
    tool: 'GetTransport',
    args: { transport_number: TRANSPORT },
    body: TRANSPORT_DOCUMENT,
  },
  { tool: 'ReadTransportObjects', args: { transport_number: TRANSPORT } },
  { tool: 'ReadTransportActionLog', args: { transport_number: TRANSPORT } },
  ...[
    'class',
    'program',
    'interface',
    'table',
    'structure',
    'ddl',
    'behavior_definition',
    'metadata_extension',
  ].map((object_type) => ({
    tool: 'GetObjectVersions',
    args: { object_type, object_name: 'OBJ_A' },
  })),
  // The draft reads: every part's three versions, sent together.
  ...['CLASS', 'PROGRAM', 'DDL', 'DOMAIN'].map((object_type) => ({
    tool: 'GetObjectDraft',
    args: { object_type, object_name: 'OBJ_A' },
  })),
  {
    tool: 'GetObjectDraft',
    args: {
      object_type: 'FUNCTION_MODULE',
      object_name: 'Z_FM_A',
      function_group_name: 'ZFG_A',
    },
  },
  {
    chained: true,
    tool: 'GetObjectVersionSource',
    args: { object_type: 'class', object_name: 'ZCL_A', version_id: '1' },
    documents: CLASS_VERSIONS,
  },
  { tool: 'GetClassVersions', args: { class_name: 'CLAS_A' } },
  { tool: 'GetProgramVersions', args: { program_name: 'PROG_A' } },
  { tool: 'GetInterfaceVersions', args: { interface_name: 'INTF_A' } },
  { tool: 'GetTableVersions', args: { table_name: 'TAB_A' } },
  { tool: 'GetStructureVersions', args: { structure_name: 'STRU_A' } },
  { tool: 'GetDdlVersions', args: { ddl_name: 'DDL_A' } },
  {
    tool: 'GetBehaviorDefinitionVersions',
    args: { behavior_definition_name: 'BDEF_A' },
  },
  {
    tool: 'GetMetadataExtensionVersions',
    args: { metadata_extension_name: 'DDLX_A' },
  },
  { tool: 'GetTableTypeVersions', args: { table_type_name: 'TTYP_A' } },
  ...Object.entries(VERSION_NAMES).map(([kind, named]) => ({
    tool: `Get${kind}VersionSource`,
    args: { ...named, version_id: '1' },
  })),
  { tool: 'SearchObject', args: { object_name: 'Z*' } },
  { tool: 'SearchObject', args: { object_name: 'Z*', object_type: 'CLAS' } },
  {
    tool: 'GetObjectsByType',
    args: {
      parent_name: 'PKG_A',
      parent_tech_name: 'PKG_A',
      parent_type: 'DEVC/K',
      node_id: '000000',
    },
    body: NODE_LEVEL,
  },
  {
    tool: 'GetObjectStructure',
    args: { objecttype: 'CLAS/OC', objectname: 'CLAS_A' },
    body: OBJECT_STRUCTURE,
  },
  { tool: 'GetInactiveObjects', args: {}, body: INACTIVE_OBJECTS },
  { tool: 'GetAdtTypes', args: {} },
  {
    tool: 'GetSqlQuery',
    args: { sql_query: 'SELECT * FROM TAB_A', row_number: 100 },
  },
  { tool: 'GetTableContents', args: { table_name: 'TAB_A', max_rows: 100 } },
  { tool: 'GetATCRunStatus', args: { run_id: 'RUN_A' } },
  { tool: 'GetATCFindings', args: { worklist_id: 'WORKLIST_A' } },
  { tool: 'ListATCResults', args: { created_by: '*' } },
  {
    chained: true,
    tool: 'GetATCResult',
    args: { display_id: ATC_RESULT_ID },
    corpus: ATC_RESULT_CORPUS,
  },
  {
    tool: 'GetATCCustomizing',
    args: {},
    body: corpusBody('atc-customizing--01-customizing'),
  },
  {
    tool: 'ListCheckVariants',
    args: { name: 'SAP_CP*' },
    body: corpusBody('atc-check-variants-list--01-variants'),
  },
  {
    chained: true,
    tool: 'GetATCChecks',
    args: { check_names: ['SYCM_USAGE_OF_APIS'], detail: 'full' },
    corpus: ATC_CHECKS_CORPUS,
  },
  {
    chained: true,
    tool: 'GetCheckVariant',
    args: { check_variant_name: 'SAP_CP_READINESS' },
    corpus: CHECK_VARIANT_CORPUS,
  },
  { tool: 'RuntimeListProfilerTraceFiles', args: {} },
  ...['hitlist', 'statements', 'db_accesses'].map((view) => ({
    tool: 'RuntimeGetProfilerTraceData',
    args: { trace_id_or_uri: 'TRACE_A', view },
  })),
  ...['hitlist', 'statements'].map((view) => ({
    tool: 'RuntimeAnalyzeProfilerTrace',
    args: { trace_id_or_uri: 'TRACE_A', view },
  })),
  { tool: 'RuntimeGetDumpById', args: { dump_id: 'DUMP_A' } },
  { tool: 'RuntimeListSystemMessages', args: {} },
  { tool: 'RuntimeGetGatewayErrorLog', args: {} },
  {
    tool: 'RuntimeGetGatewayErrorLog',
    args: { error_url: '/sap/bc/adt/gw/errorlog/ERROR_A', detail: 'raw' },
    body: '<html><body>error detail</body></html>',
  },
];

/**
 * `HandlerRead` with part `source` (given or absent), per type with a source;
 * a function module by `GROUP|MODULE` and by `function_group_name`.
 */
const SOURCE_READS: Array<[string, Record<string, unknown>]> = [
  ['TRANSPORT', { object_name: TRANSPORT }],
  ['TABLE', { object_name: 'TAB_A' }],
  ['STRUCTURE', { object_name: 'STRU_A' }],
  ['DDL', { object_name: 'DDL_A' }],
  ['SERVICE_DEFINITION', { object_name: 'SRVD_A' }],
  ['SERVICE_BINDING', { object_name: 'SRVB_A' }],
  ['CLASS', { object_name: 'CLAS_A' }],
  // A class's local include: the class with its `include`.
  ...['testclasses', 'implementations', 'definitions', 'macros'].map(
    (include): [string, Record<string, unknown>] => [
      'CLASS',
      { object_name: 'CLAS_A', include },
    ],
  ),
  ['PROGRAM', { object_name: 'PROG_A' }],
  ['INCLUDE', { object_name: 'INCL_A' }],
  ['TYPE_GROUP', { object_name: 'TG_A' }],
  ['ADOBE_FORM', { object_name: 'AF_A' }],
  ['INTERFACE', { object_name: 'INTF_A' }],
  ['FUNCTION_GROUP', { object_name: 'FUGR_A' }],
  ['BEHAVIOR_DEFINITION', { object_name: 'BDEF_A' }],
  ['BEHAVIOR_IMPLEMENTATION', { object_name: 'BIMP_A' }],
  ['METADATA_EXTENSION', { object_name: 'DDLX_A' }],
  ['CLASS_TEXT_ELEMENTS', { object_name: 'CLAS_A' }],
];

/** `HandlerRead` with part `metadata`: the one metadata GET. */
const METADATA_READS: Array<[string, Record<string, unknown>]> = [
  ['PACKAGE', { object_name: 'PKG_A' }],
  ['DOMAIN', { object_name: 'DOM_A' }],
  ['DATA_ELEMENT', { object_name: 'DTEL_A' }],
  ['FUNCTION_GROUP', { object_name: 'FUGR_A' }],
  ['TABLE_TYPE', { object_name: 'TTYP_A' }],
  ['TABLE', { object_name: 'TAB_A' }],
  ['STRUCTURE', { object_name: 'STRU_A' }],
  ['DDL', { object_name: 'DDL_A' }],
  ['SERVICE_DEFINITION', { object_name: 'SRVD_A' }],
  ['SERVICE_BINDING', { object_name: 'SRVB_A' }],
  ['CLASS', { object_name: 'CLAS_A' }],
  ['PROGRAM', { object_name: 'PROG_A' }],
  ['INCLUDE', { object_name: 'INCL_A' }],
  ['TYPE_GROUP', { object_name: 'TG_A' }],
  ['ADOBE_FORM', { object_name: 'AF_A' }],
  ['INTERFACE', { object_name: 'INTF_A' }],
  [
    'FUNCTION_MODULE',
    {
      object_name: CORPUS_MODULE.function_module_name,
      parent_name: CORPUS_MODULE.function_group_name,
    },
  ],
  ['BEHAVIOR_DEFINITION', { object_name: 'BDEF_A' }],
  ['BEHAVIOR_IMPLEMENTATION', { object_name: 'BIMP_A' }],
  ['METADATA_EXTENSION', { object_name: 'DDLX_A' }],
  ['MESSAGE_CLASS', { object_name: 'MSAG_A' }],
];

/** The object types HandlerWrite's `lock` / `unlock` take but `PACKAGE`. */
const LOCKED_TYPES: Array<[string, string]> = [
  ['SERVICE_DEFINITION', 'SRVD_A'],
  ['SERVICE_BINDING', 'SRVB_A'],
  ['CLASS', 'CLAS_A'],
  ['PROGRAM', 'PROG_A'],
  ['INCLUDE', 'INCL_A'],
  ['TYPE_GROUP', 'TG_A'],
  ['ADOBE_FORM', 'AF_A'],
  ['CHECK_VARIANT', 'CHKV_A'],
  ['TABLE_TYPE', 'TTYP_A'],
  ['INTERFACE', 'INTF_A'],
  ['FUNCTION_GROUP', 'FUGR_A'],
  ['TABLE', 'TAB_A'],
  ['STRUCTURE', 'STRU_A'],
  ['DDL', 'DDL_A'],
  ['DOMAIN', 'DOM_A'],
  ['DATA_ELEMENT', 'DTEL_A'],
  ['BEHAVIOR_DEFINITION', 'BDEF_A'],
  ['BEHAVIOR_IMPLEMENTATION', 'BIMP_A'],
  ['METADATA_EXTENSION', 'DDLX_A'],
  ['TABLE_SETTINGS', 'TAB_A'],
  ['PROGRAM_TEXT_ELEMENTS', 'PROG_A'],
  ['FUNCTION_GROUP_TEXT_ELEMENTS', 'FUGR_A'],
  ['CLASS_TEXT_ELEMENTS', 'CLAS_A'],
];

/** A metadata document as `HandlerRead` part `metadata` answers it. */
const DOCUMENT = '<?xml version="1.0" encoding="utf-8"?><document/>';

/** HandlerWrite's `update` under `lock_handle`: every type but PACKAGE, one write each. */
const SOURCE_WRITES: Array<[string, Record<string, unknown>]> = [
  [
    'CLASS_TEXT_ELEMENTS',
    {
      object_name: 'CLAS_A',
      symbols: [{ key: '001', text: 'Text', max_length: 10 }],
    },
  ],
  ['DOMAIN', { object_name: 'DOM_A', source_code: DOCUMENT }],
  ['DATA_ELEMENT', { object_name: 'DTEL_A', source_code: DOCUMENT }],
  ['FUNCTION_GROUP', { object_name: 'FUGR_A', source_code: DOCUMENT }],
  ['TABLE_TYPE', { object_name: 'TTYP_A', source_code: DOCUMENT }],
  ['INCLUDE', { object_name: 'INCL_A', source_code: 'source text' }],
  ['TYPE_GROUP', { object_name: 'TG_A', source_code: 'source text' }],
  [
    'INCLUDE',
    { object_name: 'INCL_A', part: 'metadata', source_code: DOCUMENT },
  ],
  ['TABLE', { object_name: 'TAB_A', ddl_code: 'source text' }],
  ['STRUCTURE', { object_name: 'STRU_A', ddl_code: 'source text' }],
  ['DDL', { object_name: 'DDL_A', ddl_source: 'source text' }],
  ['SERVICE_DEFINITION', { object_name: 'SRVD_A', source_code: 'source text' }],
  [
    'SERVICE_BINDING',
    {
      object_name: 'SRVB_A',
      desired_publication_state: 'published',
      binding_variant: 'ODATA_V4_UI',
    },
  ],
  ['CLASS', { object_name: 'CLAS_A', source_code: 'source text' }],
  // A class include: the class's update with its `include`.
  ...['testclasses', 'implementations', 'definitions', 'macros'].map(
    (include): [string, Record<string, unknown>] => [
      'CLASS',
      { object_name: 'CLAS_A', include, source_code: 'source text' },
    ],
  ),
  [
    'CDS_UNIT_TEST',
    { object_name: 'CLAS_T', test_class_source: 'source text' },
  ],
  ['PROGRAM', { object_name: 'PROG_A', source_code: 'source text' }],
  ['INTERFACE', { object_name: 'INTF_A', source_code: 'source text' }],
  [
    'BEHAVIOR_DEFINITION',
    { object_name: 'BDEF_A', source_code: 'source text' },
  ],
  [
    'BEHAVIOR_IMPLEMENTATION',
    { object_name: 'BIMP_A', implementation_code: 'source text' },
  ],
  ['METADATA_EXTENSION', { object_name: 'DDLX_A', source_code: 'source text' }],
];

/** The compact set's single-request calls. */
const COMPACT: BatchEntryCase[] = [
  {
    tool: 'HandlerRead',
    args: { object_type: 'CLASS', part: 'draft', object_name: 'CLAS_A' },
  },
  {
    tool: 'HandlerRead',
    args: {
      object_type: 'FUNCTION_MODULE',
      part: 'draft',
      object_name: 'Z_FM_A',
      parent_name: 'ZFG_A',
    },
  },
  ...SOURCE_READS.map(([object_type, names]) => ({
    tool: 'HandlerRead',
    args: { object_type, ...names },
  })),
  ...SOURCE_READS.map(([object_type, names]) => ({
    tool: 'HandlerRead',
    args: { object_type, part: 'source', ...names },
  })),
  ...METADATA_READS.map(([object_type, names]) => ({
    tool: 'HandlerRead',
    args: { object_type, part: 'metadata', ...names },
  })),
  {
    tool: 'HandlerRead',
    args: {
      object_type: 'MESSAGE_CLASS_MESSAGE',
      part: 'metadata',
      parent_name: 'MSAG_A',
      object_name: '001',
    },
    body: MESSAGE_CLASS_DOCUMENT,
  },
  {
    tool: 'HandlerRead',
    args: {
      part: 'object_structure',
      object_adt_type: 'CLAS/OC',
      object_name: 'CLAS_A',
    },
    body: OBJECT_STRUCTURE,
  },
  {
    tool: 'HandlerRead',
    args: {
      object_type: 'TRANSPORT',
      part: 'metadata',
      object_name: TRANSPORT,
    },
    body: TRANSPORT_DOCUMENT,
  },
  {
    tool: 'HandlerRead',
    args: {
      object_type: 'TRANSPORT',
      part: 'action_log',
      object_name: TRANSPORT,
    },
  },
  // HandlerWrite reads the same runs by its actions.
  ...['activation_status', 'activation_results'].map((action) => ({
    tool: 'HandlerWrite',
    args: { action, run_id: 'RUN_A' },
  })),
  ...[
    { object_type: 'TABLE', object_name: 'TAB_A' },
    { object_type: 'STRUCTURE', object_name: 'TAB_A' },
  ].map((named) => ({
    tool: 'HandlerRead',
    chained: true as const,
    args: { ...named, part: 'fields' },
    documents: NESTED_FIELDS,
  })),
  {
    tool: 'HandlerSearch',
    args: { action: 'inactive_objects' },
    body: INACTIVE_OBJECTS,
  },
  { tool: 'HandlerSearch', args: { action: 'adt_types' } },
  // The virtual folders (HandlerGet's virtual_folders before 26.6.0).
  {
    tool: 'HandlerSearch',
    args: { action: 'browse', object_search_pattern: 'Z*' },
  },
  {
    tool: 'HandlerRead',
    args: { part: 'versions', object_type: 'CLASS', object_name: 'CLAS_A' },
  },
  {
    tool: 'HandlerRead',
    chained: true,
    args: {
      part: 'version_source',
      object_type: 'ENHANCEMENT_IMPLEMENTATION',
      object_name: 'ZEXAMPLE',
      version_id: '00001',
    },
    documents: versionsAt('enhancements/enhoxhh/zexample/source/main'),
  },
  {
    tool: 'HandlerRead',
    chained: true,
    args: {
      part: 'version_diff',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
      version_id_from: '1',
      version_id_to: '2',
    },
    documents: CLASS_VERSIONS,
  },
  // HandlerSearch: each action whose full tool sends independent requests.
  {
    tool: 'HandlerSearch',
    args: { action: 'search_object', query: 'Z*' },
  },
  {
    tool: 'HandlerSearch',
    args: { action: 'search_object', query: 'Z*', object_type: 'CLAS' },
  },
  {
    tool: 'HandlerSearch',
    args: { action: 'where_used', object_name: 'CLAS_A', object_type: 'class' },
    // An answer naming a usage by its identifier: without in_object no
    // code-line read follows it, so the call stays one request.
    body: '<?xml version="1.0" encoding="utf-8"?><usagereferences:usageReferenceResult numberOfResults="1" xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:referencedObjects><usagereferences:referencedObject uri="/sap/bc/adt/programs/programs/prog_a" usageInformation="gradeDirect"><usagereferences:adtObject adtcore:name="PROG_A" adtcore:type="PROG/P" xmlns:adtcore="http://www.sap.com/adt/core"/><usagereferences:objectIdentifier>ABAPFullName;PROG_A;PROG_A;\\TY:CLAS_A</usagereferences:objectIdentifier></usagereferences:referencedObject></usagereferences:referencedObjects></usagereferences:usageReferenceResult>',
  },
  {
    tool: 'HandlerSearch',
    args: {
      action: 'where_used',
      object_name: 'CLAS_A',
      object_type: 'class',
      enable_all_types: false,
    },
  },
  { tool: 'HandlerTest', args: { action: 'atc_status', run_id: 'RUN_A' } },
  {
    chained: true,
    tool: 'HandlerTest',
    args: { action: 'atc_findings', worklist_id: 'WORKLIST_A' },
  },
  { tool: 'HandlerTest', args: { action: 'atc_results', created_by: '*' } },
  {
    chained: true,
    tool: 'HandlerTest',
    args: { action: 'atc_result', display_id: ATC_RESULT_ID },
    corpus: ATC_RESULT_CORPUS,
  },
  {
    tool: 'HandlerTest',
    args: { action: 'atc_customizing' },
    body: corpusBody('atc-customizing--01-customizing'),
  },
  {
    tool: 'HandlerTest',
    args: { action: 'atc_variants', name: 'SAP_CP*' },
    body: corpusBody('atc-check-variants-list--01-variants'),
  },
  {
    chained: true,
    tool: 'HandlerTest',
    args: {
      action: 'atc_checks',
      check_names: ['SYCM_USAGE_OF_APIS'],
      detail: 'full',
    },
    corpus: ATC_CHECKS_CORPUS,
  },
  {
    chained: true,
    tool: 'HandlerRead',
    args: {
      object_type: 'CHECK_VARIANT',
      object_name: 'SAP_CP_READINESS',
      part: 'metadata',
    },
    corpus: CHECK_VARIANT_CORPUS,
  },
  {
    tool: 'HandlerGetData',
    args: { sql_query: 'SELECT * FROM TAB_A', max_rows: 100 },
  },
  { tool: 'HandlerGetData', args: { object_name: 'TAB_A', max_rows: 100 } },
  { tool: 'HandlerRead', args: { object_type: 'RUNTIME_PROFILE' } },
  ...['hitlist', 'statements', 'db_accesses'].map((part) => ({
    tool: 'HandlerRead',
    args: { object_type: 'RUNTIME_PROFILE', object_name: 'TRACE_A', part },
  })),
  ...['hitlist', 'statements'].map((part) => ({
    tool: 'HandlerRead',
    args: {
      object_type: 'RUNTIME_PROFILE',
      object_name: 'TRACE_A',
      part,
      mode: 'analyze',
    },
  })),
  ...['default', 'summary', 'formatted'].map((dump_view) => ({
    tool: 'HandlerFeed',
    args: { action: 'view', link: 'DUMP_A', dump_view },
  })),
  {
    tool: 'HandlerFeed',
    args: {
      action: 'view',
      link: '/sap/bc/adt/gw/errorlog/Backend%20Error/OPID_A',
      detail: 'raw',
    },
    body: '<html></html>',
  },
  {
    tool: 'HandlerFeed',
    args: { action: 'list', top: 10 },
    body: '<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"/>',
  },
  {
    tool: 'HandlerFeed',
    args: { action: 'list', feed_type: 'gateway_errors', top: 10 },
    body: '<?xml version="1.0" encoding="utf-8"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom"/>',
  },
  { tool: 'HandlerWrite', args: { action: 'binding_types' } },
  { tool: 'HandlerTest', args: { action: 'unit_status', run_id: 'RUN_A' } },
  { tool: 'HandlerTest', args: { action: 'cds_status', run_id: 'RUN_A' } },
  ...['unit_result', 'cds_result'].map((action) => ({
    tool: 'HandlerTest',
    args: { action, run_id: 'RUN_A' },
    body: UNIT_RESULT,
  })),
  ...LOCKED_TYPES.map(([object_type, object_name]) => ({
    tool: 'HandlerWrite',
    args: { action: 'lock', object_type, object_name },
  })),
  {
    tool: 'HandlerWrite',
    args: {
      action: 'lock',
      object_type: 'PACKAGE',
      object_name: 'PKG_A',
    },
    connection: 'http',
  },
  ...LOCKED_TYPES.map(([object_type, object_name]) => ({
    tool: 'HandlerWrite',
    args: {
      action: 'unlock',
      object_type,
      object_name,
      lock_handle: LOCK_HANDLE,
    },
  })),
  {
    tool: 'HandlerWrite',
    args: {
      action: 'unlock',
      object_type: 'PACKAGE',
      object_name: 'PKG_A',
      lock_handle: LOCK_HANDLE,
    },
    connection: 'http',
  },
  ...SOURCE_WRITES.map(([object_type, fields]) => ({
    tool: 'HandlerWrite',
    args: {
      action: 'update',
      object_type,
      ...fields,
      lock_handle: LOCK_HANDLE,
      // A service binding's publication takes none.
      ...(object_type !== 'SERVICE_BINDING' && {
        transport_request: TRANSPORT,
      }),
    },
  })),
  {
    tool: 'HandlerWrite',
    args: {
      action: 'update',
      object_type: 'PACKAGE',
      object_name: 'PKG_A',
      source_code: DOCUMENT,
      lock_handle: LOCK_HANDLE,
      transport_request: TRANSPORT,
    },
    connection: 'http',
  },
];

/** HandlerWrite's `delete`: the deletion request alone, per type it removes. */
const DELETIONS: Array<[string, Record<string, unknown>]> = [
  ['PACKAGE', { object_name: 'PKG_A' }],
  ['DOMAIN', { object_name: 'DOM_A' }],
  ['DATA_ELEMENT', { object_name: 'DTEL_A' }],
  ['TABLE', { object_name: 'TAB_A' }],
  ['STRUCTURE', { object_name: 'STRU_A' }],
  ['DDL', { object_name: 'DDL_A' }],
  ['SERVICE_DEFINITION', { object_name: 'SRVD_A' }],
  ['SERVICE_BINDING', { object_name: 'SRVB_A' }],
  ['CLASS', { object_name: 'CLAS_A' }],
  ['CDS_UNIT_TEST', { object_name: 'CLAS_T' }],
  ['PROGRAM', { object_name: 'PROG_A' }],
  ['INTERFACE', { object_name: 'INTF_A' }],
  ['FUNCTION_GROUP', { object_name: 'FUGR_A' }],
  ['BEHAVIOR_DEFINITION', { object_name: 'BDEF_A' }],
  ['BEHAVIOR_IMPLEMENTATION', { object_name: 'BIMP_A' }],
  ['METADATA_EXTENSION', { object_name: 'DDLX_A' }],
  ['INCLUDE', { object_name: 'INCL_A' }],
  ['TABLE_TYPE', { object_name: 'TTYP_A' }],
];

/** HandlerWrite's `delete` of a class include: its empty write under `lock_handle`. */
const EMPTIED_INCLUDES = [
  'testclasses',
  'implementations',
  'definitions',
  'macros',
];

/** The deletion check of every type a deletion request removes. */
const DELETION_CHECKS: Array<[string, string]> = DELETIONS.map(
  ([object_type]) => [object_type, 'OBJ_A'],
);

const DELETE_CASES: BatchEntryCase[] = [
  ...DELETIONS.map(([object_type, fields]) => ({
    tool: 'HandlerWrite',
    args: {
      action: 'delete',
      object_type,
      ...fields,
      transport_request: TRANSPORT,
    },
    // The metadata extension's DELETE answers an empty 2xx.
    ...(object_type === 'METADATA_EXTENSION' ? {} : { body: DELETED }),
  })),
  ...EMPTIED_INCLUDES.map((include) => ({
    tool: 'HandlerWrite',
    args: {
      action: 'delete',
      object_type: 'CLASS',
      include,
      object_name: 'CLAS_A',
      lock_handle: LOCK_HANDLE,
      transport_request: TRANSPORT,
    },
  })),
  // A type group: its DELETE under its own `lock_handle`.
  {
    tool: 'HandlerWrite',
    args: {
      action: 'delete',
      object_type: 'TYPE_GROUP',
      object_name: 'TG_A',
      lock_handle: LOCK_HANDLE,
      transport_request: TRANSPORT,
    },
  },
  // An Adobe form: its DELETE under its own `lock_handle`.
  {
    tool: 'HandlerWrite',
    args: {
      action: 'delete',
      object_type: 'ADOBE_FORM',
      object_name: 'AF_A',
      lock_handle: LOCK_HANDLE,
      transport_request: TRANSPORT,
    },
  },
  ...DELETION_CHECKS.map(([object_type, object_name]) => ({
    tool: 'HandlerWrite',
    args: { action: 'delete_check', object_type, object_name },
    body: DELETABLE,
  })),
];

/** HandlerWrite's `create`: the create request alone, per type but PACKAGE and TRANSPORT. */
const CREATES: Array<[string, Record<string, unknown>]> = [
  ['DOMAIN', { object_name: 'DOM_A', package_name: 'PKG_A' }],
  ['DATA_ELEMENT', { object_name: 'DTEL_A', package_name: 'PKG_A' }],
  ['TABLE', { object_name: 'TAB_A', package_name: 'PKG_A' }],
  ['STRUCTURE', { object_name: 'STRU_A', package_name: 'PKG_A' }],
  ['DDL', { object_name: 'DDL_A', package_name: 'PKG_A' }],
  ['SERVICE_DEFINITION', { object_name: 'SRVD_A', package_name: 'PKG_A' }],
  [
    'SERVICE_BINDING',
    {
      object_name: 'SRVB_A',
      service_definition_name: 'SRVD_A',
      package_name: 'PKG_A',
    },
  ],
  ['CLASS', { object_name: 'CLAS_A', package_name: 'PKG_A' }],
  ['PROGRAM', { object_name: 'PROG_A', package_name: 'PKG_A' }],
  ['INTERFACE', { object_name: 'INTF_A', package_name: 'PKG_A' }],
  ['FUNCTION_GROUP', { object_name: 'FUGR_A', package_name: 'PKG_A' }],
  [
    'FUNCTION_MODULE',
    {
      object_name: 'FM_A',
      parent_name: 'FUGR_A',
      package_name: 'PKG_A',
    },
  ],
  [
    'BEHAVIOR_DEFINITION',
    {
      object_name: 'BDEF_A',
      package_name: 'PKG_A',
      implementation_type: 'Managed',
    },
  ],
  [
    'BEHAVIOR_IMPLEMENTATION',
    {
      object_name: 'BP_A',
      behavior_definition: 'BDEF_A',
      package_name: 'PKG_A',
    },
  ],
  ['METADATA_EXTENSION', { object_name: 'DDLX_A', package_name: 'PKG_A' }],
  ['INCLUDE', { object_name: 'INCL_A', package_name: 'PKG_A' }],
  ['TYPE_GROUP', { object_name: 'TG_A', package_name: 'PKG_A' }],
  [
    'ADOBE_FORM',
    { object_name: 'AF_A', package_name: 'PKG_A', description: 'A form' },
  ],
  ['TABLE_TYPE', { object_name: 'TTYP_A', package_name: 'PKG_A' }],
  ['MESSAGE_CLASS', { object_name: 'MSAG_A', package_name: 'PKG_A' }],
  ['CDS_UNIT_TEST', { object_name: 'CLAS_T', package_name: 'PKG_A' }],
];

const CREATE_CASES: BatchEntryCase[] = [
  ...CREATES.map(([object_type, fields]) => ({
    tool: 'HandlerWrite',
    args: { action: 'create', object_type, ...fields },
  })),
  {
    tool: 'HandlerWrite',
    args: {
      action: 'create',
      object_type: 'PACKAGE',
      object_name: 'PKG_A',
      super_package: 'PKG_SUPER',
    },
    connection: 'http',
  },
];

/** The tools that change something or run code, one request each. */
const ACTIVATIONS: Array<[string, Record<string, unknown>]> = [
  ['ActivateDomain', { domain_name: 'DOM_A' }],
  ['ActivateDataElement', { data_element_name: 'DTEL_A' }],
  ['ActivateTable', { table_name: 'TAB_A' }],
  ['ActivateStructure', { structure_name: 'STRU_A' }],
  ['ActivateDdl', { ddl_name: 'DDL_A' }],
  ['ActivateClass', { class_name: 'CLAS_A' }],
  ['ActivateInterface', { interface_name: 'INTF_A' }],
  ['ActivateProgram', { program_name: 'PROG_A' }],
  ['ActivateInclude', { include_name: 'INCL_A' }],
  ['ActivateTableType', { table_type_name: 'TTYP_A' }],
  ['ActivateFunctionGroup', { function_group_name: 'FUGR_A' }],
  ['ActivateBehaviorDefinition', { name: 'BDEF_A' }],
  ['ActivateMetadataExtension', { name: 'DDLX_A' }],
  ['ActivateServiceDefinition', { name: 'SRVD_A' }],
  ['ActivateServiceBinding', { name: 'SRVB_A' }],
];

const CHECKS: Array<[string, Record<string, unknown>]> = [
  ['CheckClass', { class_name: 'CLAS_A' }],
  ['CheckClass', { class_name: 'CLAS_A', source_code: 'source text' }],
  ['CheckInterface', { interface_name: 'INTF_A' }],
  ['CheckProgram', { program_name: 'PROG_A' }],
  ['CheckFunctionGroup', { function_group_name: 'FUGR_A' }],
  ['CheckTable', { table_name: 'TAB_A' }],
  ['CheckStructure', { structure_name: 'STRU_A' }],
  ['CheckDdl', { ddl_name: 'DDL_A' }],
  ['CheckDomain', { domain_name: 'DOM_A' }],
  ['CheckTableType', { table_type_name: 'TTYP_A' }],
  ['CheckDataElement', { data_element_name: 'DTEL_A' }],
  ['CheckPackage', { package_name: 'PKG_A' }],
  ['CheckBehaviorDefinition', { name: 'BDEF_A' }],
  ['CheckMetadataExtension', { name: 'DDLX_A' }],
];

const COMPACT_TYPES = [
  'CLASS',
  'PROGRAM',
  'INTERFACE',
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'TABLE',
  'STRUCTURE',
  'DDL',
  'DOMAIN',
  'DATA_ELEMENT',
  'PACKAGE',
  'BEHAVIOR_DEFINITION',
  'METADATA_EXTENSION',
];

const nameOf = (type: string) =>
  type === 'FUNCTION_MODULE' ? 'FM_A' : 'OBJ_A';

/** A function module's group, named beside it in `parent_name`. */
const parentOf = (type: string) =>
  type === 'FUNCTION_MODULE' ? { parent_name: 'FUGR_A' } : {};

const MOVED = [
  { object_name: 'CLAS_A', object_type: 'CLAS', position: '000001' },
  { object_name: 'CLAS_B', object_type: 'CLAS', position: '000002' },
];

const WRITES: BatchEntryCase[] = [
  ...ACTIVATIONS.map(([tool, args]) => ({ tool, args, body: ACTIVATED })),
  ...[
    'DOMAIN',
    'DATA_ELEMENT',
    'TABLE',
    'STRUCTURE',
    'DDL',
    'CLASS',
    'PROGRAM',
    'INTERFACE',
    'FUNCTION_GROUP',
    'BEHAVIOR_DEFINITION',
    'METADATA_EXTENSION',
    'BEHAVIOR_IMPLEMENTATION',
    'CLASS_TEXT_ELEMENTS',
  ].map((object_type) => ({
    chained: true as const,
    tool: 'HandlerWrite',
    args: { action: 'activate', object_type, object_name: 'OBJ_A' },
    corpus: {
      'POST /sap/bc/adt/activation':
        'activation-success-verdict--01-activation',
      'GET /sap/bc/adt/activation/inactiveobjects':
        'activation-reactivate-active-s4-2025--04-inactiveobjects',
    },
  })),
  // An activation run started: the one POST, answered { run_id }.
  ...[
    'PACKAGE',
    'SERVICE_DEFINITION',
    'SERVICE_BINDING',
    'INCLUDE',
    'TYPE_GROUP',
    'ADOBE_FORM',
    'CHECK_VARIANT',
    'TABLE_TYPE',
    'PROGRAM_TEXT_ELEMENTS',
    'FUNCTION_GROUP_TEXT_ELEMENTS',
  ].map((object_type) => ({
    tool: 'HandlerWrite',
    args: { action: 'activate', object_type, object_name: 'OBJ_A' },
  })),
  {
    tool: 'HandlerWrite',
    args: {
      action: 'activate',
      object_name: 'SRVB_A',
      object_adt_type: 'SRVB/SVB',
    },
  },
  {
    tool: 'HandlerWrite',
    args: {
      action: 'activate',
      objects: [
        { object_name: 'DDL_A', object_adt_type: 'DDLS/DF' },
        { object_name: 'BDEF_A', object_adt_type: 'BDEF/BDO' },
      ],
    },
  },
  ...CHECKS.map(([tool, args]) => ({ tool, args, body: CHECKED })),
  // A function module's check reads its metadata first (#2): not recorded.
  ...COMPACT_TYPES.filter((type) => type !== 'FUNCTION_MODULE').map(
    (object_type) => ({
      tool: 'HandlerTest',
      args: { action: 'syntax', object_type, object_name: nameOf(object_type) },
      body: CHECKED,
    }),
  ),
  {
    tool: 'HandlerTest',
    args: {
      action: 'syntax',
      object_type: 'CLASS',
      object_name: 'CLAS_A',
      version: 'inactive',
      source_code: 'source text',
    },
    body: CHECKED,
  },
  ...[...COMPACT_TYPES, 'BEHAVIOR_IMPLEMENTATION', 'SERVICE_BINDING'].map(
    (object_type) => ({
      tool: 'HandlerWrite',
      args: {
        action: 'validate',
        object_type,
        object_name: nameOf(object_type),
        ...parentOf(object_type),
        package_name: 'PKG_A',
        description: 'text',
        super_package: 'PKG_SUPER',
        behavior_definition: 'BDEF_A',
        root_entity: 'ROOT_A',
        implementation_type: 'Managed',
        service_definition_name: 'SRVD_A',
      },
      body: NAME_FREE,
    }),
  ),
  // Compact validates a binding through HandlerWrite's `validate` above.
  {
    tool: 'ValidateServiceBinding',
    args: {
      service_binding_name: 'SRVB_A',
      service_definition_name: 'SRVD_A',
      package_name: 'PKG_A',
      description: 'text',
    },
    body: NAME_FREE,
  },
  {
    tool: 'CreateClass',
    args: {
      class_name: 'CLAS_A',
      package_name: 'PKG_A',
      description: 'text',
      superclass: 'CLAS_S',
      final: true,
    },
  },
  {
    tool: 'CreateTable',
    args: { table_name: 'TAB_A', package_name: 'PKG_A', description: 'text' },
  },
  {
    tool: 'CreateMessageClass',
    args: {
      message_class_name: 'MSAG_A',
      package_name: 'PKG_A',
      description: 'text',
    },
  },
  {
    tool: 'CreateFunctionModule',
    args: {
      function_group_name: 'FUGR_A',
      function_module_name: 'FM_A',
      description: 'text',
    },
  },
  {
    tool: 'CreateFunctionInclude',
    args: {
      function_group_name: 'FUGR_A',
      include_name: 'INCL_A',
      description: 'text',
    },
  },
  {
    tool: 'CreateBehaviorImplementation',
    args: {
      class_name: 'BIMP_A',
      behavior_definition: 'BDEF_A',
      package_name: 'PKG_A',
      description: 'text',
    },
  },
  {
    tool: 'CreateInclude',
    args: {
      include_name: 'INCL_A',
      package_name: 'PKG_A',
      description: 'text',
    },
  },
  {
    tool: 'CreateProgram',
    args: {
      program_name: 'PROG_A',
      package_name: 'PKG_A',
      description: 'text',
    },
  },
  {
    tool: 'CreateInterface',
    args: {
      interface_name: 'INTF_A',
      package_name: 'PKG_A',
      description: 'text',
    },
  },
  {
    tool: 'CreateDdl',
    args: { ddl_name: 'DDL_A', package_name: 'PKG_A', description: 'text' },
  },
  {
    tool: 'CreatePackage',
    args: {
      package_name: 'PKG_A',
      super_package: 'PKG_SUPER',
      description: 'text',
    },
    connection: 'http',
  },
  {
    tool: 'CreateServiceDefinition',
    args: {
      service_definition_name: 'SRVD_A',
      package_name: 'PKG_A',
      description: 'text',
      activate: false,
    },
  },
  {
    tool: 'CreateServiceBinding',
    args: {
      service_binding_name: 'SRVB_A',
      service_definition_name: 'SRVD_A',
      package_name: 'PKG_A',
      description: 'text',
      activate: false,
    },
  },
  {
    tool: 'CreateFunctionGroup',
    args: {
      function_group_name: 'FUGR_A',
      package_name: 'PKG_A',
      description: 'text',
      activate: false,
    },
  },
  {
    tool: 'RemoveTransportObject',
    args: {
      transport_number: TRANSPORT,
      object_name: 'CLAS_A',
      object_type: 'CLAS',
      position: '000001',
    },
  },
  {
    tool: 'AddTransportObject',
    args: {
      transport_number: TRANSPORT,
      object_name: 'CLAS_A',
      object_type: 'CLAS',
    },
  },
  {
    tool: 'HandlerTransport',
    args: {
      action: 'remove_object',
      transport_number: TRANSPORT,
      object_name: 'CLAS_A',
      object_type: 'CLAS',
      position: '000001',
    },
  },
  {
    tool: 'HandlerTransport',
    args: {
      action: 'add_object',
      transport_number: TRANSPORT,
      object_name: 'CLAS_A',
      object_type: 'CLAS',
    },
  },
  {
    tool: 'SortAndCompressTransportTask',
    args: { transport_number: TRANSPORT },
  },
  {
    tool: 'HandlerTransport',
    args: { action: 'sort_and_compress', transport_number: TRANSPORT },
  },
  ...(
    [
      ['MoveTransportObjects', {}],
      ['HandlerTransport', { action: 'move_objects' }],
    ] as const
  ).map(([tool, own]) => ({
    tool,
    args: {
      ...own,
      transport_number: TRANSPORT,
      target_number: 'XXXK900002',
      objects: MOVED,
    },
  })),
  {
    tool: 'RuntimeCreateProfilerTraceParameters',
    args: { description: 'text' },
  },
  { tool: 'RuntimeRunClass', args: { class_name: 'CLAS_A' } },
  {
    tool: 'RuntimeRunClass',
    args: { class_name: 'CLAS_A', profile: false, background: true },
  },
  { tool: 'RuntimeRunProgram', args: { program_name: 'PROG_A' } },
  ...(
    [
      ['RunUnitTest', { class_name: 'CLAS_A' }],
      ['RunProgramUnitTest', { program_name: 'PROG_A' }],
      ['RunFunctionGroupUnitTest', { function_group_name: 'FUGR_A' }],
    ] as const
  ).map(([tool, names]) => ({
    tool,
    args: { ...names, runner: 'sync' },
    body: UNIT_RESULT,
  })),
  {
    tool: 'RuntimeRunProgram',
    args: { program_name: 'PROG_A', profile: false },
  },
  {
    tool: 'HandlerRun',
    args: { action: 'schedule', description: 'text' },
    headers: {
      location:
        '/sap/bc/adt/runtime/traces/abaptraces/parameters/PROFILER_PLACEHOLDER',
    },
  },
  {
    tool: 'HandlerRun',
    args: { action: 'run', object_type: 'CLASS', object_name: 'CLAS_A' },
  },
  {
    tool: 'HandlerRun',
    args: { action: 'run', object_type: 'PROGRAM', object_name: 'PROG_A' },
  },
  {
    chained: true,
    tool: 'HandlerRun',
    args: {
      action: 'run',
      object_type: 'CLASS',
      object_name: 'CLAS_A',
      profiler_id: 'PROFILER_PLACEHOLDER',
    },
    documents: {
      'GET /sap/bc/adt/runtime/traces/abaptraces': traceListOf(
        `CLAS_A${'='.repeat(24)}CP`,
      ),
    },
  },
  {
    chained: true,
    tool: 'HandlerRun',
    args: {
      action: 'run',
      object_type: 'PROGRAM',
      object_name: 'PROG_A',
      profiler_id: 'PROFILER_PLACEHOLDER',
    },
    documents: {
      'GET /sap/bc/adt/runtime/traces/abaptraces': traceListOf('PROG_A'),
    },
  },
  {
    tool: 'HandlerRun',
    args: {
      action: 'unit_run',
      tests: [
        { container_class: 'CLAS_A', test_class: 'LTCL_A' },
        { container_class: 'CLAS_B', test_class: 'LTCL_B' },
      ],
      runner: 'sync',
    },
    body: UNIT_RESULT,
  },
  ...[undefined, 'async'].map((runner) => ({
    tool: 'HandlerRun',
    args: {
      action: 'unit_run',
      tests: [
        { container_class: 'CLAS_A', test_class: 'LTCL_A' },
        { container_class: 'CLAS_B', test_class: 'LTCL_B' },
      ],
      ...(runner === undefined ? {} : { runner }),
    },
  })),
  ...[undefined, 'async'].map((runner) => ({
    tool: 'HandlerRun',
    args: {
      action: 'unit_run',
      target: { kind: 'object', name: 'PROG_A', type: 'PROG/P' },
      ...(runner === undefined ? {} : { runner }),
    },
  })),
  {
    tool: 'HandlerRun',
    args: {
      action: 'unit_run',
      target: { kind: 'package', name: 'PKG_A', include_subpackages: true },
    },
  },
  { tool: 'RuntimeListFeeds', args: {} },
  ...['descriptors', 'variants'].map((feed_type) => ({
    tool: 'RuntimeListFeeds',
    args: { feed_type },
  })),
  {
    tool: 'GetWhereUsed',
    args: { object_name: 'CLAS_A', object_type: 'class' },
  },
  {
    tool: 'GetWhereUsed',
    args: {
      object_name: 'CLAS_A',
      object_type: 'class',
      enable_all_types: false,
    },
  },
];

/** Two requests sent together, neither needing the other's answer. */
const TOGETHER: BatchEntryCase[] = [
  {
    chained: true,
    tool: 'GetObjectVersionDiff',
    args: {
      object_type: 'class',
      object_name: 'ZCL_A',
      version_id_from: '1',
      version_id_to: '2',
    },
    documents: CLASS_VERSIONS,
  },
  ...Object.entries(VERSION_NAMES).map(([kind, named]) => ({
    tool: `Get${kind}VersionDiff`,
    args: { ...named, version_id_from: '1', version_id_to: '2' },
  })),
  ...[
    'CLASS',
    'CLAS',
    'CLAS/OC',
    'FUNCTION_GROUP',
    'FUNCTIONGROUP',
    'FUGR',
    'FUGR/F',
    'PROGRAM',
    'PROG',
    'PROG/P',
  ].map(
    (object_type): BatchEntryCase => ({
      // Its own chain once SAP names includes or implementations (owner,
      // 2026-12-29): proven in and out of an envelope.
      chained: true,
      tool: 'GetEnhancements',
      args: { object_name: 'OBJ_A', object_type },
    }),
  ),
  // A program is one source; a group is a chain (CHAIN_CASES).
  {
    tool: 'SearchSource',
    args: {
      query: 'zprog_a',
      objects: [{ object_type: 'PROG/P', object_name: 'ZPROG_A' }],
    },
  },
];

/**
 * Every sample call: the full set's tools beside the compact ones. The
 * version and access suites run each through its served handler.
 */
const CHAIN_FM = {
  object_type: 'FUNCTION_MODULE',
  object_name: 'Z_MCP_SHR_FM',
  parent_name: 'ZMCP_SHR_FGRP',
};
const CHAIN_FM_CORPUS = {
  'GET /sap/bc/adt/functions/groups/zmcp_shr_fgrp/fmodules/z_mcp_shr_fm':
    'read-metadata-function-module--01-fmodules-zmcpshrfm',
};

/**
 * The calls whose own requests chain (the entries with `chain`): each run in
 * and out of batch mode by `ownChains.test.ts`, SAP answering from the
 * corpus exchanges named (`corpus`: `METHOD path` → exchange), else `200`
 * empty.
 */
export const CHAIN_CASES: readonly BatchEntryCase[] = [
  {
    chained: true,
    tool: 'HandlerRead',
    args: {
      object_type: 'CLASS',
      object_name: 'ZMCP_D1_9E25_CL',
      part: 'outline',
    },
    corpus: {
      'GET /sap/bc/adt/oo/classes/zmcp_d1_9e25_cl/objectstructure':
        'read-outline-class--01-objectstructure',
    },
  },
  {
    chained: true,
    tool: 'HandlerRead',
    args: {
      object_type: 'CLASS',
      object_name: 'ZMCP_D1_9E25_CL',
      part: 'elements',
      list: 'METHODS',
    },
    corpus: {
      'GET /sap/bc/adt/oo/classes/zmcp_d1_9e25_cl/objectstructure':
        'read-outline-class--01-objectstructure',
    },
  },
  {
    chained: true,
    tool: 'HandlerRead',
    args: {
      object_type: 'PROGRAM',
      object_name: 'ZPROG_A',
      part: 'enhancements',
    },
  },
  {
    chained: true,
    tool: 'HandlerRead',
    args: { ...CHAIN_FM, part: 'versions' },
    corpus: CHAIN_FM_CORPUS,
  },
  {
    chained: true,
    tool: 'HandlerRead',
    args: {
      object_type: 'ENHANCEMENT_IMPLEMENTATION',
      object_name: 'ZENH_A',
      part: 'versions',
    },
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: {
      action: 'update',
      object_type: 'MESSAGE_CLASS',
      object_name: 'ZMSG_A',
      description: 'Messages',
    },
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: { action: 'activate', ...CHAIN_FM },
    corpus: CHAIN_FM_CORPUS,
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: { action: 'delete_check', ...CHAIN_FM },
    corpus: CHAIN_FM_CORPUS,
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: { action: 'delete', ...CHAIN_FM },
    corpus: CHAIN_FM_CORPUS,
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: {
      action: 'delete',
      object_type: 'MESSAGE_CLASS',
      object_name: 'ZMSG_A',
    },
  },
  // A check variant's writes: whose it is, is read before the write; its
  // create's name is validated first.
  {
    chained: true,
    tool: 'HandlerWrite',
    args: {
      action: 'create',
      object_type: 'CHECK_VARIANT',
      object_name: 'CHKV_A',
      package_name: 'PKG_A',
      description: 'Checks',
      transport_request: TRANSPORT,
    },
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: {
      action: 'update',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZMCP_OWN_CHECKS',
      description: 'Checks',
      // The handle the stand holds (`LOCK_HANDLE_OF_XML`).
      lock_handle: 'B92E65858E83454C783181344F429D4BFD8E395D',
    },
    corpus: OWN_CHECK_VARIANT_CORPUS,
    login: 'SAPUSER01',
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: {
      action: 'delete',
      object_type: 'CHECK_VARIANT',
      object_name: 'ZMCP_OWN_CHECKS',
      // The handle the stand holds (`LOCK_HANDLE_OF_XML`).
      lock_handle: 'B92E65858E83454C783181344F429D4BFD8E395D',
    },
    corpus: OWN_CHECK_VARIANT_CORPUS,
    login: 'SAPUSER01',
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: {
      action: 'update',
      object_type: 'MESSAGE_CLASS_MESSAGE',
      parent_name: 'ZMSG_A',
      object_name: '001',
      msgtext: 'A message',
    },
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: {
      action: 'delete',
      object_type: 'MESSAGE_CLASS_MESSAGE',
      parent_name: 'ZMSG_A',
      object_name: '001',
    },
  },
  {
    chained: true,
    tool: 'HandlerSearch',
    args: {
      action: 'search_source',
      query: 'zcl_a',
      source_objects: [{ object_adt_type: 'CLAS/OC', object_name: 'ZCL_A' }],
    },
  },
  {
    chained: true,
    tool: 'HandlerSearch',
    args: {
      action: 'where_used',
      object_type: 'FUGR/FF',
      object_name: 'Z_MCP_SHR_FM',
      parent_name: 'ZMCP_SHR_FGRP',
    },
    corpus: CHAIN_FM_CORPUS,
  },
  {
    chained: true,
    tool: 'HandlerSearch',
    args: {
      action: 'where_used',
      object_type: 'CLAS/OC',
      object_name: 'ZCL_A',
      enable_all_types: true,
    },
  },
  {
    chained: true,
    tool: 'HandlerRun',
    args: {
      action: 'atc_run',
      atc_objects: [{ object_type: 'CLASS', object_name: 'ZCL_A' }],
    },
    corpus: {
      'GET /sap/bc/adt/atc/customizing':
        'atc-run-package-with-findings--01-atc-customizing',
      'POST /sap/bc/adt/atc/worklists':
        'atc-run-package-with-findings--02-atc-worklists',
      'POST /sap/bc/adt/atc/runs': 'atc-run-package-with-findings--03-atc-runs',
    },
  },
  // Core reads with their own chain, recorded into a read envelope (owner,
  // 2026-12-29): the core twins of the compact chain reads above.
  {
    chained: true,
    tool: 'GetObjectVersions',
    args: {
      object_type: 'function_module',
      object_name: 'Z_MCP_SHR_FM',
      function_group_name: 'ZMCP_SHR_FGRP',
    },
    corpus: CHAIN_FM_CORPUS,
  },
  {
    chained: true,
    tool: 'GetObjectVersions',
    args: { object_type: 'enhancement', object_name: 'ZENH_A' },
  },
  {
    chained: true,
    tool: 'GetObjectOutline',
    args: {
      object_type: 'CLAS/OC',
      object_name: 'ZMCP_D1_9E25_CL',
      view: 'parts',
    },
    corpus: {
      'GET /sap/bc/adt/oo/classes/zmcp_d1_9e25_cl/objectstructure':
        'read-outline-class--01-objectstructure',
    },
  },
  {
    chained: true,
    tool: 'GetEnhancements',
    args: { object_type: 'program', object_name: 'ZPROG_A' },
  },
  {
    chained: true,
    // A group's structure names its includes: a chain.
    tool: 'SearchSource',
    args: {
      query: 'function',
      objects: [{ object_type: 'FUGR/F', object_name: 'ZMCP_D19E25' }],
    },
    corpus: {
      'GET /sap/bc/adt/functions/groups/zmcp_d19e25/objectstructure':
        'read-outline-function-group--01-objectstructure',
    },
  },
  {
    chained: true,
    tool: 'GetWhereUsed',
    args: {
      object_type: 'FUGR/FF',
      object_name: 'ZMCP_SHR_FGRP|Z_MCP_SHR_FM',
    },
    corpus: CHAIN_FM_CORPUS,
  },
  {
    chained: true,
    tool: 'GetWhereUsed',
    args: {
      object_type: 'CLAS/OC',
      object_name: 'ZCL_A',
      enable_all_types: true,
    },
  },
  // Round 2 (owner, 2026-12-29): the chains the first inventory left out.
  {
    chained: true,
    tool: 'HandlerTransport',
    args: {
      action: 'create_request',
      description: 'Batch chain',
      owner: 'DEVELOPER',
    },
  },
  {
    chained: true,
    tool: 'HandlerTransport',
    args: {
      action: 'create_task',
      transport_number: TRANSPORT,
      target_user: 'DEVELOPER',
    },
  },
  {
    chained: true,
    tool: 'HandlerTest',
    args: { action: 'syntax', ...CHAIN_FM },
    corpus: CHAIN_FM_CORPUS,
  },
  {
    chained: true,
    tool: 'HandlerWrite',
    args: {
      action: 'create',
      object_type: 'MESSAGE_CLASS_MESSAGE',
      parent_name: 'ZMSG_A',
      object_name: '002',
      msgtext: 'A new message',
    },
  },
  // An Adobe form's metadata, once the search told the form's kind: a form
  // ADT writes, then a classic one (refused, nothing written).
  ...[
    ['ZMCP_SFP_M_BF09', 'search-adobe-form-new--01-quick-search'],
    ['ZMCP_SFP_M_F0D6', 'search-adobe-form-classic--01-quick-search'],
  ].map(([object_name, exchange]) => ({
    chained: true as const,
    tool: 'HandlerWrite',
    args: {
      action: 'update',
      object_type: 'ADOBE_FORM',
      object_name,
      part: 'metadata',
      source_code: DOCUMENT,
      lock_handle: LOCK_HANDLE,
      transport_request: TRANSPORT,
    },
    corpus: {
      'GET /sap/bc/adt/repository/informationsystem/search': exchange,
    },
  })),
];

export const SAMPLE_CALLS: readonly BatchEntryCase[] = [
  ...FULL,
  ...COMPACT,
  ...CREATE_CASES,
  ...DELETE_CASES,
  ...WRITES,
  ...TOGETHER,
  ...CHAIN_CASES,
];

/** The tools the table lists: batch mode is the compact sets'. */
const LISTED = new Set(batchEntries().map((entry) => entry.tool));

/** The batch proof: the sample calls of the tools the table lists. */
export const BATCH_ENTRY_CASES: readonly BatchEntryCase[] = SAMPLE_CALLS.filter(
  (sample) => LISTED.has(sample.tool),
);
