/**
 * The use cases of `analysis`: the goals of somebody who reads a system and
 * changes nothing. A name in an argument is an example; a value in angle
 * brackets comes from an earlier answer.
 */
import {
  COMPACT_SOURCE_PART_ADT_TYPES,
  type TableMainOf,
} from '@mcp-abap-adt/lib/compact-shared';
import type { UseCase } from './types.js';

/** The codes of a class and of a program, as an outline and an include list take them. */
const { CLASS, PROGRAM } = COMPACT_SOURCE_PART_ADT_TYPES;

// The main types a search by name is narrowed to.
const CLASSES: TableMainOf<'CLAS/OC'> = 'CLAS';
const TABLES: TableMainOf<'TABL/DT'> = 'TABL';
const ENHANCEMENTS: TableMainOf<'ENHO/XHH'> = 'ENHO';
const BINDINGS: TableMainOf<'SRVB/SVB'> = 'SRVB';
const ACCESS_CONTROLS: TableMainOf<'DCLS/DL'> = 'DCLS';

export const ANALYSIS_USE_CASES: readonly UseCase[] = [
  {
    name: 'explain-code',
    title: 'Explain unfamiliar code',
    group: 'analysis',
    task: 'Explain what a report, a transaction, a class or a function module does: who starts it, what it reads and writes, the flow, and what it calls.',
    core: [
      { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
      {
        tool: 'GetTransaction',
        args: { transaction_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: PROGRAM, object_name: 'ZDEMO' },
        when: 'a report',
      },
      {
        tool: 'GetIncludesList',
        args: { object_name: 'ZDEMO', object_type: PROGRAM },
        when: 'a report',
      },
      { tool: 'GetProgram', args: { program_name: 'ZDEMO' }, when: 'a report' },
      {
        tool: 'GetInclude',
        args: { include_name: 'ZDEMO_F01' },
        when: 'a report',
      },
      {
        tool: 'GetTextElements',
        args: { object_kind: 'program', object_name: 'ZDEMO' },
        when: 'a report',
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: CLASS, object_name: 'ZCL_DEMO', view: 'parts' },
        when: 'a class',
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
        when: 'a class',
      },
      { tool: 'GetClass', args: { class_name: 'ZCL_DEMO' }, when: 'a class' },
      {
        tool: 'GetLocalDefinitions',
        args: { class_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'GetLocalTypes',
        args: { class_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'GetLocalTestClass',
        args: { class_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'GetInterface',
        args: { interface_name: 'ZIF_DEMO' },
        when: 'a class',
      },
      {
        tool: 'GetFunctionModule',
        args: { function_module_name: 'Z_DEMO' },
        when: 'a function module',
      },
      {
        tool: 'GetFunctionGroup',
        args: { function_group_name: 'ZDEMO' },
        when: 'a function module',
      },
      {
        tool: 'GetFunctionInclude',
        args: { function_group_name: 'ZDEMO', include_name: 'LZDEMOTOP' },
        when: 'a function module',
      },
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: { action: 'search_object', object_name: 'ZDEMO*' },
      },
      {
        tool: 'HandlerRepository',
        args: { action: 'transaction', transaction_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'HandlerRepository',
        args: {
          action: 'include_tree',
          object_type: PROGRAM,
          object_name: 'ZDEMO',
        },
        when: 'a report',
      },
      {
        tool: 'HandlerGetPartial',
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO', list: 'EVENTS' },
        when: 'a report',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          read: 'FORM_BODY',
          name: 'GET_DATA',
        },
        when: 'a report',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'PROGRAM', program_name: 'ZDEMO' },
        when: 'a report',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'INCLUDE', include_name: 'ZDEMO_F01' },
        when: 'a report',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'PROGRAM_TEXT_ELEMENTS', object_name: 'ZDEMO' },
        when: 'a report',
      },
      {
        tool: 'HandlerGetPartial',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO', view: 'parts' },
        when: 'a class',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          read: 'METHOD_BODY',
          name: 'RUN',
        },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'CLASS', class_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'LOCAL_DEFINITIONS', class_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'LOCAL_TYPES', class_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'LOCAL_TEST_CLASS', class_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'INTERFACE', interface_name: 'ZIF_DEMO' },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'FUNCTION_MODULE',
          function_module_name: 'ZDEMO|Z_DEMO',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          view: 'index',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'INCLUDE', include_name: 'LZDEMOTOP' },
        when: 'a function module',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB', part: 'fields' },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
    ],
  },
  {
    name: 'assess-change-impact',
    title: 'Assess the impact of a change',
    group: 'analysis',
    task: 'Say what a planned change of an object, a method or a field affects: the direct and indirect users, the lines that use it, the enhancements inside it, and other open changes of the same objects.',
    core: [
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
      },
      {
        tool: 'GetWhereUsed',
        args: {
          object_name: 'ZCL_DEMO',
          object_type: 'class',
          in_object: { object_type: PROGRAM, object_name: 'ZDEMO' },
        },
      },
      {
        tool: 'SearchSource',
        args: { query: 'ZCL_DEMO', packages: ['ZDEMO'] },
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: PROGRAM, object_name: 'ZDEMO', view: 'parts' },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: PROGRAM,
          object_name: 'ZDEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
      },
      {
        tool: 'GetDataElement',
        args: { data_element_name: 'ZDEMO_DTEL' },
        when: 'a dictionary object',
      },
      {
        tool: 'GetDdicFields',
        args: { object_name: 'ZDEMO_TAB' },
        when: 'a dictionary object',
      },
      {
        tool: 'GetEnhancements',
        args: { object_name: 'ZDEMO', object_type: 'program' },
      },
      {
        tool: 'ListTransports',
        args: { user: 'DEVELOPER', modifiable_only: true },
      },
      {
        tool: 'ReadTransportObjects',
        args: { transport_number: 'DEVK900001' },
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
          in_object: { object_type: PROGRAM, object_name: 'ZDEMO' },
        },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: 'ZCL_DEMO',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerGetPartial',
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO', list: 'FORMS' },
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          read: 'FORM_BODY',
          name: 'GET_DATA',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DATA_ELEMENT', data_element_name: 'ZDEMO_DTEL' },
        when: 'a dictionary object',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB', part: 'fields' },
        when: 'a dictionary object',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'PROGRAM',
          program_name: 'ZDEMO',
          part: 'enhancements',
        },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'transports',
          user: 'DEVELOPER',
          modifiable_only: true,
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TRANSPORT', transport_number: 'DEVK900001' },
      },
    ],
  },
  {
    name: 'write-specification',
    title: 'Write a specification',
    group: 'analysis',
    task: 'Write the functional or technical specification of an existing development: its purpose, selection, data, rules, messages, outputs and extensions.',
    core: [
      { tool: 'GetProgram', args: { program_name: 'ZDEMO' } },
      {
        tool: 'GetIncludesList',
        args: { object_name: 'ZDEMO', object_type: PROGRAM },
      },
      { tool: 'GetInclude', args: { include_name: 'ZDEMO_F01' } },
      { tool: 'GetClass', args: { class_name: 'ZCL_DEMO' } },
      { tool: 'GetFunctionModule', args: { function_module_name: 'Z_DEMO' } },
      {
        tool: 'GetTextElements',
        args: { object_kind: 'program', object_name: 'ZDEMO' },
      },
      { tool: 'GetMessageClass', args: { message_class_name: 'ZDEMO' } },
      { tool: 'GetTable', args: { table_name: 'ZDEMO_TAB' } },
      { tool: 'GetStructure', args: { structure_name: 'ZDEMO_S' } },
      { tool: 'GetTableType', args: { table_type_name: 'ZDEMO_TT' } },
      { tool: 'GetDataElement', args: { data_element_name: 'ZDEMO_DTEL' } },
      { tool: 'GetDomain', args: { domain_name: 'ZDEMO_DOM' } },
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' } },
      {
        tool: 'GetEnhancements',
        args: { object_name: 'ZDEMO', object_type: 'program' },
      },
      { tool: 'GetTransaction', args: { transaction_name: 'ZDEMO' } },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO', object_type: 'program' },
      },
    ],
    compact: [
      {
        tool: 'HandlerGet',
        args: { object_type: 'PROGRAM', program_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerRepository',
        args: {
          action: 'include_tree',
          object_type: PROGRAM,
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'INCLUDE', include_name: 'ZDEMO_F01' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'CLASS', class_name: 'ZCL_DEMO' },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'FUNCTION_MODULE',
          function_module_name: 'ZDEMO|Z_DEMO',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'PROGRAM_TEXT_ELEMENTS', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'MESSAGE_CLASS', message_class_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB', part: 'fields' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'STRUCTURE', structure_name: 'ZDEMO_S' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE_TYPE', table_type_name: 'ZDEMO_TT' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DATA_ELEMENT', data_element_name: 'ZDEMO_DTEL' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DOMAIN', domain_name: 'ZDEMO_DOM' },
      },
      { tool: 'HandlerGet', args: { object_type: 'DDL', ddl_name: 'ZI_DEMO' } },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'PROGRAM',
          program_name: 'ZDEMO',
          part: 'enhancements',
        },
      },
      {
        tool: 'HandlerRepository',
        args: { action: 'transaction', transaction_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO',
          object_type: 'program',
        },
      },
    ],
  },
  {
    name: 'review-change',
    title: 'Review a change before activation',
    group: 'analysis',
    task: 'Review a saved, not activated change of a class, a program, a CDS view or a behavior definition: what differs from the active version, whether it is free of syntax errors, whom it affects, and what the stored ATC results say.',
    core: [
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'GetClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
        when: 'a class',
      },
      {
        tool: 'GetClass',
        args: { class_name: 'ZCL_DEMO', version: 'active' },
        when: 'a class',
      },
      {
        tool: 'CheckClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
        when: 'a class',
      },
      {
        tool: 'GetProgram',
        args: { program_name: 'ZDEMO', version: 'inactive' },
        when: 'a report',
      },
      {
        tool: 'CheckProgram',
        args: { program_name: 'ZDEMO', version: 'inactive' },
        when: 'a report',
      },
      {
        tool: 'GetDdl',
        args: { ddl_name: 'ZI_DEMO', version: 'inactive' },
        when: 'a CDS view',
      },
      {
        tool: 'CheckDdl',
        args: { ddl_name: 'ZI_DEMO', version: 'inactive' },
        when: 'a CDS view',
      },
      {
        tool: 'GetBehaviorDefinition',
        args: { behavior_definition_name: 'ZI_DEMO', version: 'inactive' },
        when: 'a behavior definition',
      },
      {
        tool: 'CheckBehaviorDefinition',
        args: { name: 'ZI_DEMO', version: 'inactive' },
        when: 'a behavior definition',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
      },
      { tool: 'ListATCResults', args: { created_by: '*' } },
      {
        tool: 'GetATCResult',
        args: { display_id: '<display_id from the list>' },
      },
    ],
    compact: [
      {
        tool: 'HandlerGet',
        args: { object_type: 'CLASS', class_name: 'ZCL_DEMO', part: 'draft' },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'CLASS',
          class_name: 'ZCL_DEMO',
          version: 'inactive',
        },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'CLASS',
          class_name: 'ZCL_DEMO',
          version: 'active',
        },
        when: 'a class',
      },
      {
        tool: 'HandlerCheckRun',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          version: 'inactive',
        },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'PROGRAM',
          program_name: 'ZDEMO',
          version: 'inactive',
        },
        when: 'a report',
      },
      {
        tool: 'HandlerCheckRun',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          version: 'inactive',
        },
        when: 'a report',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DDL', ddl_name: 'ZI_DEMO', version: 'inactive' },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerCheckRun',
        args: {
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
          version: 'inactive',
        },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          behavior_definition_name: 'ZI_DEMO',
          version: 'inactive',
        },
        when: 'a behavior definition',
      },
      {
        tool: 'HandlerCheckRun',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
          version: 'inactive',
        },
        when: 'a behavior definition',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'atc_results', created_by: '*' },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'atc_result',
          display_id: '<display_id from the list>',
        },
      },
    ],
  },
  {
    name: 'find-business-rule',
    title: 'Find a business rule',
    group: 'analysis',
    task: 'Find where the code decides something known only by its effect: a message text, a status, a customizing table or a term. Show the rule and the settings it reads.',
    core: [
      {
        tool: 'GetMessageClass',
        args: { message_class_name: 'ZDEMO' },
        when: 'known by a message',
      },
      {
        tool: 'SearchSource',
        args: { query: 'e001(zdemo)', packages: ['ZDEMO'] },
      },
      {
        tool: 'SearchObject',
        args: { object_name: 'ZDEMO*', object_type: TABLES },
        when: 'known by a table',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO_TAB', object_type: 'table' },
        when: 'known by a table',
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: CLASS, object_name: 'ZCL_DEMO', view: 'parts' },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
      },
      { tool: 'GetFunctionModule', args: { function_module_name: 'Z_DEMO' } },
      { tool: 'GetInclude', args: { include_name: 'ZDEMO_F01' } },
      {
        tool: 'GetSqlQuery',
        args: { sql_query: 'SELECT * FROM zdemo_tab', row_number: 20 },
      },
    ],
    compact: [
      {
        tool: 'HandlerGet',
        args: { object_type: 'MESSAGE_CLASS', message_class_name: 'ZDEMO' },
        when: 'known by a message',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: 'e001(zdemo)',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: 'ZDEMO*',
          object_type: TABLES,
        },
        when: 'known by a table',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO_TAB',
          object_type: 'table',
        },
        when: 'known by a table',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          list: 'METHODS',
        },
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          read: 'METHOD_BODY',
          name: 'RUN',
        },
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          read: 'FUNCTION_MODULE_BODY',
          function_group_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'INCLUDE', include_name: 'ZDEMO_F01' },
      },
      {
        tool: 'HandlerGetData',
        args: { sql_query: 'SELECT * FROM zdemo_tab', max_rows: 20 },
      },
    ],
  },
  {
    name: 'find-enhancements',
    title: 'Find the enhancements and BAdIs of a process',
    group: 'analysis',
    task: 'List what customer code runs inside a standard process, starting at its transaction or program: the source code plug-ins, the enhanced classes, the BAdIs it calls and the classes that implement their interfaces.',
    core: [
      { tool: 'GetTransaction', args: { transaction_name: 'ZDEMO' } },
      {
        tool: 'GetIncludesList',
        args: { object_name: 'ZDEMO', object_type: PROGRAM },
      },
      {
        tool: 'GetEnhancements',
        args: {
          object_name: 'ZDEMO',
          object_type: 'program',
          include_nested: true,
        },
      },
      {
        tool: 'GetEnhancementImpl',
        args: { enhancement_spot: 'enhoxhh', enhancement_name: 'ZDEMO_ENH' },
        when: 'a source code plug-in',
      },
      {
        tool: 'SearchObject',
        args: { object_name: 'Z*', object_type: ENHANCEMENTS },
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'enhancement', object_name: 'ZDEMO_ENH' },
        when: 'an enhanced class',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'include',
          content_uri: '<content_uri from the list>',
        },
        when: 'an enhanced class',
      },
      {
        tool: 'SearchSource',
        args: { query: 'GET BADI', packages: ['ZDEMO'] },
        when: 'a BAdI',
      },
      {
        tool: 'GetEnhancementSpot',
        args: { enhancement_spot: 'ZDEMO_SPOT' },
        when: 'a BAdI',
      },
      {
        tool: 'GetInterface',
        args: { interface_name: 'ZIF_EX_DEMO' },
        when: 'a BAdI',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZIF_EX_DEMO', object_type: 'interface' },
        when: 'a BAdI',
      },
      { tool: 'GetClass', args: { class_name: 'ZCL_IM_DEMO' }, when: 'a BAdI' },
    ],
    compact: [
      {
        tool: 'HandlerRepository',
        args: { action: 'transaction', transaction_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerRepository',
        args: {
          action: 'include_tree',
          object_type: PROGRAM,
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'PROGRAM',
          program_name: 'ZDEMO',
          part: 'enhancements',
          include_nested: true,
        },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'FUNCTION_GROUP',
          function_group_name: 'ZDEMO',
          part: 'enhancements',
        },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          enhancement_name: 'ZDEMO_ENH',
        },
        when: 'a source code plug-in',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: 'Z*',
          object_type: ENHANCEMENTS,
        },
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'enhancement',
          object_name: 'ZDEMO_ENH',
        },
        when: 'an enhanced class',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'include',
          content_uri: '<content_uri from the list>',
        },
        when: 'an enhanced class',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: 'GET BADI',
          packages: ['ZDEMO'],
        },
        when: 'a BAdI',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'ENHANCEMENT_SPOT',
          enhancement_spot: 'ZDEMO_SPOT',
        },
        when: 'a BAdI',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'INTERFACE', interface_name: 'ZIF_EX_DEMO' },
        when: 'a BAdI',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZIF_EX_DEMO',
          object_type: 'interface',
        },
        when: 'a BAdI',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'CLASS', class_name: 'ZCL_IM_DEMO' },
        when: 'a BAdI',
      },
    ],
  },
  {
    name: 'trace-field',
    title: 'Trace a field',
    group: 'analysis',
    task: 'Follow a field from where it is shown or stored to its origin: its type and values, the views and structures that carry it, and the code that fills it.',
    core: [
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      { tool: 'GetTable', args: { table_name: 'ZDEMO_TAB' } },
      { tool: 'GetStructure', args: { structure_name: 'ZDEMO_S' } },
      { tool: 'GetDataElement', args: { data_element_name: 'ZDEMO_DTEL' } },
      { tool: 'GetDomain', args: { domain_name: 'ZDEMO_DOM' } },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO_TAB', object_type: 'table' },
      },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' } },
      { tool: 'SearchSource', args: { query: 'amount', packages: ['ZDEMO'] } },
      {
        tool: 'GetObjectOutline',
        args: { object_type: CLASS, object_name: 'ZCL_DEMO', view: 'parts' },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
      },
    ],
    compact: [
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB', part: 'fields' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'STRUCTURE', structure_name: 'ZDEMO_S' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DATA_ELEMENT', data_element_name: 'ZDEMO_DTEL' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DOMAIN', domain_name: 'ZDEMO_DOM' },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO_TAB',
          object_type: 'table',
        },
      },
      { tool: 'HandlerGet', args: { object_type: 'DDL', ddl_name: 'ZI_DEMO' } },
      {
        tool: 'HandlerSystem',
        args: { action: 'search_source', query: 'amount', packages: ['ZDEMO'] },
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          read: 'METHOD_BODY',
          name: 'RUN',
        },
      },
    ],
  },
  {
    name: 'find-reusable-api',
    title: 'Find a reusable API',
    group: 'analysis',
    task: 'Find an existing class, interface, function module or CDS view that does what is needed: its signature, the types it takes, an example of its use and who uses it.',
    core: [
      {
        tool: 'SearchObject',
        args: { object_name: '*DEMO*', object_type: CLASSES },
      },
      { tool: 'GetPackageTree', args: { package_name: 'ZDEMO' } },
      {
        tool: 'GetObjectOutline',
        args: { object_type: CLASS, object_name: 'ZCL_DEMO', view: 'parts' },
        when: 'a class',
      },
      { tool: 'GetClass', args: { class_name: 'ZCL_DEMO' }, when: 'a class' },
      {
        tool: 'GetInterface',
        args: { interface_name: 'ZIF_DEMO' },
        when: 'a class',
      },
      {
        tool: 'GetFunctionModule',
        args: { function_module_name: 'Z_DEMO' },
        when: 'a function module',
      },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' }, when: 'a CDS view' },
      { tool: 'GetStructure', args: { structure_name: 'ZDEMO_S' } },
      { tool: 'GetTableType', args: { table_type_name: 'ZDEMO_TT' } },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO_USER',
          targets: [{ ref: '<ref from the outline>' }],
        },
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: '*DEMO*',
          object_type: CLASSES,
        },
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'package_tree', package_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          read: 'CLASS_DEFINITION',
        },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'INTERFACE', interface_name: 'ZIF_DEMO' },
        when: 'a class',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          read: 'FUNCTION_MODULE_SIGNATURE',
          function_group_name: 'ZDEMO',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DDL', ddl_name: 'ZI_DEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'STRUCTURE', structure_name: 'ZDEMO_S' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE_TYPE', table_type_name: 'ZDEMO_TT' },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO_USER',
          read: 'METHOD_BODY',
          name: 'RUN',
        },
      },
    ],
  },
  {
    name: 'check-transport',
    title: "Check a transport's contents",
    group: 'analysis',
    task: 'Say what a transport carries, whether it is complete and released, what its log says, and what it changes in each object.',
    core: [
      { tool: 'ListTransports', args: { user: 'DEVELOPER' } },
      { tool: 'GetTransport', args: { transport_number: 'DEVK900001' } },
      {
        tool: 'ReadTransportObjects',
        args: { transport_number: 'DEVK900001' },
      },
      {
        tool: 'ReadTransportActionLog',
        args: { transport_number: 'DEVK900001' },
      },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'class', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: { action: 'transports', user: 'DEVELOPER' },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'TRANSPORT',
          transport_number: 'DEVK900001',
          part: 'metadata',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TRANSPORT', transport_number: 'DEVK900001' },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'TRANSPORT',
          transport_number: 'DEVK900001',
          part: 'action_log',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'CLASS', class_name: 'ZCL_DEMO', part: 'draft' },
      },
      {
        tool: 'HandlerVersionHistory',
        args: { action: 'list', object_type: 'class', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
    ],
  },
  {
    name: 'compare-versions',
    title: 'What changed between versions',
    group: 'analysis',
    task: 'Say what changed in an object between two versions, or since a date, when, and with which transport.',
    core: [
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'class', object_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'interface', object_name: 'ZIF_DEMO' },
        when: 'an interface',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'program', object_name: 'ZDEMO' },
        when: 'a report',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'include', object_name: 'ZDEMO_F01' },
        when: 'an include',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'function_module', object_name: 'ZDEMO|Z_DEMO' },
        when: 'a function module',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'ddl', object_name: 'ZI_DEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'behavior_definition', object_name: 'ZI_DEMO' },
        when: 'a behavior definition',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'table', object_name: 'ZDEMO_TAB' },
        when: 'a table',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'structure', object_name: 'ZDEMO_S' },
        when: 'a structure',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'class',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'class',
          content_uri: '<content_uri from the list>',
        },
      },
      { tool: 'GetTransport', args: { transport_number: 'DEVK900001' } },
      {
        tool: 'ReadTransportObjects',
        args: { transport_number: 'DEVK900001' },
      },
    ],
    compact: [
      {
        tool: 'HandlerVersionHistory',
        args: { action: 'list', object_type: 'class', object_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'interface',
          object_name: 'ZIF_DEMO',
        },
        when: 'an interface',
      },
      {
        tool: 'HandlerVersionHistory',
        args: { action: 'list', object_type: 'program', object_name: 'ZDEMO' },
        when: 'a report',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'include',
          object_name: 'ZDEMO_F01',
        },
        when: 'an include',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'function_module',
          object_name: 'ZDEMO|Z_DEMO',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerVersionHistory',
        args: { action: 'list', object_type: 'ddl', object_name: 'ZI_DEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'behavior_definition',
          object_name: 'ZI_DEMO',
        },
        when: 'a behavior definition',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'table',
          object_name: 'ZDEMO_TAB',
        },
        when: 'a table',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'structure',
          object_name: 'ZDEMO_S',
        },
        when: 'a structure',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'diff',
          object_type: 'class',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'class',
          content_uri: '<content_uri from the list>',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TRANSPORT', transport_number: 'DEVK900001' },
      },
    ],
  },
  {
    name: 'explain-service',
    title: 'Explain a RAP application or OData service',
    group: 'analysis',
    task: 'Explain a RAP application or an OData service from its binding down: the exposed entities, the views, the behavior, the code that implements it, and its URL.',
    core: [
      {
        tool: 'SearchObject',
        args: { object_name: 'ZUI_DEMO*', object_type: BINDINGS },
      },
      {
        tool: 'GetServiceBinding',
        args: { service_binding_name: 'ZUI_DEMO_O4' },
      },
      {
        tool: 'GetServiceBindingPreviewUrl',
        args: { service_binding_name: 'ZUI_DEMO_O4' },
      },
      {
        tool: 'GetServiceDefinition',
        args: { service_definition_name: 'ZUI_DEMO' },
      },
      { tool: 'GetDdl', args: { ddl_name: 'ZC_DEMO' } },
      {
        tool: 'GetMetadataExtension',
        args: { metadata_extension_name: 'ZC_DEMO' },
      },
      {
        tool: 'GetBehaviorDefinition',
        args: { behavior_definition_name: 'ZI_DEMO' },
      },
      { tool: 'GetClass', args: { class_name: 'ZBP_I_DEMO' } },
      { tool: 'GetLocalTypes', args: { class_name: 'ZBP_I_DEMO' } },
      { tool: 'GetTable', args: { table_name: 'ZDEMO_TAB' } },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: 'ZUI_DEMO*',
          object_type: BINDINGS,
        },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'SERVICE_BINDING',
          service_binding_name: 'ZUI_DEMO_O4',
        },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'SERVICE_BINDING',
          service_binding_name: 'ZUI_DEMO_O4',
          part: 'urls',
        },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'SERVICE_DEFINITION',
          service_definition_name: 'ZUI_DEMO',
        },
      },
      { tool: 'HandlerGet', args: { object_type: 'DDL', ddl_name: 'ZC_DEMO' } },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'METADATA_EXTENSION',
          metadata_extension_name: 'ZC_DEMO',
        },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          behavior_definition_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'CLASS', class_name: 'ZBP_I_DEMO' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'LOCAL_TYPES', class_name: 'ZBP_I_DEMO' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB' },
      },
    ],
  },
  {
    name: 'package-overview',
    title: 'Overview of a package',
    group: 'analysis',
    task: 'Describe a package: its subpackages and objects, the entry points, the main tables and classes, and how they depend on each other and on other packages.',
    core: [
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO', include_descriptions: true },
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: CLASS, object_name: 'ZCL_DEMO' },
      },
      { tool: 'GetProgram', args: { program_name: 'ZDEMO' } },
      { tool: 'GetFunctionGroup', args: { function_group_name: 'ZDEMO' } },
      { tool: 'GetTable', args: { table_name: 'ZDEMO_TAB' } },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' } },
      {
        tool: 'GetWhereUsed',
        args: {
          objects: [
            { object_name: 'ZCL_DEMO', object_type: 'class' },
            { object_name: 'ZDEMO_TAB', object_type: 'table' },
          ],
        },
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: {
          action: 'package_tree',
          package_name: 'ZDEMO',
          include_descriptions: true,
        },
      },
      {
        tool: 'HandlerGetPartial',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO', view: 'kinds' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'PROGRAM', program_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          view: 'index',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB' },
      },
      { tool: 'HandlerGet', args: { object_type: 'DDL', ddl_name: 'ZI_DEMO' } },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          objects: [
            { object_name: 'ZCL_DEMO', object_type: 'class' },
            { object_name: 'ZDEMO_TAB', object_type: 'table' },
          ],
        },
      },
    ],
  },
  {
    name: 'find-authorization-checks',
    title: 'Which authorizations the code checks',
    group: 'analysis',
    task: 'List the authorization objects and values a transaction, a report, a class or a CDS view checks, with the line of each check and what happens when it fails.',
    core: [
      {
        tool: 'GetTransaction',
        args: { transaction_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'SearchSource',
        args: { query: 'AUTHORITY-CHECK', packages: ['ZDEMO'] },
      },
      {
        tool: 'GetIncludesList',
        args: { object_name: 'ZDEMO', object_type: PROGRAM },
      },
      { tool: 'GetInclude', args: { include_name: 'ZDEMO_F01' } },
      {
        tool: 'GetObjectOutline',
        args: { object_type: CLASS, object_name: 'ZCL_DEMO', view: 'parts' },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
      },
      { tool: 'GetFunctionModule', args: { function_module_name: 'Z_DEMO' } },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' }, when: 'a CDS view' },
      {
        tool: 'SearchObject',
        args: { object_name: 'ZI_DEMO*', object_type: ACCESS_CONTROLS },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'access_control', object_name: 'ZI_DEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'access_control',
          content_uri: '<content_uri from the list>',
        },
        when: 'a CDS view',
      },
    ],
    compact: [
      {
        tool: 'HandlerRepository',
        args: { action: 'transaction', transaction_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: 'AUTHORITY-CHECK',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerRepository',
        args: {
          action: 'include_tree',
          object_type: PROGRAM,
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'INCLUDE', include_name: 'ZDEMO_F01' },
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          read: 'METHOD_BODY',
          name: 'RUN',
        },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'FUNCTION_MODULE',
          function_module_name: 'ZDEMO|Z_DEMO',
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DDL', ddl_name: 'ZI_DEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: 'ZI_DEMO*',
          object_type: ACCESS_CONTROLS,
        },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'access_control',
          object_name: 'ZI_DEMO',
        },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'access_control',
          content_uri: '<content_uri from the list>',
        },
        when: 'a CDS view',
      },
    ],
  },
  {
    name: 'check-data',
    title: 'Check data against an assumption',
    group: 'analysis',
    task: 'Check whether the stored data is as the code or a person assumes: count, sample or compare rows of tables and CDS views, knowing the keys, the types and the allowed values.',
    core: [
      {
        tool: 'SearchObject',
        args: { object_name: 'ZDEMO*', object_type: TABLES },
      },
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      { tool: 'GetDataElement', args: { data_element_name: 'ZDEMO_DTEL' } },
      { tool: 'GetDomain', args: { domain_name: 'ZDEMO_DOM' } },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' }, when: 'a CDS view' },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            'SELECT status, COUNT( * ) AS cnt FROM zdemo_tab GROUP BY status',
          row_number: 100,
        },
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: 'ZDEMO*',
          object_type: TABLES,
        },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB', part: 'fields' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DATA_ELEMENT', data_element_name: 'ZDEMO_DTEL' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DOMAIN', domain_name: 'ZDEMO_DOM' },
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DDL', ddl_name: 'ZI_DEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            'SELECT status, COUNT( * ) AS cnt FROM zdemo_tab GROUP BY status',
          max_rows: 100,
        },
      },
    ],
  },
];
