/**
 * The compact guides' examples: per tool, the least arguments of a route
 * (its dispatch value, when it has one) that the call takes as shown, each
 * checked against the handler's code and its registered schema
 * (`examples.test.ts` runs every one through the schema's own rules on
 * each variant that offers its route). A guide shows a tool's first example
 * whose route the caller's registered schema still offers; a tool or route
 * with none here shows no example rather than a wrong one. A value in
 * angle brackets comes from an earlier answer; the names are examples.
 */

import {
  COMPACT_SOURCE_PART_ADT_TYPES,
  type TableMainOf,
} from '@mcp-abap-adt/lib/compact-shared';

/** A class's object-directory type: the main type of its code. */
const CLASS_DIRECTORY_TYPE: TableMainOf<'CLAS/OC'> = 'CLAS';

/** An argument value as an example writes it. */
export type ExampleValue =
  | string
  | number
  | boolean
  | readonly ExampleValue[]
  | { readonly [key: string]: ExampleValue };

/** One example: the arguments of a call, its dispatch value among them. */
export type Example = Readonly<Record<string, ExampleValue>>;

export const COMPACT_EXAMPLES: Readonly<Record<string, readonly Example[]>> = {
  HandlerGet: [
    { object_type: 'CLASS', class_name: 'ZCL_DEMO' },
    { object_type: 'PROGRAM', program_name: 'ZDEMO' },
    { object_type: 'INTERFACE', interface_name: 'ZIF_DEMO' },
    { object_type: 'DDL', ddl_name: 'ZI_DEMO' },
    { object_type: 'TABLE', table_name: 'ZDEMO_TAB' },
    // A package has no source: its contents are read.
    { object_type: 'PACKAGE', package_name: 'ZDEMO', part: 'contents' },
    // Named by object_name, as the write tools name it; with no part, a
    // type with no source reads its metadata.
    { object_type: 'PACKAGE', object_name: 'ZDEMO' },
  ],
  HandlerGetPartial: [
    { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { object_type: 'PROGRAM', object_name: 'ZDEMO' },
    { object_type: 'INTERFACE', object_name: 'ZIF_DEMO' },
  ],
  HandlerGetData: [
    { object_name: 'ZDEMO_TAB', max_rows: 100 },
    { sql_query: 'SELECT * FROM zdemo_tab', max_rows: 100 },
  ],
  HandlerRepository: [
    { action: 'inactive_objects' },
    { action: 'transaction', transaction_name: 'ZDEMO' },
    { action: 'adt_types' },
    { action: 'describe', objects: [{ name: 'ZCL_DEMO', type: 'class' }] },
    {
      action: 'object_list',
      parent_type: 'program',
      parent_name: 'ZDEMO',
    },
    {
      action: 'include_tree',
      objects: [
        {
          object_type: COMPACT_SOURCE_PART_ADT_TYPES.PROGRAM,
          object_name: 'ZDEMO',
        },
      ],
    },
    { action: 'structures', structure_name: 'ZDEMO' },
    { action: 'type_info', type_name: 'ZDEMO' },
  ],
  HandlerVersionHistory: [
    { action: 'list', object_type: 'enhancement', object_name: 'ZDEMO' },
    { action: 'source', object_type: 'class', content_uri: '<content_uri>' },
    {
      action: 'diff',
      object_type: 'class',
      content_uri_from: '<base content_uri>',
      content_uri_to: '<comparison content_uri>',
    },
  ],
  HandlerSystem: [
    { action: 'search_object', object_name: 'ZCL_DEMO*' },
    { action: 'search_source', query: 'demo', packages: ['ZDEMO'] },
    { action: 'where_used', object_name: 'ZCL_DEMO', object_type: 'class' },
    { action: 'package_tree', package_name: 'ZDEMO' },
    { action: 'keyword_documentation', query: 'SELECT' },
    { action: 'transports' },
    {
      action: 'atc_run',
      atc_objects: [{ name: 'ZCL_DEMO', type: 'class' }],
    },
    { action: 'atc_status', run_id: '<run_id>' },
    { action: 'atc_findings', worklist_id: '<worklist_id>' },
    { action: 'atc_results', created_by: '*' },
    { action: 'atc_result', display_id: '<display_id>' },
  ],
  HandlerLock: [
    { object_type: 'CLASS', action: 'lock', object_name: 'ZCL_DEMO' },
    { object_type: 'PROGRAM', action: 'lock', object_name: 'ZDEMO' },
  ],
  HandlerUpdate: [
    {
      object_type: 'CLASS',
      class_name: 'ZCL_DEMO',
      source_code: '<the whole source>',
      lock_handle: '<lock_handle>',
    },
  ],
  HandlerActivate: [
    { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { object_type: 'PROGRAM', object_name: 'ZDEMO' },
  ],
  HandlerValidate: [{ object_type: 'CLASS', object_name: 'ZCL_DEMO' }],
  HandlerCreate: [
    {
      object_type: 'CLASS',
      class_name: 'ZCL_DEMO',
      package_name: 'ZDEMO',
      description: 'Demo class',
    },
  ],
  HandlerDeletionCheck: [{ object_type: 'CLASS', object_name: 'ZCL_DEMO' }],
  HandlerDelete: [{ object_type: 'CLASS', class_name: 'ZCL_DEMO' }],
  HandlerCheckRun: [
    { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { object_type: 'PROGRAM', object_name: 'ZDEMO' },
  ],
  HandlerUnitTestStatus: [{ run_id: '<run_id>' }],
  HandlerUnitTestResult: [{ run_id: '<run_id>' }],
  HandlerCdsUnitTestStatus: [{ run_id: '<run_id>' }],
  HandlerCdsUnitTestResult: [{ run_id: '<run_id>' }],
  HandlerServiceBindingListTypes: [{}],
  HandlerTransport: [
    { action: 'create_request', description: 'Demo change' },
    {
      action: 'create_task',
      transport_number: '<request number>',
      target_user: '<SAP user>',
    },
    {
      action: 'add_object',
      transport_number: '<task number>',
      object_name: 'ZCL_DEMO',
      object_type: CLASS_DIRECTORY_TYPE,
    },
    {
      action: 'remove_object',
      transport_number: '<task number>',
      object_name: 'ZCL_DEMO',
      object_type: CLASS_DIRECTORY_TYPE,
      position: '<position>',
    },
    {
      action: 'move_objects',
      transport_number: '<task number>',
      target_number: '<other task number>',
      objects: [
        {
          object_name: 'ZCL_DEMO',
          object_type: CLASS_DIRECTORY_TYPE,
          position: '<position>',
        },
      ],
    },
    { action: 'sort_and_compress', transport_number: '<task number>' },
  ],
  HandlerAbapGitGet: [{ action: 'repos' }],
  HandlerProfileList: [{}],
  HandlerProfileView: [{ trace_id_or_uri: '<trace id>', view: 'hitlist' }],
  HandlerProfileRun: [
    { target_type: 'CLASS', class_name: 'ZCL_DEMO' },
    { target_type: 'PROGRAM', program_name: 'ZDEMO' },
  ],
  HandlerFeed: [
    { action: 'list' },
    { action: 'list', feed_type: 'gateway_errors' },
    { action: 'view', link: '<dump_id or link>' },
  ],
  HandlerDebugSession: [{ kind: 'abap', operation: 'checkListener' }],
  // By URI only where the caller may run one (`uriRunnable`); else inline.
  HandlerScriptRun: [
    { script_uri: '<script uri>' },
    { script: '<the program>' },
  ],
  HandlerScriptRuns: [
    { runs: [{ script_uri: '<script uri>' }] },
    { runs: [{ script: '<the program>' }] },
  ],
  HandlerScriptGet: [{}],
  HandlerScriptStop: [{ handle: '<handle>' }],
  WriteScript: [{ script: '<the program>' }],
  ListResources: [{ query: 'library' }],
  ReadResource: [{ uri: '<uri>' }],
  WriteResource: [{ text: '<text>' }],
  DiscardResource: [{ uri: '<uri>' }],
  HandlerBatch: [{ action: 'begin' }],
  HandlerLeftoverSessionList: [{}],
  HandlerLeftoverSessionLogoff: [{ handle: '<handle>' }],
};

/**
 * The reads of one unit by name and the lists of names (`read`, `list`),
 * shown in a compact hint beside its tool's example, each whose route the
 * caller's registered schema offers (`examples.test.ts` runs each through
 * the schema as the table above). A range is in the include's lines, as
 * the list gives them.
 */
export const COMPACT_UNIT_EXAMPLES: Readonly<
  Record<string, readonly Example[]>
> = {
  HandlerGetPartial: [
    { object_type: 'CLASS', object_name: 'ZCL_DEMO', list: 'METHODS' },
    {
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      read: 'METHOD_BODY',
      name: 'RUN',
    },
    { object_type: 'PROGRAM', object_name: 'ZDEMO', list: 'EVENTS' },
    {
      object_type: 'PROGRAM',
      object_name: 'ZDEMO',
      read: 'EVENT_BODY',
      name: 'START-OF-SELECTION',
      include: '<the include the list names it under>',
    },
    {
      object_type: 'PROGRAM',
      object_name: 'ZDEMO',
      read: 'FORM_BODY',
      name: 'CALC',
      start_line: 120,
      end_line: 160,
    },
    {
      object_type: 'FUNCTION_MODULE',
      object_name: 'Z_DEMO',
      function_group_name: 'ZDEMO',
      read: 'FUNCTION_MODULE_SIGNATURE',
    },
    {
      object_type: 'FUNCTION_GROUP',
      object_name: 'ZDEMO',
      read: 'FUNCTION_MODULE_BODY',
      name: 'Z_DEMO',
    },
  ],
};
