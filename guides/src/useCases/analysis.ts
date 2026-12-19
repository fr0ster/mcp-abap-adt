/**
 * The use cases of `analysis`: the goals of somebody who reads a system and
 * changes nothing. A name in an argument is an example; a value in angle
 * brackets comes from an earlier answer.
 */
import {
  COMPACT_ACTIVATE_ROUTES,
  COMPACT_SOURCE_PART_ADT_TYPES,
  type TableMainOf,
} from '@mcp-abap-adt/lib/compact-shared';
import type { UseCase } from './types.js';

/** The codes of a class and of a program, as an outline and an include list take them. */
const { CLASS, PROGRAM } = COMPACT_SOURCE_PART_ADT_TYPES;
/** The code of a behavior definition, as the where-used list takes it. */
const { BEHAVIOR_DEFINITION } = COMPACT_ACTIVATE_ROUTES;

// The main types a search by name is narrowed to.
const SPOTS: TableMainOf<'ENHS/XSB'> = 'ENHS';
const BINDINGS: TableMainOf<'SRVB/SVB'> = 'SRVB';

export const ANALYSIS_USE_CASES: readonly UseCase[] = [
  {
    name: 'explain-code',
    title: 'Explain unfamiliar code',
    group: 'analysis',
    task: 'Explain what a report, a transaction, a class or a function module does: who starts it, what it reads and writes, the flow, and what it calls. A transaction is followed to its program.',
    arguments: [
      {
        name: 'object',
        description:
          'The report, transaction, class or function module to explain, by its type and name.',
        required: true,
      },
      {
        name: 'question',
        description: 'What you want to know about it in particular.',
        required: false,
      },
    ],
    core: [
      { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
      {
        tool: 'GetTransaction',
        args: { transaction_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          row_number: 1,
        },
        when: 'a transaction',
        system: 'onprem',
      },
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO' },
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
        args: { object_name: 'ZDEMO', object_type: 'program' },
        when: 'a report',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
        when: 'a class',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO|Z_DEMO', object_type: 'function' },
        when: 'a function module',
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
        tool: 'HandlerGetData',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          max_rows: 1,
        },
        when: 'a transaction',
        system: 'onprem',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'package_tree', package_name: 'ZDEMO' },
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
        args: { object_type: 'FUNCTION_GROUP', function_group_name: 'ZDEMO' },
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
          object_name: 'ZDEMO',
          object_type: 'program',
        },
        when: 'a report',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
        when: 'a class',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO|Z_DEMO',
          object_type: 'function',
        },
        when: 'a function module',
      },
    ],
  },
  {
    name: 'assess-change-impact',
    title: 'Assess the impact of a change',
    group: 'analysis',
    task: 'Say what a planned change of an object, a method or a field affects: its users and the users of those, the lines that use it, the enhancements inside it, whether somebody holds an unactivated change of it, and whether an open transport of a developer you name carries it.',
    arguments: [
      {
        name: 'object',
        description: 'The object to change, by its type and name.',
        required: true,
      },
      {
        name: 'part',
        description: 'The one method, routine or field that changes.',
        required: false,
      },
      {
        name: 'change',
        description: 'What you plan to change.',
        required: false,
      },
      {
        name: 'package',
        description:
          'The package whose source is searched for calls the list of users does not show.',
        required: false,
      },
      {
        name: 'developer',
        description:
          'A developer whose open transports are looked through for the object.',
        required: false,
      },
    ],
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
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO', object_type: 'program' },
        when: 'the users of a user',
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          view: 'parts',
          element_name: 'RUN',
        },
        when: 'a method',
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
        when: 'a method',
      },
      {
        tool: 'SearchSource',
        args: { query: 'run(', packages: ['ZDEMO'] },
        when: 'a method',
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: PROGRAM, object_name: 'ZDEMO', view: 'parts' },
        when: 'a program',
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: PROGRAM,
          object_name: 'ZDEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
        when: 'a program',
      },
      {
        tool: 'GetEnhancements',
        args: {
          object_name: 'ZDEMO',
          object_type: 'program',
          include_nested: true,
        },
        when: 'a program',
      },
      {
        tool: 'GetDataElement',
        args: { data_element_name: 'ZDEMO_DTEL' },
        when: 'a field or a data element',
      },
      {
        tool: 'GetDdicFields',
        args: { object_name: 'ZDEMO_TAB' },
        when: 'a field or a data element',
      },
      {
        tool: 'GetWhereUsed',
        args: {
          objects: [
            { object_name: 'ZDEMO_TAB', object_type: 'table' },
            { object_name: 'ZDEMO_DTEL', object_type: 'dataelement' },
          ],
        },
        when: 'a field or a data element',
      },
      {
        tool: 'SearchSource',
        args: { query: 'amount', packages: ['ZDEMO'] },
        when: 'a field or a data element',
      },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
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
          action: 'where_used',
          object_name: 'ZDEMO',
          object_type: 'program',
        },
        when: 'the users of a user',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          list: 'METHODS',
        },
        when: 'a method',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          read: 'METHOD_BODY',
          name: 'RUN',
        },
        when: 'a method',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'search_source', query: 'run(', packages: ['ZDEMO'] },
        when: 'a method',
      },
      {
        tool: 'HandlerGetPartial',
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO', list: 'FORMS' },
        when: 'a program',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          read: 'FORM_BODY',
          name: 'GET_DATA',
        },
        when: 'a program',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'PROGRAM',
          program_name: 'ZDEMO',
          part: 'enhancements',
          include_nested: true,
        },
        when: 'a program',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DATA_ELEMENT', data_element_name: 'ZDEMO_DTEL' },
        when: 'a field or a data element',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB', part: 'fields' },
        when: 'a field or a data element',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          objects: [
            { object_name: 'ZDEMO_TAB', object_type: 'table' },
            { object_name: 'ZDEMO_DTEL', object_type: 'dataelement' },
          ],
        },
        when: 'a field or a data element',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'search_source', query: 'amount', packages: ['ZDEMO'] },
        when: 'a field or a data element',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'CLASS', class_name: 'ZCL_DEMO', part: 'draft' },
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
    task: 'Write the functional or technical specification of an existing development: its purpose, selection, data, rules, messages, outputs and the source code plug-ins inside it.',
    arguments: [
      {
        name: 'object',
        description:
          'One object to specify, by its type and name: a transaction, a report, a class, a function module or a CDS view.',
        required: false,
      },
      {
        name: 'package',
        description: 'The package whose development is specified.',
        required: false,
      },
      {
        name: 'transport',
        description: 'The transport request whose objects are specified.',
        required: false,
      },
      {
        name: 'kind',
        description: 'A functional or a technical specification.',
        required: false,
      },
    ],
    oneOf: ['object', 'package', 'transport'],
    core: [
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO' },
        when: 'a package',
      },
      {
        tool: 'ReadTransportObjects',
        args: { transport_number: 'DEVK900001' },
        when: 'a transport',
      },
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
        system: 'onprem',
      },
      {
        tool: 'GetTransaction',
        args: { transaction_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          row_number: 1,
        },
        when: 'a transaction',
        system: 'onprem',
      },
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO', object_type: 'program' },
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: { action: 'package_tree', package_name: 'ZDEMO' },
        when: 'a package',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TRANSPORT', transport_number: 'DEVK900001' },
        when: 'a transport',
      },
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
          include_nested: true,
        },
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          enhancement_name: 'ZDEMO_ENH',
        },
        when: 'a source code plug-in',
        system: 'onprem',
      },
      {
        tool: 'HandlerRepository',
        args: { action: 'transaction', transaction_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          max_rows: 1,
        },
        when: 'a transaction',
        system: 'onprem',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'package_tree', package_name: 'ZDEMO' },
        when: 'a transaction',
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
    task: 'Review a saved, not activated change of a class, an interface, a program, a function module, a CDS view, a behavior definition, a table or a structure (a program on premise only): what differs from the active version, whether it is free of syntax errors and whom it affects. Name the findings of a stored ATC result of the object too, with its date: it may be older than the change and not cover it.',
    arguments: [
      {
        name: 'object',
        description:
          'The object whose saved change is reviewed, by its type and name.',
        required: true,
      },
      {
        name: 'purpose',
        description: 'What the change is meant to do.',
        required: false,
      },
    ],
    core: [
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'GetClass',
        args: { class_name: 'ZCL_DEMO', version: 'active' },
        when: 'a class',
      },
      {
        tool: 'GetClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
        when: 'a class',
      },
      {
        tool: 'CheckClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
        when: 'a class',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
        when: 'a class',
      },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'INTERFACE', object_name: 'ZIF_DEMO' },
        when: 'an interface',
      },
      {
        tool: 'GetInterface',
        args: { interface_name: 'ZIF_DEMO', version: 'active' },
        when: 'an interface',
      },
      {
        tool: 'GetInterface',
        args: { interface_name: 'ZIF_DEMO', version: 'inactive' },
        when: 'an interface',
      },
      {
        tool: 'CheckInterface',
        args: { interface_name: 'ZIF_DEMO', version: 'inactive' },
        when: 'an interface',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZIF_DEMO', object_type: 'interface' },
        when: 'an interface',
      },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO' },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'GetProgram',
        args: { program_name: 'ZDEMO', version: 'active' },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'GetProgram',
        args: { program_name: 'ZDEMO', version: 'inactive' },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'CheckProgram',
        args: { program_name: 'ZDEMO', version: 'inactive' },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO', object_type: 'program' },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'GetObjectDraft',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
        },
        when: 'a function module',
      },
      {
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
          version: 'active',
        },
        when: 'a function module',
      },
      {
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
          version: 'inactive',
        },
        when: 'a function module',
      },
      {
        tool: 'CheckFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
          version: 'inactive',
        },
        when: 'a function module',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO|Z_DEMO', object_type: 'function' },
        when: 'a function module',
      },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'DDL', object_name: 'ZI_DEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'GetDdl',
        args: { ddl_name: 'ZI_DEMO', version: 'active' },
        when: 'a CDS view',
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
        tool: 'GetWhereUsed',
        args: { object_name: 'ZI_DEMO', object_type: 'view' },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'BEHAVIOR_DEFINITION', object_name: 'ZI_DEMO' },
        when: 'a behavior definition',
      },
      {
        tool: 'GetBehaviorDefinition',
        args: { behavior_definition_name: 'ZI_DEMO', version: 'active' },
        when: 'a behavior definition',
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
        args: { object_name: 'ZI_DEMO', object_type: BEHAVIOR_DEFINITION },
        when: 'a behavior definition',
      },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'TABLE', object_name: 'ZDEMO_TAB' },
        when: 'a table',
      },
      {
        tool: 'GetTable',
        args: { table_name: 'ZDEMO_TAB', version: 'active' },
        when: 'a table',
      },
      {
        tool: 'GetTable',
        args: { table_name: 'ZDEMO_TAB', version: 'inactive' },
        when: 'a table',
      },
      {
        tool: 'CheckTable',
        args: { table_name: 'ZDEMO_TAB', version: 'inactive' },
        when: 'a table',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO_TAB', object_type: 'table' },
        when: 'a table',
      },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'STRUCTURE', object_name: 'ZDEMO_S' },
        when: 'a structure',
      },
      {
        tool: 'GetStructure',
        args: { structure_name: 'ZDEMO_S', version: 'active' },
        when: 'a structure',
      },
      {
        tool: 'GetStructure',
        args: { structure_name: 'ZDEMO_S', version: 'inactive' },
        when: 'a structure',
      },
      {
        tool: 'CheckStructure',
        args: { structure_name: 'ZDEMO_S', version: 'inactive' },
        when: 'a structure',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO_S', object_type: 'structure' },
        when: 'a structure',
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
        tool: 'HandlerGet',
        args: {
          object_type: 'CLASS',
          class_name: 'ZCL_DEMO',
          version: 'inactive',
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
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
        when: 'a class',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'INTERFACE',
          interface_name: 'ZIF_DEMO',
          part: 'draft',
        },
        when: 'an interface',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'INTERFACE',
          interface_name: 'ZIF_DEMO',
          version: 'active',
        },
        when: 'an interface',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'INTERFACE',
          interface_name: 'ZIF_DEMO',
          version: 'inactive',
        },
        when: 'an interface',
      },
      {
        tool: 'HandlerCheckRun',
        args: {
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
          version: 'inactive',
        },
        when: 'an interface',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZIF_DEMO',
          object_type: 'interface',
        },
        when: 'an interface',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'PROGRAM', program_name: 'ZDEMO', part: 'draft' },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'PROGRAM',
          program_name: 'ZDEMO',
          version: 'active',
        },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'PROGRAM',
          program_name: 'ZDEMO',
          version: 'inactive',
        },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'HandlerCheckRun',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          version: 'inactive',
        },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO',
          object_type: 'program',
        },
        when: 'a program',
        system: 'onprem',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'FUNCTION_MODULE',
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
          part: 'draft',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'FUNCTION_MODULE',
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
          version: 'active',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'FUNCTION_MODULE',
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
          version: 'inactive',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerCheckRun',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'ZDEMO|Z_DEMO',
          version: 'inactive',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO|Z_DEMO',
          object_type: 'function',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DDL', ddl_name: 'ZI_DEMO', part: 'draft' },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DDL', ddl_name: 'ZI_DEMO', version: 'active' },
        when: 'a CDS view',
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
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZI_DEMO',
          object_type: 'view',
        },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          behavior_definition_name: 'ZI_DEMO',
          part: 'draft',
        },
        when: 'a behavior definition',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          behavior_definition_name: 'ZI_DEMO',
          version: 'active',
        },
        when: 'a behavior definition',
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
          object_name: 'ZI_DEMO',
          object_type: BEHAVIOR_DEFINITION,
        },
        when: 'a behavior definition',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'TABLE', table_name: 'ZDEMO_TAB', part: 'draft' },
        when: 'a table',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'TABLE',
          table_name: 'ZDEMO_TAB',
          version: 'active',
        },
        when: 'a table',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'TABLE',
          table_name: 'ZDEMO_TAB',
          version: 'inactive',
        },
        when: 'a table',
      },
      {
        tool: 'HandlerCheckRun',
        args: {
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          version: 'inactive',
        },
        when: 'a table',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO_TAB',
          object_type: 'table',
        },
        when: 'a table',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'STRUCTURE',
          structure_name: 'ZDEMO_S',
          part: 'draft',
        },
        when: 'a structure',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'STRUCTURE',
          structure_name: 'ZDEMO_S',
          version: 'active',
        },
        when: 'a structure',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'STRUCTURE',
          structure_name: 'ZDEMO_S',
          version: 'inactive',
        },
        when: 'a structure',
      },
      {
        tool: 'HandlerCheckRun',
        args: {
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
          version: 'inactive',
        },
        when: 'a structure',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO_S',
          object_type: 'structure',
        },
        when: 'a structure',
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
    task: 'Find where the code decides something known only by its effect: a message, a status, a customizing table or a term. Show the rule and the settings it reads. A message is found by its class and number; by its text alone only on premise, where table data may be read.',
    arguments: [
      {
        name: 'effect',
        description:
          'What you know of the rule: a message with its class and number, or its text; a status value; a customizing table; or a term the code uses.',
        required: true,
      },
      {
        name: 'package',
        description: 'The package whose source is searched.',
        required: false,
      },
      {
        name: 'object',
        description: 'An object you suspect, by its type and name.',
        required: false,
      },
    ],
    core: [
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            "SELECT arbgb, msgnr, text FROM t100 WHERE sprsl = 'E' AND text LIKE '%not allowed%'",
          row_number: 20,
        },
        when: 'known by the text of a message alone',
        system: 'onprem',
      },
      {
        tool: 'GetMessageClass',
        args: { message_class_name: 'ZDEMO' },
        when: 'known by a message',
      },
      {
        tool: 'SearchSource',
        args: { query: '001', query2: 'zdemo', packages: ['ZDEMO'] },
        when: 'known by a message',
      },
      {
        tool: 'GetDataElement',
        args: { data_element_name: 'ZDEMO_STATUS' },
        when: 'known by a status',
      },
      {
        tool: 'GetDomain',
        args: { domain_name: 'ZDEMO_STATUS' },
        when: 'known by a status',
      },
      {
        tool: 'SearchSource',
        args: { query: 'status', query2: "'A'", packages: ['ZDEMO'] },
        when: 'known by a status',
      },
      {
        tool: 'SearchObject',
        args: { object_name: 'ZDEMO*', object_type: 'table' },
        when: 'known by a customizing table',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO_TAB', object_type: 'table' },
        when: 'known by a customizing table',
      },
      {
        tool: 'GetSqlQuery',
        args: { sql_query: 'SELECT * FROM zdemo_tab', row_number: 20 },
        when: 'known by a customizing table',
      },
      {
        tool: 'SearchObject',
        args: { object_name: '*DISCOUNT*' },
        when: 'known by a term',
      },
      {
        tool: 'SearchSource',
        args: { query: 'discount', packages: ['ZDEMO'] },
        when: 'known by a term',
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
    ],
    compact: [
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            "SELECT arbgb, msgnr, text FROM t100 WHERE sprsl = 'E' AND text LIKE '%not allowed%'",
          max_rows: 20,
        },
        when: 'known by the text of a message alone',
        system: 'onprem',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'MESSAGE_CLASS', message_class_name: 'ZDEMO' },
        when: 'known by a message',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: '001',
          query2: 'zdemo',
          packages: ['ZDEMO'],
        },
        when: 'known by a message',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'DATA_ELEMENT',
          data_element_name: 'ZDEMO_STATUS',
        },
        when: 'known by a status',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DOMAIN', domain_name: 'ZDEMO_STATUS' },
        when: 'known by a status',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: 'status',
          query2: "'A'",
          packages: ['ZDEMO'],
        },
        when: 'known by a status',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: 'ZDEMO*',
          object_type: 'table',
        },
        when: 'known by a customizing table',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO_TAB',
          object_type: 'table',
        },
        when: 'known by a customizing table',
      },
      {
        tool: 'HandlerGetData',
        args: { sql_query: 'SELECT * FROM zdemo_tab', max_rows: 20 },
        when: 'known by a customizing table',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'search_object', object_name: '*DISCOUNT*' },
        when: 'known by a term',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: 'discount',
          packages: ['ZDEMO'],
        },
        when: 'known by a term',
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
    ],
  },
  {
    name: 'find-enhancements',
    title: 'Find the enhancements and BAdIs of a process',
    group: 'analysis',
    task: 'List the customer code inside a standard process, starting at its transaction or program: the source code plug-ins, the enhancements of the classes it uses, the BAdIs it calls and the classes that implement their interfaces. Whether a BAdI implementation is active is not read. The code of plug-ins and of class enhancements is read on premise only.',
    arguments: [
      {
        name: 'process',
        description: 'The transaction or the program the process starts with.',
        required: true,
      },
      {
        name: 'package',
        description:
          'The package of the process whose source is searched for BAdI calls.',
        required: false,
      },
      {
        name: 'class',
        description: 'A class of the process whose enhancements you want.',
        required: false,
      },
    ],
    core: [
      {
        tool: 'GetTransaction',
        args: { transaction_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          row_number: 1,
        },
        when: 'a transaction',
        system: 'onprem',
      },
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO' },
        when: 'a transaction',
      },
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
        system: 'onprem',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
        when: 'an enhanced class',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'enhancement', object_name: 'ZDEMO_CLASS_ENH' },
        when: 'an enhanced class',
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'include',
          content_uri: '<content_uri from the list>',
        },
        when: 'an enhanced class',
        system: 'onprem',
      },
      {
        tool: 'SearchSource',
        args: { query: 'GET BADI', packages: ['ZDEMO'] },
        when: 'a BAdI',
      },
      {
        tool: 'SearchObject',
        args: { object_name: 'ZDEMO_SPOT*', object_type: SPOTS },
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
        when: 'a transaction',
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          max_rows: 1,
        },
        when: 'a transaction',
        system: 'onprem',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'package_tree', package_name: 'ZDEMO' },
        when: 'a transaction',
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
        system: 'onprem',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
        when: 'an enhanced class',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'enhancement',
          object_name: 'ZDEMO_CLASS_ENH',
        },
        when: 'an enhanced class',
        system: 'onprem',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'include',
          content_uri: '<content_uri from the list>',
        },
        when: 'an enhanced class',
        system: 'onprem',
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
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: 'ZDEMO_SPOT*',
          object_type: SPOTS,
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
    task: 'Follow a field of a table, a structure or a CDS view to its origin: its type and values, the views and structures that carry it, under the names they give it, and the code that fills it.',
    arguments: [
      {
        name: 'field',
        description:
          'The field, with the table, structure or CDS view it belongs to.',
        required: true,
      },
      {
        name: 'package',
        description:
          'The package whose source is searched for the code that fills it.',
        required: false,
      },
    ],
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
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZI_DEMO', object_type: 'view' },
      },
      { tool: 'SearchSource', args: { query: 'amount', packages: ['ZDEMO'] } },
      {
        tool: 'SearchSource',
        args: { query: 'TotalAmount', packages: ['ZDEMO'] },
        when: 'another name in a view',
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
        args: {
          action: 'where_used',
          object_name: 'ZI_DEMO',
          object_type: 'view',
        },
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'search_source', query: 'amount', packages: ['ZDEMO'] },
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: 'TotalAmount',
          packages: ['ZDEMO'],
        },
        when: 'another name in a view',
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
    ],
  },
  {
    name: 'find-reusable-api',
    title: 'Find a reusable API',
    group: 'analysis',
    task: 'Find an existing class, interface, function module or CDS view that does what is needed: its signature, the types it takes, an example of its use and who uses it.',
    arguments: [
      {
        name: 'need',
        description:
          'What the API is to do, in your own words, with the names or terms it may carry.',
        required: true,
      },
      {
        name: 'package',
        description: 'A package to look in.',
        required: false,
      },
      {
        name: 'kind',
        description:
          'The kind you want: a class, an interface, a function module or a CDS view.',
        required: false,
      },
    ],
    core: [
      {
        tool: 'SearchObject',
        args: { object_name: '*DEMO*', object_type: 'class' },
        when: 'a class',
      },
      {
        tool: 'SearchObject',
        args: { object_name: '*DEMO*', object_type: 'interface' },
        when: 'an interface',
      },
      {
        tool: 'SearchObject',
        args: { object_name: '*DEMO*', object_type: 'function' },
        when: 'a function module',
      },
      {
        tool: 'SearchObject',
        args: { object_name: '*DEMO*', object_type: 'view' },
        when: 'a CDS view',
      },
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO', include_descriptions: true },
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: CLASS, object_name: 'ZCL_DEMO', view: 'parts' },
        when: 'a class',
      },
      { tool: 'GetClass', args: { class_name: 'ZCL_DEMO' }, when: 'a class' },
      {
        tool: 'GetInterface',
        args: { interface_name: 'ZIF_DEMO' },
        when: 'an interface',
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
        when: 'a class',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZIF_DEMO', object_type: 'interface' },
        when: 'an interface',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO|Z_DEMO', object_type: 'function' },
        when: 'a function module',
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZI_DEMO', object_type: 'view' },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO_USER',
          view: 'parts',
        },
        when: 'an example of its use',
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO_USER',
          targets: [{ ref: '<ref from the outline>' }],
        },
        when: 'an example of its use',
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: '*DEMO*',
          object_type: 'class',
        },
        when: 'a class',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: '*DEMO*',
          object_type: 'interface',
        },
        when: 'an interface',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: '*DEMO*',
          object_type: 'function',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: '*DEMO*',
          object_type: 'view',
        },
        when: 'a CDS view',
      },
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
        when: 'an interface',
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
        when: 'a class',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZIF_DEMO',
          object_type: 'interface',
        },
        when: 'an interface',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO|Z_DEMO',
          object_type: 'function',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'where_used',
          object_name: 'ZI_DEMO',
          object_type: 'view',
        },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO_USER',
          list: 'METHODS',
        },
        when: 'an example of its use',
      },
      {
        tool: 'HandlerGetPartial',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO_USER',
          read: 'METHOD_BODY',
          name: 'RUN',
        },
        when: 'an example of its use',
      },
    ],
  },
  {
    name: 'check-transport',
    title: "Check a transport's contents",
    group: 'analysis',
    task: 'Say what a transport carries, whether it is released, what its log says, whether an object in it still has an unactivated change, and what its version changed in each class, interface, program, include, function module, CDS view, behavior definition, table or structure it holds. The history of an include is read on premise only.',
    arguments: [
      {
        name: 'transport',
        description: 'The number of the request or task.',
        required: false,
      },
      {
        name: 'developer',
        description:
          'The developer whose requests are listed, when you do not know the number. Of the released ones the last 14 days are found.',
        required: false,
      },
    ],
    oneOf: ['transport', 'developer'],
    core: [
      {
        tool: 'ListTransports',
        args: { user: 'DEVELOPER', modifiable_only: false },
      },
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
        when: 'a class',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'class',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a class',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'interface', object_name: 'ZIF_DEMO' },
        when: 'an interface',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'interface',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'an interface',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'program', object_name: 'ZDEMO' },
        when: 'a report',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'program',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a report',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'include', object_name: 'ZDEMO_F01' },
        when: 'an include',
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'include',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'an include',
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersions',
        args: {
          object_type: 'function_module',
          object_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
        },
        when: 'a function module',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'function_module',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a function module',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'ddl', object_name: 'ZI_DEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'ddl',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'behavior_definition', object_name: 'ZI_DEMO' },
        when: 'a behavior definition',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'behavior_definition',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a behavior definition',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'table', object_name: 'ZDEMO_TAB' },
        when: 'a table',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'table',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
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
          object_type: 'structure',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a structure',
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: {
          action: 'transports',
          user: 'DEVELOPER',
          modifiable_only: false,
        },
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
        when: 'a class',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'diff',
          object_type: 'class',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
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
        args: {
          action: 'diff',
          object_type: 'interface',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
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
          action: 'diff',
          object_type: 'program',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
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
        system: 'onprem',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'diff',
          object_type: 'include',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'an include',
        system: 'onprem',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'function_module',
          object_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'diff',
          object_type: 'function_module',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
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
          action: 'diff',
          object_type: 'ddl',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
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
          action: 'diff',
          object_type: 'behavior_definition',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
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
          action: 'diff',
          object_type: 'table',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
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
          object_type: 'structure',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a structure',
      },
    ],
  },
  {
    name: 'compare-versions',
    title: 'What changed between versions',
    group: 'analysis',
    task: 'Say what changed in a class, an interface, a program, an include, a function module, a CDS view, a behavior definition, a table or a structure between two versions, or since a date, when, and with which transport. The history of an include is read on premise only.',
    arguments: [
      {
        name: 'object',
        description: 'The object, by its type and name.',
        required: true,
      },
      {
        name: 'from',
        description:
          'The older version or the date to start from; without it, the version before the last.',
        required: false,
      },
      {
        name: 'to',
        description:
          'The newer version or date; without it, the active version.',
        required: false,
      },
    ],
    core: [
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'class', object_name: 'ZCL_DEMO' },
        when: 'a class',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'class',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a class',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'interface', object_name: 'ZIF_DEMO' },
        when: 'an interface',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'interface',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'an interface',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'program', object_name: 'ZDEMO' },
        when: 'a report',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'program',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a report',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'include', object_name: 'ZDEMO_F01' },
        when: 'an include',
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'include',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'an include',
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersions',
        args: {
          object_type: 'function_module',
          object_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
        },
        when: 'a function module',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'function_module',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a function module',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'ddl', object_name: 'ZI_DEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'ddl',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'behavior_definition', object_name: 'ZI_DEMO' },
        when: 'a behavior definition',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'behavior_definition',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a behavior definition',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'table', object_name: 'ZDEMO_TAB' },
        when: 'a table',
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'table',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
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
          object_type: 'structure',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a structure',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'class',
          content_uri: '<content_uri from the list>',
        },
        when: 'a class',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'interface',
          content_uri: '<content_uri from the list>',
        },
        when: 'an interface',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'program',
          content_uri: '<content_uri from the list>',
        },
        when: 'a report',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'include',
          content_uri: '<content_uri from the list>',
        },
        when: 'an include',
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'function_module',
          content_uri: '<content_uri from the list>',
        },
        when: 'a function module',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'ddl',
          content_uri: '<content_uri from the list>',
        },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'behavior_definition',
          content_uri: '<content_uri from the list>',
        },
        when: 'a behavior definition',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'table',
          content_uri: '<content_uri from the list>',
        },
        when: 'a table',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'structure',
          content_uri: '<content_uri from the list>',
        },
        when: 'a structure',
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
          action: 'diff',
          object_type: 'class',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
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
        args: {
          action: 'diff',
          object_type: 'interface',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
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
          action: 'diff',
          object_type: 'program',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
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
        system: 'onprem',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'diff',
          object_type: 'include',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'an include',
        system: 'onprem',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'function_module',
          object_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'diff',
          object_type: 'function_module',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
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
          action: 'diff',
          object_type: 'ddl',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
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
          action: 'diff',
          object_type: 'behavior_definition',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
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
          action: 'diff',
          object_type: 'table',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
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
          object_type: 'structure',
          content_uri_from: '<older content_uri from the list>',
          content_uri_to: '<newer content_uri from the list>',
        },
        when: 'a structure',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'class',
          content_uri: '<content_uri from the list>',
        },
        when: 'a class',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'interface',
          content_uri: '<content_uri from the list>',
        },
        when: 'an interface',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'program',
          content_uri: '<content_uri from the list>',
        },
        when: 'a report',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'include',
          content_uri: '<content_uri from the list>',
        },
        when: 'an include',
        system: 'onprem',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'function_module',
          content_uri: '<content_uri from the list>',
        },
        when: 'a function module',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'ddl',
          content_uri: '<content_uri from the list>',
        },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'behavior_definition',
          content_uri: '<content_uri from the list>',
        },
        when: 'a behavior definition',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'table',
          content_uri: '<content_uri from the list>',
        },
        when: 'a table',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'source',
          object_type: 'structure',
          content_uri: '<content_uri from the list>',
        },
        when: 'a structure',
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
    ],
  },
  {
    name: 'explain-service',
    title: 'Explain a RAP application or OData service',
    group: 'analysis',
    task: 'Explain a RAP application or an OData service from its binding down: the exposed entities, the projections and the views behind them, the behavior, the code that implements it, and its URL.',
    arguments: [
      {
        name: 'service',
        description:
          'The service binding, or the name of the application or business object.',
        required: true,
      },
      {
        name: 'question',
        description: 'What you want to know about it in particular.',
        required: false,
      },
    ],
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
      { tool: 'GetDdl', args: { ddl_name: 'ZC_DEMO' }, when: 'the projection' },
      {
        tool: 'GetDdl',
        args: { ddl_name: 'ZI_DEMO' },
        when: 'the view behind it',
      },
      {
        tool: 'GetMetadataExtension',
        args: { metadata_extension_name: 'ZC_DEMO' },
      },
      {
        tool: 'GetBehaviorDefinition',
        args: { behavior_definition_name: 'ZC_DEMO' },
        when: 'the projection',
      },
      {
        tool: 'GetBehaviorDefinition',
        args: { behavior_definition_name: 'ZI_DEMO' },
        when: 'the view behind it',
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
      {
        tool: 'HandlerGet',
        args: { object_type: 'DDL', ddl_name: 'ZC_DEMO' },
        when: 'the projection',
      },
      {
        tool: 'HandlerGet',
        args: { object_type: 'DDL', ddl_name: 'ZI_DEMO' },
        when: 'the view behind it',
      },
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
          behavior_definition_name: 'ZC_DEMO',
        },
        when: 'the projection',
      },
      {
        tool: 'HandlerGet',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          behavior_definition_name: 'ZI_DEMO',
        },
        when: 'the view behind it',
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
    task: 'Describe a package: its subpackages and objects, its transactions, reports and services, the main tables and classes, who uses them, and which function modules, classes and tables of other packages its source names.',
    arguments: [
      {
        name: 'package',
        description: 'The package, by its name.',
        required: true,
      },
      {
        name: 'question',
        description: 'What you want to know about it in particular.',
        required: false,
      },
    ],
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
        tool: 'GetServiceBinding',
        args: { service_binding_name: 'ZUI_DEMO_O4' },
      },
      {
        tool: 'GetWhereUsed',
        args: {
          objects: [
            { object_name: 'ZCL_DEMO', object_type: 'class' },
            { object_name: 'ZDEMO_TAB', object_type: 'table' },
          ],
        },
      },
      {
        tool: 'SearchSource',
        args: { query: 'CALL FUNCTION', packages: ['ZDEMO'] },
        when: 'what it uses',
      },
      {
        tool: 'SearchSource',
        args: { query: '=>', packages: ['ZDEMO'] },
        when: 'what it uses',
      },
      {
        tool: 'SearchSource',
        args: { query: 'TYPE REF TO', packages: ['ZDEMO'] },
        when: 'what it uses',
      },
      {
        tool: 'SearchSource',
        args: { query: ' FROM ', packages: ['ZDEMO'] },
        when: 'what it uses',
      },
      {
        tool: 'SearchObject',
        args: { object_name: 'CL_OTHER' },
        when: 'the package of a name it uses',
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
        tool: 'HandlerGet',
        args: {
          object_type: 'SERVICE_BINDING',
          service_binding_name: 'ZUI_DEMO_O4',
        },
      },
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
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: 'CALL FUNCTION',
          packages: ['ZDEMO'],
        },
        when: 'what it uses',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'search_source', query: '=>', packages: ['ZDEMO'] },
        when: 'what it uses',
      },
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_source',
          query: 'TYPE REF TO',
          packages: ['ZDEMO'],
        },
        when: 'what it uses',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'search_source', query: ' FROM ', packages: ['ZDEMO'] },
        when: 'what it uses',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'search_object', object_name: 'CL_OTHER' },
        when: 'the package of a name it uses',
      },
    ],
  },
  {
    name: 'find-authorization-checks',
    title: 'Which authorizations the code checks',
    group: 'analysis',
    task: 'List the authorization objects and values a transaction, a report, a class, a function module or a CDS view checks, with the line of each check and what happens when it fails. For a CDS view the access control is read that names it, whatever its own name.',
    arguments: [
      {
        name: 'scope',
        description:
          'The transaction, report, class, function module, CDS view or package to look at.',
        required: true,
      },
      {
        name: 'authorization_object',
        description: 'The one authorization object you are interested in.',
        required: false,
      },
    ],
    core: [
      {
        tool: 'GetTransaction',
        args: { transaction_name: 'ZDEMO' },
        when: 'a transaction',
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          row_number: 1,
        },
        when: 'a transaction',
        system: 'onprem',
      },
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO' },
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
        tool: 'GetWhereUsed',
        args: { object_name: 'ZI_DEMO', object_type: 'view' },
        when: 'a CDS view',
      },
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'access_control', object_name: 'ZDEMO_ACCESS' },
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
        tool: 'HandlerGetData',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          max_rows: 1,
        },
        when: 'a transaction',
        system: 'onprem',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'package_tree', package_name: 'ZDEMO' },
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
          action: 'where_used',
          object_name: 'ZI_DEMO',
          object_type: 'view',
        },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerSystem',
        args: { action: 'package_tree', package_name: 'ZDEMO' },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerVersionHistory',
        args: {
          action: 'list',
          object_type: 'access_control',
          object_name: 'ZDEMO_ACCESS',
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
    task: 'Check whether the stored data is as the code or a person assumes: count, sample or compare rows of tables and CDS views, knowing the keys, the types and the allowed values. The server reads table data only where it was started with its data tools.',
    arguments: [
      {
        name: 'object',
        description: 'The table or CDS view, with the field in question.',
        required: true,
      },
      {
        name: 'assumption',
        description: 'What the data is assumed to be.',
        required: true,
      },
      {
        name: 'selection',
        description: 'The client, keys or values that narrow the rows.',
        required: false,
      },
    ],
    core: [
      {
        tool: 'SearchObject',
        args: { object_name: 'ZDEMO*', object_type: 'table' },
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
        when: 'a count',
      },
      {
        tool: 'GetSqlQuery',
        args: { sql_query: 'SELECT * FROM zdemo_tab', row_number: 10 },
        when: 'a sample',
      },
      {
        tool: 'GetSqlQuery',
        args: { sql_query: 'SELECT * FROM zi_demo', row_number: 10 },
        when: 'a CDS view',
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            'SELECT a~id FROM zdemo_tab AS a LEFT OUTER JOIN zdemo_ref AS b ON b~id = a~ref_id WHERE b~id IS NULL',
          row_number: 100,
        },
        when: 'rows compared',
      },
    ],
    compact: [
      {
        tool: 'HandlerSystem',
        args: {
          action: 'search_object',
          object_name: 'ZDEMO*',
          object_type: 'table',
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
        when: 'a count',
      },
      {
        tool: 'HandlerGetData',
        args: { sql_query: 'SELECT * FROM zdemo_tab', max_rows: 10 },
        when: 'a sample',
      },
      {
        tool: 'HandlerGetData',
        args: { sql_query: 'SELECT * FROM zi_demo', max_rows: 10 },
        when: 'a CDS view',
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            'SELECT a~id FROM zdemo_tab AS a LEFT OUTER JOIN zdemo_ref AS b ON b~id = a~ref_id WHERE b~id IS NULL',
          max_rows: 100,
        },
        when: 'rows compared',
      },
    ],
  },
];
