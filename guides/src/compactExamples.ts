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

import type { AdtCodes, TableMainOf } from '@mcp-abap-adt/lib/compact-shared';

/** A class's object-directory type: the main type of its code. */
const CLASS_DIRECTORY_TYPE: TableMainOf<'CLAS/OC'> = 'CLAS';

/** A class as an ABAP Unit run names it. */
const CLASS_RUN_TYPE: AdtCodes<'CLAS/OC'> = 'CLAS/OC';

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
  HandlerRead: [
    { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { object_type: 'PROGRAM', object_name: 'ZDEMO' },
    { object_type: 'INTERFACE', object_name: 'ZIF_DEMO' },
    { object_type: 'DDL', object_name: 'ZI_DEMO' },
    { object_type: 'TABLE', object_name: 'ZDEMO_TAB' },
    // With no part, a type with no source reads its metadata.
    { object_type: 'PACKAGE', object_name: 'ZDEMO' },
    { object_type: 'CLASS', object_name: 'ZCL_DEMO', part: 'outline' },
    { object_type: 'CLASS', object_name: 'ZCL_DEMO', part: 'versions' },
    {
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      part: 'version_source',
      version_id: '<version_id>',
    },
    {
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      part: 'version_diff',
      version_id_from: '<base version_id>',
      version_id_to: '<comparison version_id>',
    },
    { object_type: 'TRANSACTION', object_name: 'ZDEMO' },
    { object_type: 'RUNTIME_PROFILE' },
    {
      object_type: 'RUNTIME_PROFILE',
      object_name: '<trace id>',
      part: 'hitlist',
    },
  ],
  HandlerGetData: [
    { object_name: 'ZDEMO_TAB', max_rows: 100 },
    { sql_query: 'SELECT * FROM zdemo_tab', max_rows: 100 },
  ],
  HandlerSearch: [
    { action: 'search_object', query: 'ZCL_DEMO*' },
    { action: 'search_source', query: 'demo', packages: ['ZDEMO'] },
    { action: 'where_used', object_name: 'ZCL_DEMO', object_type: 'class' },
    { action: 'package_tree', package_name: 'ZDEMO' },
    { action: 'package_tree', package_name: 'ZDEMO', flat: true },
    { action: 'keyword_documentation', query: 'SELECT' },
    { action: 'transports' },
    { action: 'inactive_objects' },
    { action: 'adt_types' },
    {
      action: 'describe',
      objects: [{ object_type: 'class', object_name: 'ZCL_DEMO' }],
    },
    { action: 'object_list', object_type: 'program', object_name: 'ZDEMO' },
    { action: 'structures', structure_name: 'ZDEMO' },
    { action: 'type_info', type_name: 'ZDEMO' },
    { action: 'browse', object_search_pattern: 'ZDEMO*' },
  ],
  HandlerWrite: [
    {
      action: 'create',
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      package_name: 'ZDEMO',
      description: 'Demo class',
    },
    { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    {
      action: 'update',
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      source_code: '<the whole source>',
      lock_handle: '<lock_handle>',
    },
    {
      action: 'unlock',
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      lock_handle: '<lock_handle>',
    },
    { action: 'activate', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { action: 'validate', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { action: 'delete_check', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { action: 'delete', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { action: 'binding_types' },
    { action: 'activation_results', run_id: '<run_id>' },
  ],
  HandlerTest: [
    { action: 'syntax', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { action: 'syntax', object_type: 'PROGRAM', object_name: 'ZDEMO' },
    { action: 'unit_status', run_id: '<run_id>' },
    { action: 'unit_result', run_id: '<run_id>' },
    { action: 'cds_status', run_id: '<run_id>' },
    { action: 'cds_result', run_id: '<run_id>' },
    { action: 'atc_status', run_id: '<run_id>' },
    { action: 'atc_findings', worklist_id: '<worklist_id>' },
    { action: 'atc_results', created_by: '*' },
    { action: 'atc_result', display_id: '<display_id>' },
    { action: 'atc_customizing' },
    { action: 'atc_variants', name: 'ZDEMO*' },
    { action: 'atc_checks', check_names: ['<check from the list>'] },
    // A dictionary object's check, for the hints whose types are not code.
    { action: 'syntax', object_type: 'TABLE', object_name: 'ZDEMO_TAB' },
  ],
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
  HandlerAbapGit: [{ action: 'repos' }],
  // The runs first: a hint shows the first its schema takes, and a run
  // left on one target shows that target's.
  HandlerRun: [
    { action: 'run', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
    { action: 'run', object_type: 'PROGRAM', object_name: 'ZDEMO' },
    { action: 'schedule' },
    {
      action: 'unit_run',
      target: { kind: 'object', name: 'ZCL_DEMO', type: CLASS_RUN_TYPE },
    },
    {
      action: 'atc_run',
      atc_objects: [{ object_type: 'CLASS', object_name: 'ZCL_DEMO' }],
    },
  ],
  HandlerFeed: [
    { action: 'list' },
    { action: 'list', feed_type: 'gateway_errors' },
    { action: 'view', link: '<dump_id or link>' },
  ],
  HandlerDebug: [{ kind: 'abap', action: 'check_listener' }],
  // By URI only where the caller may run one (`uriRunnable`); else inline.
  HandlerScript: [
    { action: 'run', runs: [{ script_uri: '<script uri>' }] },
    { action: 'run', runs: [{ script: '<the program>' }] },
    { action: 'list' },
    { action: 'run_list' },
  ],
  HandlerResource: [
    { action: 'list', query: 'library' },
    { action: 'read', uri: '<uri>' },
    { action: 'write', text: '<text>' },
    { action: 'write', kind: 'script', text: '<the program>' },
    { action: 'discard', uri: '<uri>' },
  ],
  HandlerBatch: [{ action: 'begin' }],
  HandlerSession: [
    { action: 'leftover_list' },
    { action: 'leftover_logoff', handle: '<handle>' },
  ],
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
  HandlerRead: [
    {
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      part: 'elements',
      list: 'METHODS',
    },
    {
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      part: 'elements',
      read: 'METHOD_BODY',
      unit_name: 'RUN',
    },
    {
      object_type: 'PROGRAM',
      object_name: 'ZDEMO',
      part: 'elements',
      list: 'EVENTS',
    },
    {
      object_type: 'PROGRAM',
      object_name: 'ZDEMO',
      part: 'elements',
      read: 'EVENT_BODY',
      unit_name: 'START-OF-SELECTION',
      program_include: '<the include the list names it under>',
    },
    {
      object_type: 'PROGRAM',
      object_name: 'ZDEMO',
      part: 'elements',
      read: 'FORM_BODY',
      unit_name: 'CALC',
      start_line: 120,
      end_line: 160,
    },
    {
      object_type: 'FUNCTION_MODULE',
      object_name: 'Z_DEMO',
      parent_name: 'ZDEMO',
      part: 'elements',
      read: 'FUNCTION_MODULE_SIGNATURE',
    },
    {
      object_type: 'FUNCTION_GROUP',
      object_name: 'ZDEMO',
      part: 'elements',
      read: 'FUNCTION_MODULE_BODY',
      unit_name: 'Z_DEMO',
    },
  ],
};
