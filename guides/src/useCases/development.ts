/**
 * The use cases of `development`: classes of tasks of somebody who writes and
 * changes development objects. The calls say which tools a task needs, each
 * with one example its handler takes; what a call needs beside it (its lock,
 * check and activation) comes with its cluster (`clusters/`). Creating and
 * changing, and the kinds of object, stand in `task`, and the model decides
 * how to go. A name in an argument is an example; a value in angle brackets
 * comes from an earlier answer or is what the model writes.
 */
import { COMPACT_ACTIVATE_ROUTES as ADT_CODES } from '@mcp-abap-adt/lib/compact-shared';
import { READING_MUCH } from '../readingPages.js';
import {
  CLASS_MAIN,
  COMPACT_BATCH_READ,
  COMPACT_DEBUG,
  COMPACT_DESCRIBE,
  COMPACT_DUMPS,
  COMPACT_KEYWORD,
  CORE_BATCH_READ,
  CORE_DEBUG,
  CORE_DESCRIBE,
  CORE_DUMPS,
  CORE_KEYWORD,
  compactVersions,
  VIEW_MAIN,
} from './calls.js';
import type { DescribedArgument, UseCase, UseCaseCall } from './types.js';

/** An open transport of the developer, or a new one. */
const CORE_TRANSPORT: readonly UseCaseCall[] = [
  { tool: 'ListTransports', args: { user: 'DEVELOPER' } },
  { tool: 'CreateTransport', args: { description: 'Demo change' } },
];
const COMPACT_TRANSPORT: readonly UseCaseCall[] = [
  {
    tool: 'HandlerSearch',
    args: { action: 'transports', user: 'DEVELOPER' },
  },
  {
    tool: 'HandlerTransport',
    args: { action: 'create_request', description: 'Demo change' },
  },
];

/** What an activation of several objects answered, by its run. */
const ACTIVATION_RESULT: UseCaseCall = {
  tool: 'HandlerWrite',
  args: {
    action: 'activation_results',
    run_id: '<run_id of the activation>',
  },
};

/** What is written, and where: the arguments of the use cases that build or change. */
const wanted = (
  request: string,
  object: string,
  into = 'The existing package new objects go into.',
): readonly DescribedArgument[] => [
  { name: 'request', description: request, required: true },
  { name: 'object', description: object, required: false },
  {
    name: 'package',
    description: into,
    required: false,
  },
];

export const DEVELOPMENT_USE_CASES: readonly UseCase[] = [
  {
    name: 'write-code',
    title: 'Write or change code',
    group: 'development',
    task: 'Write new ABAP code or change existing code, until it is active and does what is asked: a report with its includes, texts and messages; a class or an interface, with the local classes, types and macros of the class; a function module with its group and the includes of the group; and, where new development begins, the package it goes into, or a change of that package. Objects that belong together are activated together. Where the code misbehaves, the short dump and the debugger show why. A class that implements if_oo_adt_classrun runs, and on premise a report, without selection values; other code runs when such a class calls it. Programs and includes are created and changed on premise only. An include is checked with the program or function group it belongs to. No tool creates a screen or a GUI status.',
    also: {
      core: 'Of an existing package only the description is changed.',
      compact:
        'An existing include of a function group is changed, and none is created.',
    },
    guides: [READING_MUCH],
    arguments: wanted(
      'What the code has to do, or what has to change in it, in your own words.',
      'The report, class, interface or function module to change, or the name of the new one, by its type and name.',
      'The package new objects go into: an existing one, or the name of a new one to create.',
    ),
    onlyWith: {
      core: [
        'UpdateClass',
        'UpdateInterface',
        'UpdateProgram',
        'UpdateInclude',
        'UpdateFunctionModule',
        'UpdateFunctionInclude',
        'UpdateSourcePart',
        'CreatePackage',
        'UpdatePackage',
      ],
      compact: ['HandlerWrite.update', 'HandlerWrite.create.PACKAGE'],
    },
    core: [
      { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
      { tool: 'GetPackage', args: { package_name: 'ZDEMO' } },
      {
        tool: 'CreatePackage',
        args: {
          package_name: 'ZDEMO_NEW',
          description: 'Demo package',
          super_package: 'ZDEMO',
        },
        when: 'the new development gets a package of its own',
      },
      {
        tool: 'UpdatePackage',
        args: { package_name: 'ZDEMO_NEW', description: 'Demo application' },
        when: 'the description of a package changes',
      },
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO' },
      },
      {
        tool: 'SearchSource',
        args: { query: 'zcl_demo=>', packages: ['ZDEMO'] },
      },
      CORE_KEYWORD,
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: ADT_CODES.CLASS, object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: ADT_CODES.CLASS,
          object_name: 'ZCL_DEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
      },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            'SELECT status, COUNT( * ) AS cnt FROM zdemo_tab GROUP BY status',
          row_number: 100,
        },
        when: 'the result is compared with the stored data, where table data may be read',
      },
      { tool: 'GetProgram', args: { program_name: 'ZDEMO' } },
      {
        tool: 'CreateProgram',
        args: {
          program_name: 'ZDEMO',
          description: 'Demo report',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'UpdateProgram',
        args: {
          program_name: 'ZDEMO',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      { tool: 'GetInclude', args: { include_name: 'ZDEMO_F01' } },
      { tool: 'GetMainPrograms', args: { include_name: 'ZDEMO_F01' } },
      {
        tool: 'CreateInclude',
        args: {
          include_name: 'ZDEMO_F01',
          description: 'Demo routines',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'UpdateInclude',
        args: {
          include_name: 'ZDEMO_F01',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'UpdateIncludeMetadata',
        args: {
          include_name: 'ZDEMO_F01',
          metadata: '<the whole metadata document>',
        },
        when: 'the description of an include changes',
        system: 'onprem',
      },
      {
        tool: 'GetTextElements',
        args: { object_kind: 'class', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'UpdateTextElements',
        args: {
          object_kind: 'class',
          object_name: 'ZCL_DEMO',
          symbols: [{ key: '001', text: 'Total', max_length: 20 }],
          activate: true,
        },
      },
      { tool: 'GetMessageClass', args: { message_class_name: 'ZDEMO' } },
      {
        tool: 'GetMessageClassMessage',
        args: { message_class_name: 'ZDEMO', msgno: '001' },
      },
      {
        tool: 'CreateMessageClass',
        args: {
          message_class_name: 'ZDEMO',
          description: 'Demo messages',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateMessageClass',
        args: { message_class_name: 'ZDEMO', description: 'Demo texts' },
        when: 'the description of a message class changes',
      },
      {
        tool: 'UpdateMessageClassMessage',
        args: {
          message_class_name: 'ZDEMO',
          msgno: '001',
          msgtext: 'Order &1 was not found',
        },
      },
      { tool: 'GetClass', args: { class_name: 'ZCL_DEMO' } },
      {
        tool: 'CreateClass',
        args: {
          class_name: 'ZCL_DEMO',
          description: 'Demo class',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateClass',
        args: {
          class_name: 'ZCL_DEMO',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'UpdateSourcePart',
        args: {
          object_type: ADT_CODES.CLASS,
          object_name: 'ZCL_DEMO',
          include: '<include of the part read>',
          source_hash: '<source_hash of the part read>',
          edits: [
            {
              relative_to: 'part',
              first_line: 10,
              last_line: 20,
              diff: '<unified diff of the part>',
            },
          ],
          activate: false,
        },
      },
      { tool: 'GetLocalDefinitions', args: { class_name: 'ZCL_DEMO' } },
      {
        tool: 'UpdateLocalDefinitions',
        args: {
          class_name: 'ZCL_DEMO',
          definitions_code: '<the whole include>',
        },
      },
      { tool: 'GetLocalTypes', args: { class_name: 'ZCL_DEMO' } },
      {
        tool: 'UpdateLocalTypes',
        args: {
          class_name: 'ZCL_DEMO',
          local_types_code: '<the whole include>',
        },
      },
      { tool: 'GetLocalMacros', args: { class_name: 'ZCL_DEMO' } },
      {
        tool: 'UpdateLocalMacros',
        args: { class_name: 'ZCL_DEMO', macros_code: '<the whole include>' },
      },
      { tool: 'GetTypeGroup', args: { type_group_name: 'ZDEMO' } },
      { tool: 'GetInterface', args: { interface_name: 'ZIF_DEMO' } },
      {
        tool: 'CreateInterface',
        args: {
          interface_name: 'ZIF_DEMO',
          description: 'Demo interface',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateInterface',
        args: {
          interface_name: 'ZIF_DEMO',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      { tool: 'GetFunctionGroup', args: { function_group_name: 'ZDEMO' } },
      {
        tool: 'CreateFunctionGroup',
        args: {
          function_group_name: 'ZDEMO',
          description: 'Demo functions',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateFunctionGroup',
        args: { function_group_name: 'ZDEMO', description: 'Demo interface' },
        when: 'the description of a function group changes',
      },
      {
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
        },
      },
      {
        tool: 'CreateFunctionModule',
        args: {
          function_group_name: 'ZDEMO',
          function_module_name: 'Z_DEMO',
          description: 'Demo function',
        },
      },
      {
        tool: 'UpdateFunctionModule',
        args: {
          function_group_name: 'ZDEMO',
          function_module_name: 'Z_DEMO',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'GetFunctionInclude',
        args: { function_group_name: 'ZDEMO', include_name: 'LZDEMOTOP' },
      },
      {
        tool: 'CreateFunctionInclude',
        args: {
          function_group_name: 'ZDEMO',
          include_name: 'LZDEMOF01',
          description: 'Demo routines',
        },
      },
      {
        tool: 'UpdateFunctionInclude',
        args: {
          function_group_name: 'ZDEMO',
          include_name: 'LZDEMOF01',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'CheckClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
      },
      {
        tool: 'ActivateObjects',
        args: {
          objects: [
            { name: 'ZIF_DEMO', type: ADT_CODES.INTERFACE },
            { name: 'ZCL_DEMO', type: ADT_CODES.CLASS },
          ],
        },
      },
      { tool: 'RuntimeRunClass', args: { class_name: 'ZCL_DEMO' } },
      {
        tool: 'RuntimeRunProgram',
        args: { program_name: 'ZDEMO' },
        system: 'onprem',
      },
      ...CORE_DUMPS,
      ...CORE_DEBUG,
      ...CORE_TRANSPORT,
      CORE_DESCRIBE,
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: { action: 'search_object', query: 'ZDEMO*' },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'PACKAGE', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerSearch',
        args: { action: 'package_tree', package_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'PACKAGE',
          object_name: 'ZDEMO_NEW',
          description: 'Demo package',
          super_package: 'ZDEMO',
        },
        when: 'the new development gets a package of its own',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'PACKAGE',
          object_name: 'ZDEMO_NEW',
          source_code: '<the whole metadata document>',
          lock_handle: '<lock_handle>',
        },
        when: 'a package changes',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'zcl_demo=>',
          packages: ['ZDEMO'],
        },
      },
      COMPACT_KEYWORD,
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          part: 'fields',
        },
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            'SELECT status, COUNT( * ) AS cnt FROM zdemo_tab GROUP BY status',
          max_rows: 100,
        },
        when: 'the result is compared with the stored data, where table data may be read',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          part: 'elements',
          list: 'FORMS',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          description: 'Demo report',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INCLUDE', object_name: 'ZDEMO_F01' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
          part: 'outline',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
          description: 'Demo routines',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'PROGRAM_TEXT_ELEMENTS', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'PROGRAM_TEXT_ELEMENTS',
          object_name: 'ZDEMO',
          selections: [{ name: 'P_DATE', text: 'Date' }],
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'CLASS_TEXT_ELEMENTS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CLASS_TEXT_ELEMENTS',
          object_name: 'ZCL_DEMO',
          symbols: [{ key: '001', text: 'Total', max_length: 20 }],
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_GROUP_TEXT_ELEMENTS',
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'FUNCTION_GROUP_TEXT_ELEMENTS',
          object_name: 'ZDEMO',
          symbols: [{ key: '001', text: 'Total', max_length: 20 }],
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'MESSAGE_CLASS', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          object_name: '001',
          parent_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'MESSAGE_CLASS',
          object_name: 'ZDEMO',
          description: 'Demo texts',
        },
        when: 'the description of a message class changes',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          source_code: '<the whole metadata document>',
          lock_handle: '<lock_handle>',
        },
        when: 'the description of a function group changes',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'MESSAGE_CLASS',
          object_name: 'ZDEMO',
          description: 'Demo messages',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'MESSAGE_CLASS_MESSAGE',
          parent_name: 'ZDEMO',
          object_name: '001',
          msgtext: 'Order &1 was not found',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          part: 'elements',
          read: 'METHOD_BODY',
          unit_name: 'RUN',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          description: 'Demo class',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          part: 'edits',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          source_hash: '<source_hash of the part read>',
          edits: [
            {
              relative_to: 'part',
              first_line: 10,
              last_line: 20,
              diff: '<unified diff of the part>',
            },
          ],
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          include: 'definitions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CLASS',
          include: 'definitions',
          object_name: 'ZCL_DEMO',
          source_code: '<the whole include>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          include: 'implementations',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CLASS',
          include: 'implementations',
          object_name: 'ZCL_DEMO',
          source_code: '<the whole include>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          include: 'macros',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CLASS',
          include: 'macros',
          object_name: 'ZCL_DEMO',
          source_code: '<the whole include>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'TYPE_GROUP', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INTERFACE', object_name: 'ZIF_DEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
          part: 'outline',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
          description: 'Demo interface',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'FUNCTION_GROUP', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          part: 'outline',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          description: 'Demo functions',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          part: 'edits',
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          source_hash: '<source_hash of the part read>',
          edits: [
            {
              relative_to: 'include',
              diff: '<unified diff of the include>',
            },
          ],
          lock_handle: '<lock_handle of the include>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          parent_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          parent_name: 'ZDEMO',
          part: 'elements',
          read: 'FUNCTION_MODULE_SIGNATURE',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          parent_name: 'ZDEMO',
          description: 'Demo function',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          parent_name: 'ZDEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZIF_DEMO', object_adt_type: ADT_CODES.INTERFACE },
            { object_name: 'ZCL_DEMO', object_adt_type: ADT_CODES.CLASS },
          ],
        },
      },
      ACTIVATION_RESULT,
      {
        tool: 'HandlerRun',
        args: { action: 'run', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      ...COMPACT_DUMPS,
      ...COMPACT_DEBUG,
      ...COMPACT_TRANSPORT,
      COMPACT_DESCRIBE,
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'build-alv-report',
    title: 'Build or change an ALV report',
    group: 'development',
    task: 'Build a report that shows a list in the ALV grid, or change one, until it is active and shows what is asked: its selection screen and texts, the data it selects, the list (CL_SALV_TABLE, or the older CL_GUI_ALV_GRID and REUSE_ALV function modules where the report uses them) with its columns as the dictionary describes the fields, its includes and its messages. Programs and includes are created and changed on premise only. No tool creates a screen or a GUI status; a grid in a container of its own needs one, a full-screen CL_SALV_TABLE list none. A report runs without selection values; where it misbehaves, the short dump and the debugger show why.',
    guides: [READING_MUCH],
    arguments: wanted(
      'What the report has to show, or what has to change in it, in your own words.',
      'The report to change, or the name of the new one.',
    ),
    onlyWith: {
      core: ['UpdateProgram', 'UpdateInclude'],
      compact: ['HandlerWrite.update.PROGRAM', 'HandlerWrite.update.INCLUDE'],
    },
    core: [
      { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
      {
        tool: 'SearchSource',
        args: { query: 'cl_salv_table', packages: ['ZDEMO'] },
      },
      { tool: 'GetClass', args: { class_name: 'CL_SALV_TABLE' } },
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            'SELECT status, COUNT( * ) AS cnt FROM zdemo_tab GROUP BY status',
          row_number: 100,
        },
        when: 'the list is compared with the stored data, where table data may be read',
      },
      { tool: 'GetProgram', args: { program_name: 'ZDEMO' } },
      {
        tool: 'CreateProgram',
        args: {
          program_name: 'ZDEMO',
          description: 'Demo report',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'UpdateProgram',
        args: {
          program_name: 'ZDEMO',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: ADT_CODES.PROGRAM,
          object_name: 'ZDEMO',
          view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      { tool: 'GetInclude', args: { include_name: 'ZDEMO_F01' } },
      {
        tool: 'CreateInclude',
        args: {
          include_name: 'ZDEMO_F01',
          description: 'Demo routines',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'UpdateInclude',
        args: {
          include_name: 'ZDEMO_F01',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'GetTextElements',
        args: { object_kind: 'program', object_name: 'ZDEMO' },
      },
      {
        tool: 'UpdateTextElements',
        args: {
          object_kind: 'program',
          object_name: 'ZDEMO',
          selections: [{ name: 'P_DATE', text: 'Date' }],
          activate: true,
        },
        system: 'onprem',
      },
      {
        tool: 'GetMessageClassMessage',
        args: { message_class_name: 'ZDEMO', msgno: '001' },
      },
      {
        tool: 'CheckProgram',
        args: { program_name: 'ZDEMO', version: 'inactive' },
        system: 'onprem',
      },
      {
        tool: 'ActivateObjects',
        args: {
          objects: [
            { name: 'ZDEMO', type: ADT_CODES.PROGRAM },
            { name: 'ZDEMO_F01', type: ADT_CODES.INCLUDE },
          ],
        },
        system: 'onprem',
      },
      {
        tool: 'RuntimeRunProgram',
        args: { program_name: 'ZDEMO' },
        system: 'onprem',
      },
      ...CORE_DUMPS,
      ...CORE_DEBUG,
      ...CORE_TRANSPORT,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: { action: 'search_object', query: 'ZDEMO*' },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'cl_salv_table',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'CLASS', object_name: 'CL_SALV_TABLE' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          part: 'fields',
        },
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            'SELECT status, COUNT( * ) AS cnt FROM zdemo_tab GROUP BY status',
          max_rows: 100,
        },
        when: 'the list is compared with the stored data, where table data may be read',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          description: 'Demo report',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: { action: 'lock', object_type: 'PROGRAM', object_name: 'ZDEMO' },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          part: 'outline',
          outline_view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INCLUDE', object_name: 'ZDEMO_F01' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
          description: 'Demo routines',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'PROGRAM_TEXT_ELEMENTS', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'PROGRAM_TEXT_ELEMENTS',
          object_name: 'ZDEMO',
          selections: [{ name: 'P_DATE', text: 'Date' }],
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          object_name: '001',
          parent_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          version: 'inactive',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZDEMO', object_adt_type: ADT_CODES.PROGRAM },
            { object_name: 'ZDEMO_F01', object_adt_type: ADT_CODES.INCLUDE },
          ],
        },
        system: 'onprem',
      },
      ACTIVATION_RESULT,
      ...COMPACT_DUMPS,
      ...COMPACT_DEBUG,
      ...COMPACT_TRANSPORT,
    ],
  },
  {
    name: 'implement-badi',
    title: 'Implement a BAdI',
    group: 'development',
    task: 'Implement a BAdI, or change an implementation, until its class is active and does what is asked: the enhancement spot and its BAdI definition, the interface of the BAdI and the classes that already implement it, the class that implements it written and activated. Of a BAdI, the classes that implement its interface are found; which of them an enhancement implementation registers for it stands in its metadata, read on premise (on ABAP Cloud no profile grants the read: there the read of a source code plug-in answers 403, and the metadata of a BAdI implementation is not measured), and in the table BADI_IMPL, read on premise where table data may be read. No tool creates or changes an enhancement implementation or its registration of a class: a new implementation is created in the ABAP Development Tools or SE19, and its class is written here.',
    guides: [READING_MUCH],
    arguments: wanted(
      'The BAdI, or its enhancement spot, and what the implementation has to do, in your own words.',
      'The implementing class to change, or the name of the new one.',
    ),
    onlyWith: {
      core: ['UpdateClass', 'UpdateSourcePart'],
      compact: ['HandlerWrite.update.CLASS', 'HandlerWrite.update.CLASS'],
    },
    core: [
      { tool: 'GetEnhancementSpot', args: { enhancement_spot: 'ZDEMO_SPOT' } },
      { tool: 'GetInterface', args: { interface_name: 'ZIF_EX_DEMO' } },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZIF_EX_DEMO', object_type: 'interface' },
      },
      {
        tool: 'GetEnhancementImpl',
        args: {
          enhancement_spot: 'enhoxhb',
          enhancement_name: 'ZDEMO_BADI_IMPL',
        },
        system: 'onprem',
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            "SELECT badi_name, enhname, class_name FROM badi_impl WHERE badi_name = 'ZDEMO_BADI'",
          row_number: 100,
        },
        when: 'which class an implementation registers, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'SearchSource',
        args: { query: 'GET BADI', packages: ['ZDEMO'] },
      },
      { tool: 'GetClass', args: { class_name: 'ZCL_IM_DEMO' } },
      {
        tool: 'CreateClass',
        args: {
          class_name: 'ZCL_IM_DEMO',
          description: 'Demo BAdI implementation',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateClass',
        args: {
          class_name: 'ZCL_IM_DEMO',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: ADT_CODES.CLASS, object_name: 'ZCL_IM_DEMO' },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: ADT_CODES.CLASS,
          object_name: 'ZCL_IM_DEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
      },
      {
        tool: 'UpdateSourcePart',
        args: {
          object_type: ADT_CODES.CLASS,
          object_name: 'ZCL_IM_DEMO',
          include: '<include of the part read>',
          source_hash: '<source_hash of the part read>',
          edits: [
            {
              relative_to: 'part',
              first_line: 10,
              last_line: 20,
              diff: '<unified diff of the part>',
            },
          ],
          activate: false,
        },
      },
      {
        tool: 'CheckClass',
        args: { class_name: 'ZCL_IM_DEMO', version: 'inactive' },
      },
      {
        tool: 'ActivateObjects',
        args: { objects: [{ name: 'ZCL_IM_DEMO', type: ADT_CODES.CLASS }] },
      },
      ...CORE_TRANSPORT,
    ],
    compact: [
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ENHANCEMENT_SPOT',
          object_name: 'ZDEMO_SPOT',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INTERFACE', object_name: 'ZIF_EX_DEMO' },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZIF_EX_DEMO',
          object_type: 'interface',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          object_name: 'ZDEMO_BADI_IMPL',
          part: 'metadata',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            "SELECT badi_name, enhname, class_name FROM badi_impl WHERE badi_name = 'ZDEMO_BADI'",
          max_rows: 100,
        },
        when: 'which class an implementation registers, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'GET BADI',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'CLASS', object_name: 'ZCL_IM_DEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_IM_DEMO',
          part: 'outline',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'CLASS',
          object_name: 'ZCL_IM_DEMO',
          description: 'Demo BAdI implementation',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'CLASS',
          object_name: 'ZCL_IM_DEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CLASS',
          object_name: 'ZCL_IM_DEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          part: 'edits',
          object_type: 'CLASS',
          object_name: 'ZCL_IM_DEMO',
          source_hash: '<source_hash of the part read>',
          edits: [
            {
              relative_to: 'part',
              first_line: 10,
              last_line: 20,
              diff: '<unified diff of the part>',
            },
          ],
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'CLASS',
          object_name: 'ZCL_IM_DEMO',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZCL_IM_DEMO', object_adt_type: ADT_CODES.CLASS },
          ],
        },
      },
      ACTIVATION_RESULT,
      ...COMPACT_TRANSPORT,
    ],
  },
  {
    name: 'modify-standard',
    title: 'Enhance or modify SAP code',
    group: 'development',
    task: 'Change what SAP code does at a place it offers, or in its own source, on premise: find the enhancement points and sections and the implicit enhancement options of a program, an include, a function group or a class, the source code plug-ins already there with their option, mode and position, the class enhancements and their versions; and the changes made to SAP objects, which SAP logs in SMODILOG — the library script read-modifications reads that log where the free-style data preview is served. The code of an existing plug-in is read; no tool creates or changes an enhancement implementation (a plug-in or a class enhancement): that is done in the ABAP Development Tools. A change to SAP’s own source goes through the include tools, which no run has measured on a SAP object: SAP decides whether it is allowed (the object’s registration key, the Modification Assistant), and its answer reaches you as it is.',
    guides: [READING_MUCH],
    arguments: wanted(
      'What the SAP code has to do differently, and where, in your own words.',
      'The SAP program, include, function group or class to enhance or modify.',
    ),
    onlyWith: {
      core: ['UpdateInclude'],
      compact: ['HandlerWrite.update.INCLUDE'],
    },
    core: [
      {
        tool: 'GetEnhancements',
        args: {
          object_name: 'SAPMDEMO',
          object_type: 'program',
          include_nested: true,
        },
      },
      {
        tool: 'GetEnhancementImpl',
        args: {
          enhancement_spot: 'enhoxhh',
          enhancement_name: 'ZDEMO_ENH',
        },
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'enhancement', object_name: 'ZDEMO_CLASS_ENH' },
        when: 'a class enhancement',
        system: 'onprem',
      },
      {
        tool: 'SearchSource',
        args: { query: 'ENHANCEMENT-POINT', packages: ['ZDEMO'] },
      },
      { tool: 'GetProgram', args: { program_name: 'SAPMDEMO' } },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: ADT_CODES.PROGRAM,
          object_name: 'SAPMDEMO',
          view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      { tool: 'GetInclude', args: { include_name: 'MDEMOF01' } },
      {
        tool: 'UpdateInclude',
        args: {
          include_name: 'MDEMOF01',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'CheckProgram',
        args: { program_name: 'SAPMDEMO', version: 'inactive' },
        system: 'onprem',
      },
      {
        tool: 'ActivateObjects',
        args: { objects: [{ name: 'MDEMOF01', type: ADT_CODES.INCLUDE }] },
        system: 'onprem',
      },
      ...CORE_TRANSPORT,
    ],
    compact: [
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'SAPMDEMO',
          part: 'enhancements',
          include_nested: true,
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          object_name: 'ZDEMO_ENH',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          object_name: 'ZDEMO_CLASS_ENH',
          part: 'versions',
        },
        when: 'a class enhancement',
        system: 'onprem',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'ENHANCEMENT-POINT',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'SAPMDEMO',
          part: 'outline',
          outline_view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INCLUDE', object_name: 'MDEMOF01' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'INCLUDE',
          object_name: 'MDEMOF01',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INCLUDE',
          object_name: 'MDEMOF01',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'PROGRAM',
          object_name: 'SAPMDEMO',
          version: 'inactive',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'MDEMOF01', object_adt_type: ADT_CODES.INCLUDE },
          ],
        },
        system: 'onprem',
      },
      ACTIVATION_RESULT,
      ...COMPACT_TRANSPORT,
    ],
  },
  {
    name: 'build-pdf-form',
    title: 'Build or change a PDF form and its print program',
    group: 'development',
    task: 'Build or change a PDF form (Adobe form) and the program that prints it, on premise. An ADT form (SFPF/5F) is read, created and changed with the form tools: its data provider, a service definition whose leading entity supports #OUTPUT_FORM_DATA_PROVIDER (no service binding), made first with its entities; its layout, a whole XDP bound to the data provider’s schema; then its activation. A form printed through the released form API is in the language version ABAP for Cloud Development, and so are its service definition and entities; it is rendered to a PDF through ADS, and a preview is that PDF opened on the PC. A classic SFP form prints from a program that gets the name of the form’s generated function module (FP_FUNCTION_MODULE_NAME), opens the print job (FP_JOB_OPEN), calls the form and closes the job (FP_JOB_CLOSE), with its includes and texts; the form tools read one layout of a classic form and refuse to write it, the refusal naming what changes it.',
    guides: [READING_MUCH],
    arguments: wanted(
      'What the form has to print, or what has to change in it or in its print program, in your own words.',
      'The form and the print program to change, or the names of the new ones.',
    ),
    onlyWith: {
      core: ['UpdateProgram', 'UpdateInclude', 'UpdateAdobeForm'],
      compact: [
        'HandlerWrite.update.PROGRAM',
        'HandlerWrite.update.INCLUDE',
        'HandlerWrite.update.ADOBE_FORM',
      ],
    },
    core: [
      {
        tool: 'CreateAdobeForm',
        args: {
          adobe_form_name: 'ZDEMO_FORM',
          package_name: 'ZDEMO',
          description: 'Demo form',
          abap_language_version: 'cloudDevelopment',
          data_provider: 'ZDEMO_FORM_SD',
          layout: '<the whole XDP>',
          activate: true,
        },
        system: 'onprem',
      },
      {
        tool: 'GetAdobeForm',
        args: { adobe_form_name: 'ZDEMO_FORM', part: 'schema' },
        system: 'onprem',
      },
      {
        tool: 'UpdateAdobeForm',
        args: {
          adobe_form_name: 'ZDEMO_FORM',
          layout: '<the whole XDP>',
          activate: true,
        },
        system: 'onprem',
      },
      {
        tool: 'SearchSource',
        args: { query: 'FP_FUNCTION_MODULE_NAME', packages: ['ZDEMO'] },
      },
      { tool: 'GetProgram', args: { program_name: 'ZDEMO_PRINT' } },
      {
        tool: 'CreateProgram',
        args: {
          program_name: 'ZDEMO_PRINT',
          description: 'Demo print program',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'UpdateProgram',
        args: {
          program_name: 'ZDEMO_PRINT',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: ADT_CODES.PROGRAM,
          object_name: 'ZDEMO_PRINT',
          view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      { tool: 'GetInclude', args: { include_name: 'ZDEMO_PRINT_F01' } },
      {
        tool: 'UpdateInclude',
        args: {
          include_name: 'ZDEMO_PRINT_F01',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      {
        tool: 'GetTextElements',
        args: { object_kind: 'program', object_name: 'ZDEMO_PRINT' },
      },
      {
        tool: 'CheckProgram',
        args: { program_name: 'ZDEMO_PRINT', version: 'inactive' },
        system: 'onprem',
      },
      {
        tool: 'ActivateObjects',
        args: {
          objects: [{ name: 'ZDEMO_PRINT', type: ADT_CODES.PROGRAM }],
        },
        system: 'onprem',
      },
      ...CORE_TRANSPORT,
    ],
    compact: [
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'ADOBE_FORM',
          object_name: 'ZDEMO_FORM',
          package_name: 'ZDEMO',
          description: 'Demo form',
          abap_language_version: 'cloudDevelopment',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'ADOBE_FORM',
          object_name: 'ZDEMO_FORM',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ADOBE_FORM',
          object_name: 'ZDEMO_FORM',
          part: 'metadata',
          version: 'inactive',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'ADOBE_FORM',
          object_name: 'ZDEMO_FORM',
          part: 'layout',
          layout: '<the whole XDP>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          object_type: 'ADOBE_FORM',
          object_name: 'ZDEMO_FORM',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'FP_FUNCTION_MODULE_NAME',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO_PRINT' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO_PRINT',
          description: 'Demo print program',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO_PRINT',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO_PRINT',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO_PRINT',
          part: 'outline',
          outline_view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INCLUDE', object_name: 'ZDEMO_PRINT_F01' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_PRINT_F01',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          part: 'fields',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM_TEXT_ELEMENTS',
          object_name: 'ZDEMO_PRINT',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO_PRINT',
          version: 'inactive',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZDEMO_PRINT', object_adt_type: ADT_CODES.PROGRAM },
          ],
        },
        system: 'onprem',
      },
      ACTIVATION_RESULT,
      ...COMPACT_TRANSPORT,
    ],
  },
  {
    name: 'change-sapscript-form',
    title: 'Change a SAPscript form and its print program',
    group: 'development',
    task: 'Change what a SAPscript form prints, on premise: read the form (SE71) — its pages, windows, paragraphs, elements and the texts it includes —, its style (SE72), the standard texts (SO10) and the long texts of business documents it prints, where the free-style data preview is served; the library script read-sapscript-form reads a form whole in one run. Then change the program that prints it (OPEN_FORM, WRITE_FORM with the form’s elements, CLOSE_FORM), with its includes. No tool writes a form, a style or a text yet: those are changed in SE71, SE72 and SO10.',
    guides: [READING_MUCH],
    arguments: wanted(
      'What the form has to print, or what has to change in it or in its print program, in your own words.',
      'The form and the print program to change.',
    ),
    onlyWith: {
      core: ['UpdateProgram', 'UpdateInclude'],
      compact: ['HandlerWrite.update.PROGRAM', 'HandlerWrite.update.INCLUDE'],
    },
    core: [
      {
        tool: 'GetLongText',
        args: { kind: 'FORM', name: 'ZDEMO', id: 'DEF' },
        system: 'onprem',
      },
      {
        tool: 'SearchSource',
        args: { query: 'OPEN_FORM', packages: ['ZDEMO'] },
      },
      { tool: 'GetProgram', args: { program_name: 'ZDEMO_PRINT' } },
      {
        tool: 'UpdateProgram',
        args: {
          program_name: 'ZDEMO_PRINT',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: ADT_CODES.PROGRAM,
          object_name: 'ZDEMO_PRINT',
          view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      { tool: 'GetInclude', args: { include_name: 'ZDEMO_PRINT_F01' } },
      {
        tool: 'UpdateInclude',
        args: {
          include_name: 'ZDEMO_PRINT_F01',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'CheckProgram',
        args: { program_name: 'ZDEMO_PRINT', version: 'inactive' },
        system: 'onprem',
      },
      {
        tool: 'ActivateObjects',
        args: {
          objects: [{ name: 'ZDEMO_PRINT', type: ADT_CODES.PROGRAM }],
        },
        system: 'onprem',
      },
      ...CORE_TRANSPORT,
    ],
    compact: [
      {
        tool: 'HandlerRead',
        args: { object_type: 'FORM', object_name: 'ZDEMO', text_id: 'DEF' },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'STYLE', object_name: 'ZDEMO' },
        when: 'the style the form uses',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'STANDARD_TEXT', object_name: 'ZDEMO' },
        when: 'a standard text the form includes',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'LONG_TEXT',
          object_name: '0000000001',
          text_object: 'VBBK',
        },
        when: 'a long text of a business document the form includes',
        system: 'onprem',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'OPEN_FORM',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO_PRINT' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO_PRINT',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO_PRINT',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO_PRINT',
          part: 'outline',
          outline_view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INCLUDE', object_name: 'ZDEMO_PRINT_F01' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_PRINT_F01',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO_PRINT',
          version: 'inactive',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZDEMO_PRINT', object_adt_type: ADT_CODES.PROGRAM },
          ],
        },
        system: 'onprem',
      },
      ACTIVATION_RESULT,
      ...COMPACT_TRANSPORT,
    ],
  },
  {
    name: 'user-exit',
    title: 'Implement a customer exit',
    group: 'development',
    task: 'Implement a customer exit (SMOD, CMOD), or change one, on premise: find where a program calls it (CALL CUSTOMER-FUNCTION), read its function module EXIT_… and its parameters, write the code into the customer include (ZX…) its function module names, and activate it. The SAP enhancement that holds the exit and the projects that use it, with their status, stand in the tables MODSAP, MODACT and MODATTR, read on premise where table data may be read; the library script read-enhancements reads them. No tool creates a project, assigns an enhancement to it or activates it: that is done in CMOD.',
    guides: [READING_MUCH],
    arguments: wanted(
      'What the exit has to do, and in which program or transaction, in your own words.',
      'The exit’s function module or SAP enhancement, or the customer include.',
    ),
    onlyWith: {
      core: ['UpdateInclude'],
      compact: ['HandlerWrite.update.INCLUDE'],
    },
    core: [
      {
        tool: 'SearchSource',
        args: { query: 'CALL CUSTOMER-FUNCTION', packages: ['ZDEMO'] },
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            "SELECT name, member FROM modsap WHERE typ = 'E' AND member = 'EXIT_SAPMDEMO_001'",
          row_number: 10,
        },
        when: 'the SAP enhancement that holds the exit, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'EXIT_SAPMDEMO_001',
          function_group_name: 'XDEMO',
        },
      },
      { tool: 'GetInclude', args: { include_name: 'ZXDEMOU01' } },
      {
        tool: 'UpdateInclude',
        args: {
          include_name: 'ZXDEMOU01',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'ActivateObjects',
        args: { objects: [{ name: 'ZXDEMOU01', type: ADT_CODES.INCLUDE }] },
        system: 'onprem',
      },
      ...CORE_TRANSPORT,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'CALL CUSTOMER-FUNCTION',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            "SELECT name, member FROM modsap WHERE typ = 'E' AND member = 'EXIT_SAPMDEMO_001'",
          max_rows: 10,
        },
        when: 'the SAP enhancement that holds the exit, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'EXIT_SAPMDEMO_001',
          parent_name: 'XDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INCLUDE', object_name: 'ZXDEMOU01' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'INCLUDE',
          object_name: 'ZXDEMOU01',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INCLUDE',
          object_name: 'ZXDEMOU01',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZXDEMOU01', object_adt_type: ADT_CODES.INCLUDE },
          ],
        },
        system: 'onprem',
      },
      ACTIVATION_RESULT,
      ...COMPACT_TRANSPORT,
    ],
  },
  {
    name: 'build-data-model',
    title: 'Build or change a data model',
    group: 'development',
    task: 'Build a data model or change one: domains, data elements, structures, tables with their technical settings, table types, and the CDS views over them. Objects that depend on each other are activated together. Where table data may be read, the stored rows show whether they bear the change. No tool creates a search help, a lock object or the access control of a CDS view.',
    also: {
      compact:
        'A domain, a data element and a table type are written as a whole metadata document: it is read, changed and sent back whole.',
    },
    arguments: wanted(
      'What the model has to hold, or what has to change in it, in your own words.',
      'The domain, data element, structure, table, table type or CDS view to change, or the name of the new one, by its type and name.',
    ),
    onlyWith: {
      core: [
        'UpdateDomain',
        'UpdateDataElement',
        'UpdateStructure',
        'UpdateTable',
        'UpdateTableType',
        'UpdateDdl',
      ],
      compact: ['HandlerWrite.update'],
    },
    core: [
      {
        tool: 'SearchObject',
        args: { object_name: 'ZDEMO*', object_type: 'table' },
      },
      { tool: 'GetPackage', args: { package_name: 'ZDEMO' } },
      {
        tool: 'GetPackageTree',
        args: { package_name: 'ZDEMO' },
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO_TAB', object_type: 'table' },
      },
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: 'SELECT COUNT( * ) AS cnt FROM zdemo_tab',
          row_number: 1,
        },
        when: 'a table that holds data, where table data may be read',
      },
      { tool: 'GetDomain', args: { domain_name: 'ZDEMO_DOM' } },
      {
        tool: 'CreateDomain',
        args: {
          domain_name: 'ZDEMO_DOM',
          description: 'Demo status',
          package_name: 'ZDEMO',
          datatype: 'CHAR',
          length: 1,
          fixed_values: [{ low: 'A', text: 'Active' }],
          activate: false,
        },
      },
      {
        tool: 'UpdateDomain',
        args: {
          domain_name: 'ZDEMO_DOM',
          package_name: 'ZDEMO',
          datatype: 'CHAR',
          length: 2,
          activate: false,
        },
      },
      { tool: 'GetDataElement', args: { data_element_name: 'ZDEMO_DTEL' } },
      {
        tool: 'CreateDataElement',
        args: {
          data_element_name: 'ZDEMO_DTEL',
          description: 'Demo status',
          package_name: 'ZDEMO',
          type_kind: 'domain',
          type_name: 'ZDEMO_DOM',
        },
      },
      {
        tool: 'UpdateDataElement',
        args: {
          data_element_name: 'ZDEMO_DTEL',
          package_name: 'ZDEMO',
          type_kind: 'domain',
          type_name: 'ZDEMO_DOM',
          field_label_short: 'Status',
          activate: false,
        },
      },
      { tool: 'GetStructure', args: { structure_name: 'ZDEMO_S' } },
      { tool: 'GetStructuresList', args: { structure_name: 'ZDEMO_S' } },
      {
        tool: 'CreateStructure',
        args: {
          structure_name: 'ZDEMO_S',
          description: 'Demo structure',
          package_name: 'ZDEMO',
          fields: [{ name: 'STATUS', data_element: 'ZDEMO_DTEL' }],
        },
      },
      {
        tool: 'UpdateStructure',
        args: {
          structure_name: 'ZDEMO_S',
          ddl_code: '<the whole source>',
          activate: false,
        },
      },
      { tool: 'GetTable', args: { table_name: 'ZDEMO_TAB' } },
      {
        tool: 'CreateTable',
        args: {
          table_name: 'ZDEMO_TAB',
          description: 'Demo table',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateTable',
        args: {
          table_name: 'ZDEMO_TAB',
          ddl_code: '<the whole source>',
          activate: false,
        },
      },
      { tool: 'GetTableSettings', args: { table_name: 'ZDEMO_TAB' } },
      {
        tool: 'UpdateTableSettings',
        args: {
          table_name: 'ZDEMO_TAB',
          data_class: 'APPL1',
          size_category: '1',
          activate: false,
        },
      },
      { tool: 'GetTableType', args: { table_type_name: 'ZDEMO_TT' } },
      {
        tool: 'CreateTableType',
        args: {
          table_type_name: 'ZDEMO_TT',
          description: 'Demo table type',
          package_name: 'ZDEMO',
          row_type_kind: 'dictionaryType',
          row_type_name: 'ZDEMO_S',
        },
      },
      {
        tool: 'UpdateTableType',
        args: {
          table_type_name: 'ZDEMO_TT',
          access_type: 'sorted',
          activate: false,
        },
      },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' } },
      {
        tool: 'CreateDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          description: 'Demo view',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          ddl_source: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'CheckTable',
        args: { table_name: 'ZDEMO_TAB', version: 'inactive' },
      },
      {
        tool: 'ActivateObjects',
        args: {
          objects: [
            { name: 'ZDEMO_DOM', type: ADT_CODES.DOMAIN },
            { name: 'ZDEMO_DTEL', type: ADT_CODES.DATA_ELEMENT },
            { name: 'ZDEMO_TAB', type: ADT_CODES.TABLE },
          ],
        },
      },
      ...CORE_TRANSPORT,
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: { action: 'structures', structure_name: 'ZDEMO_S' },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_object',
          query: 'ZDEMO*',
          object_type: 'table',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'PACKAGE', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO_TAB',
          object_type: 'table',
        },
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query: 'SELECT COUNT( * ) AS cnt FROM zdemo_tab',
          max_rows: 1,
        },
        when: 'a table that holds data, where table data may be read',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DOMAIN',
          object_name: 'ZDEMO_DOM',
          part: 'metadata',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'DOMAIN',
          object_name: 'ZDEMO_DOM',
          description: 'Demo status',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'DOMAIN',
          object_name: 'ZDEMO_DOM',
          source_code: '<the whole metadata document>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DATA_ELEMENT',
          object_name: 'ZDEMO_DTEL',
          part: 'metadata',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'DATA_ELEMENT',
          object_name: 'ZDEMO_DTEL',
          description: 'Demo status',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'DATA_ELEMENT',
          object_name: 'ZDEMO_DTEL',
          source_code: '<the whole metadata document>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'STRUCTURE', object_name: 'ZDEMO_S' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
          description: 'Demo structure',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
          ddl_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'TABLE', object_name: 'ZDEMO_TAB' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          description: 'Demo table',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          ddl_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'TABLE_SETTINGS', object_name: 'ZDEMO_TAB' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'TABLE_SETTINGS',
          object_name: 'ZDEMO_TAB',
          data_class: 'APPL1',
          size_category: '1',
          lock_handle: '<lock_handle of the settings>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE_TYPE',
          object_name: 'ZDEMO_TT',
          part: 'metadata',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'TABLE_TYPE',
          object_name: 'ZDEMO_TT',
          description: 'Demo table type',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'TABLE_TYPE',
          object_name: 'ZDEMO_TT',
          source_code: '<the whole metadata document>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'DDL', object_name: 'ZI_DEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
          description: 'Demo view',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
          ddl_source: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZDEMO_DOM', object_adt_type: ADT_CODES.DOMAIN },
            {
              object_name: 'ZDEMO_DTEL',
              object_adt_type: ADT_CODES.DATA_ELEMENT,
            },
            { object_name: 'ZDEMO_TAB', object_adt_type: ADT_CODES.TABLE },
          ],
        },
      },
      ACTIVATION_RESULT,
      ...COMPACT_TRANSPORT,
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'build-service',
    title: 'Build or change a RAP application or an OData service',
    group: 'development',
    task: 'Build a RAP application or an OData service, or change one, for a user interface or as a Web API: its tables, its CDS views and their metadata extensions, the behavior definition and the class that implements it, the service definition and the service binding, up to the published service and its URL; where a calculation belongs into the database, an AMDP method in a class, with the CDS table function over it. Objects that depend on each other are activated together. The behavior is tried by a class that implements if_oo_adt_classrun, with the debugger where it misbehaves. No tool calls the operations of the service; only its metadata document is read, for the URL. What failed in a call is found among the short dumps and the Gateway errors. No tool creates the access control of a CDS view.',
    arguments: wanted(
      'What the application or the service has to offer, or what has to change in it, in your own words, and whether it is for a user interface or a Web API.',
      'The view, behavior definition, service definition or service binding to change, or the name of the new one, by its type and name.',
    ),
    onlyWith: {
      core: [
        'UpdateDdl',
        'UpdateBehaviorDefinition',
        'UpdateServiceDefinition',
        'UpdateServiceBinding',
      ],
      compact: ['HandlerWrite.update'],
    },
    core: [
      { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZI_DEMO', object_type: 'view' },
      },
      { tool: 'GetTable', args: { table_name: 'ZDEMO_TAB' } },
      {
        tool: 'CreateTable',
        args: {
          table_name: 'ZDEMO_TAB',
          description: 'Demo table',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateTable',
        args: {
          table_name: 'ZDEMO_TAB',
          ddl_code: '<the whole source>',
          activate: false,
        },
      },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' } },
      {
        tool: 'CreateDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          description: 'Demo view',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          ddl_source: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'GetMetadataExtension',
        args: { metadata_extension_name: 'ZC_DEMO' },
      },
      {
        tool: 'CreateMetadataExtension',
        args: {
          name: 'ZC_DEMO',
          description: 'Demo annotations',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateMetadataExtension',
        args: {
          name: 'ZC_DEMO',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'GetBehaviorDefinition',
        args: { behavior_definition_name: 'ZI_DEMO' },
      },
      {
        tool: 'CreateBehaviorDefinition',
        args: {
          name: 'ZI_DEMO',
          description: 'Demo behavior',
          package_name: 'ZDEMO',
          root_entity: 'ZI_DEMO',
          implementation_type: 'Managed',
        },
      },
      {
        tool: 'UpdateBehaviorDefinition',
        args: {
          name: 'ZI_DEMO',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'GetBehaviorImplementation',
        args: { behavior_implementation_name: 'ZBP_I_DEMO' },
      },
      {
        tool: 'CreateBehaviorImplementation',
        args: {
          class_name: 'ZBP_I_DEMO',
          behavior_definition: 'ZI_DEMO',
          description: 'Demo behavior',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateBehaviorImplementation',
        args: {
          class_name: 'ZBP_I_DEMO',
          behavior_definition: 'ZI_DEMO',
          implementation_code: '<the whole include>',
          activate: false,
        },
      },
      { tool: 'GetClass', args: { class_name: 'ZCL_DEMO_AMDP' } },
      {
        tool: 'CreateClass',
        args: {
          class_name: 'ZCL_DEMO_AMDP',
          description: 'Demo AMDP',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateClass',
        args: {
          class_name: 'ZBP_I_DEMO',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'GetServiceDefinition',
        args: { service_definition_name: 'ZUI_DEMO' },
      },
      {
        tool: 'CreateServiceDefinition',
        args: {
          service_definition_name: 'ZUI_DEMO',
          description: 'Demo service',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'UpdateServiceDefinition',
        args: {
          service_definition_name: 'ZUI_DEMO',
          source_code: '<the whole source>',
          activate: true,
        },
      },
      { tool: 'ListServiceBindingTypes', args: {} },
      {
        tool: 'GetServiceBinding',
        args: { service_binding_name: 'ZUI_DEMO_O4' },
      },
      {
        tool: 'CreateServiceBinding',
        args: {
          service_binding_name: 'ZUI_DEMO_O4',
          service_definition_name: 'ZUI_DEMO',
          description: 'Demo service',
          package_name: 'ZDEMO',
          binding_variant: 'ODATA_V4_UI',
          activate: true,
        },
      },
      {
        tool: 'UpdateServiceBinding',
        args: {
          service_binding_name: 'ZUI_DEMO_O4',
          desired_publication_state: 'published',
          service_name: 'ZUI_DEMO_O4',
          binding_variant: 'ODATA_V4_UI',
        },
      },
      {
        tool: 'GetServiceBindingPreviewUrl',
        args: { service_binding_name: 'ZUI_DEMO_O4' },
      },
      {
        tool: 'CheckBehaviorDefinition',
        args: { name: 'ZI_DEMO', version: 'inactive' },
      },
      {
        tool: 'ActivateObjects',
        args: {
          objects: [
            { name: 'ZI_DEMO', type: ADT_CODES.DDL },
            { name: 'ZI_DEMO', type: ADT_CODES.BEHAVIOR_DEFINITION },
            { name: 'ZBP_I_DEMO', type: ADT_CODES.BEHAVIOR_IMPLEMENTATION },
          ],
        },
      },
      { tool: 'RuntimeRunClass', args: { class_name: 'ZCL_DEMO' } },
      ...CORE_DUMPS,
      {
        tool: 'RuntimeGetGatewayErrorLog',
        args: { user: 'DEVELOPER', max_results: 20 },
      },
      ...CORE_DEBUG,
      ...CORE_TRANSPORT,
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: { action: 'search_object', query: 'ZDEMO*' },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZI_DEMO',
          object_type: 'view',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'TABLE', object_name: 'ZDEMO_TAB' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          description: 'Demo table',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          ddl_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'DDL', object_name: 'ZI_DEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
          description: 'Demo view',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
          ddl_source: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'METADATA_EXTENSION',
          object_name: 'ZC_DEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'METADATA_EXTENSION',
          object_name: 'ZC_DEMO',
          description: 'Demo annotations',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'METADATA_EXTENSION',
          object_name: 'ZC_DEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
          description: 'Demo behavior',
          package_name: 'ZDEMO',
          implementation_type: 'Managed',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'BEHAVIOR_IMPLEMENTATION',
          object_name: 'ZBP_I_DEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'BEHAVIOR_IMPLEMENTATION',
          object_name: 'ZBP_I_DEMO',
          behavior_definition: 'ZI_DEMO',
          description: 'Demo behavior',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'BEHAVIOR_IMPLEMENTATION',
          object_name: 'ZBP_I_DEMO',
          implementation_code: '<the whole include>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO_AMDP' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO_AMDP',
          description: 'Demo AMDP',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CLASS',
          object_name: 'ZBP_I_DEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'SERVICE_DEFINITION',
          object_name: 'ZUI_DEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'SERVICE_DEFINITION',
          object_name: 'ZUI_DEMO',
          description: 'Demo service',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'SERVICE_DEFINITION',
          object_name: 'ZUI_DEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      { tool: 'HandlerWrite', args: { action: 'binding_types' } },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'SERVICE_BINDING',
          object_name: 'ZUI_DEMO_O4',
          part: 'urls',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'SERVICE_BINDING',
          object_name: 'ZUI_DEMO_O4',
          service_definition_name: 'ZUI_DEMO',
          description: 'Demo service',
          package_name: 'ZDEMO',
          binding_variant: 'ODATA_V4_UI',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'SERVICE_BINDING',
          object_name: 'ZUI_DEMO_O4',
          desired_publication_state: 'published',
          binding_variant: 'ODATA_V4_UI',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZI_DEMO', object_adt_type: ADT_CODES.DDL },
            {
              object_name: 'ZI_DEMO',
              object_adt_type: ADT_CODES.BEHAVIOR_DEFINITION,
            },
            {
              object_name: 'ZBP_I_DEMO',
              object_adt_type: ADT_CODES.BEHAVIOR_IMPLEMENTATION,
            },
          ],
        },
      },
      ACTIVATION_RESULT,
      {
        tool: 'HandlerRun',
        args: { action: 'run', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      ...COMPACT_DUMPS,
      ...COMPACT_DEBUG,
      ...COMPACT_TRANSPORT,
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'test-code',
    title: 'Write and run tests',
    group: 'development',
    task: 'Write ABAP Unit tests for a class, a report, a function module or a CDS view, or change the ones there are; run them, of one object or of a whole package, and find out with the debugger why one fails. The tests of a class stand in its local test classes; those of a function module belong to its whole group and run with it; those of a CDS view stand in a class of their own, linked to the view, and run with the view when its foreign tests are asked for.',
    also: {
      core: 'The test include of a report or of a function group is created by a script; that of a report only on premise.',
      compact:
        'No tool creates the test include of a function group, but an existing one can be changed; on premise an include is created for a report, which then has to be changed to name it.',
    },
    arguments: [
      {
        name: 'object',
        description:
          'What is tested, by its type and name: a class, a report, a function module, a CDS view or a package.',
        required: true,
      },
      {
        name: 'request',
        description:
          'What the tests have to prove, in your own words. Not given, the tests there are run.',
        required: false,
      },
    ],
    onlyWith: {
      core: [
        'UpdateLocalTestClass',
        'UpdateInclude',
        'UpdateFunctionInclude',
        'RunAbapUnit',
      ],
      compact: ['HandlerWrite.update', 'HandlerRun.unit_run'],
    },
    unchanged: {
      without: {
        core: [
          'UpdateLocalTestClass',
          'UpdateInclude',
          'UpdateFunctionInclude',
        ],
        compact: ['HandlerWrite.update', 'HandlerWrite.update'],
      },
      title: 'Run tests',
      task: 'Run the ABAP Unit tests there are, of one object or of a whole package, and find out with the debugger why one fails. The tests of a class stand in its local test classes; those of a function module belong to its whole group and run with it; those of a CDS view stand in a class of their own, linked to the view, and run with the view when its foreign tests are asked for. The tests and the code they test are read; neither is changed.',
      arguments: [
        {
          name: 'object',
          description:
            'What is tested, by its type and name: a class, a report, a function module, a CDS view or a package.',
          required: true,
        },
        {
          name: 'request',
          description:
            'What you want to know of the tests, in your own words: why one fails, what they prove.',
          required: false,
        },
      ],
    },
    core: [
      { tool: 'GetClass', args: { class_name: 'ZCL_DEMO' } },
      { tool: 'GetLocalTestClass', args: { class_name: 'ZCL_DEMO' } },
      {
        tool: 'UpdateLocalTestClass',
        args: {
          class_name: 'ZCL_DEMO',
          test_class_code: '<the whole include>',
        },
      },
      { tool: 'GetProgram', args: { program_name: 'ZDEMO' } },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: ADT_CODES.PROGRAM,
          object_name: 'ZDEMO',
          view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      { tool: 'GetInclude', args: { include_name: 'ZDEMO_T99' } },
      {
        tool: 'UpdateInclude',
        args: {
          include_name: 'ZDEMO_T99',
          source_code: '<the whole source>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'GetFunctionModule',
        args: { function_module_name: 'Z_DEMO', function_group_name: 'ZDEMO' },
      },
      {
        tool: 'GetFunctionInclude',
        args: { function_group_name: 'ZDEMO', include_name: 'LZDEMOT99' },
      },
      {
        tool: 'UpdateFunctionInclude',
        args: {
          function_group_name: 'ZDEMO',
          include_name: 'LZDEMOT99',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' } },
      {
        tool: 'CreateProgramUnitTest',
        args: {
          program_name: 'ZDEMO',
          test_class_source: '<the test classes>',
        },
        inScript: true,
        system: 'onprem',
      },
      {
        tool: 'CreateFunctionGroupUnitTest',
        args: {
          function_group_name: 'ZDEMO',
          test_class_source: '<the test classes>',
        },
        inScript: true,
      },
      {
        tool: 'CreateCdsUnitTest',
        args: {
          cds_view_name: 'ZI_DEMO',
          class_name: 'ZCL_DEMO_TEST',
          package_name: 'ZDEMO',
          test_class_source: '<the test classes>',
        },
      },
      {
        tool: 'ActivateObjects',
        args: { objects: [{ name: 'ZCL_DEMO', type: ADT_CODES.CLASS }] },
      },
      {
        tool: 'RunAbapUnit',
        args: {
          target: { kind: 'object', name: 'ZI_DEMO', type: VIEW_MAIN },
          scope: { foreign_tests: true },
        },
      },
      { tool: 'GetUnitTestResult', args: { run_id: '<run_id>' } },
      ...CORE_DEBUG,
      ...CORE_TRANSPORT,
    ],
    compact: [
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'CDS_UNIT_TEST',
          object_name: 'ZCL_DEMO_TEST',
          description: 'Tests of the view',
          package_name: 'ZDEMO',
        },
        when: 'the test class of a CDS view',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO_TEST',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CDS_UNIT_TEST',
          object_name: 'ZCL_DEMO_TEST',
          test_class_source: '<the test classes>',
          lock_handle: '<lock_handle>',
        },
        when: 'the test class of a CDS view',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          include: 'testclasses',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CLASS',
          include: 'testclasses',
          object_name: 'ZCL_DEMO',
          source_code: '<the whole include>',
          lock_handle: '<lock_handle of the class tested>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          part: 'outline',
          outline_view: 'parts',
          element_types: [ADT_CODES.INCLUDE],
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INCLUDE', object_name: 'ZDEMO_T99' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_T99',
          description: 'Tests of the report',
          package_name: 'ZDEMO',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          source_code: '<the whole source, the include named in it>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_T99',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          parent_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          part: 'outline',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          part: 'edits',
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          source_hash: '<source_hash of the part read>',
          edits: [
            {
              relative_to: 'include',
              diff: '<unified diff of the include>',
            },
          ],
          lock_handle: '<lock_handle of the include>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'DDL', object_name: 'ZI_DEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZCL_DEMO_TEST', object_adt_type: ADT_CODES.CLASS },
            { object_name: 'ZCL_DEMO', object_adt_type: ADT_CODES.CLASS },
          ],
        },
      },
      ACTIVATION_RESULT,
      {
        tool: 'HandlerRun',
        args: {
          action: 'unit_run',
          target: { kind: 'object', name: 'ZI_DEMO', type: VIEW_MAIN },
          scope: { foreign_tests: true },
        },
      },
      {
        tool: 'HandlerTest',
        args: { action: 'unit_status', run_id: '<run_id>' },
      },
      {
        tool: 'HandlerTest',
        args: { action: 'unit_result', run_id: '<run_id>' },
      },
      ...COMPACT_DEBUG,
      ...COMPACT_TRANSPORT,
    ],
  },
  {
    name: 'fix-findings',
    title: 'Correct what a check reports',
    group: 'development',
    task: 'Correct what a check reports: the findings of ATC, from a new run over objects or a package or from a stored result, and the errors that keep changed objects inactive. The cause is corrected in the code, the view, the behavior definition or the table; objects that depend on each other are activated together, and a new check shows what is left. An ATC run checks the active version, so a change is activated before it. A run with chosen checks alone takes a check variant of your own: created, given its checks, activated and named to the run; another user’s is only read and run. No tool asks for an exemption from an ATC finding or grants one.',
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'object',
        description: 'The object to correct, by its type and name.',
        required: false,
      },
      {
        name: 'package',
        description: 'The package whose objects are checked and corrected.',
        required: false,
      },
      {
        name: 'result',
        description:
          'The stored ATC result to work through, by its display ID.',
        required: false,
      },
      {
        name: 'variant',
        description:
          "The check variant of a new ATC run; without it, the system's own.",
        required: false,
      },
    ],
    oneOf: ['object', 'package', 'result'],
    onlyWith: {
      core: [
        'UpdateSourcePart',
        'UpdateDdl',
        'UpdateBehaviorDefinition',
        'UpdateTable',
      ],
      compact: ['HandlerWrite.update', 'HandlerWrite.update'],
    },
    core: [
      {
        tool: 'RunATC',
        args: { objects: [{ name: 'ZDEMO', type: 'package' }] },
      },
      { tool: 'GetATCRunStatus', args: { run_id: '<run_id>' } },
      { tool: 'GetATCFindings', args: { worklist_id: '<worklist_id>' } },
      { tool: 'ListATCResults', args: { created_by: '*' } },
      {
        tool: 'GetATCResult',
        args: { display_id: '<display_id from the list>' },
      },
      { tool: 'GetATCCustomizing', args: {} },
      { tool: 'ListCheckVariants', args: { name: '*' } },
      {
        tool: 'GetCheckVariant',
        args: { check_variant_name: 'ZDEMO' },
        system: 'onprem',
      },
      { tool: 'GetATCChecks', args: {} },
      {
        tool: 'CreateCheckVariant',
        args: {
          check_variant_name: 'ZDEMO_CHECKS',
          package_name: '$TMP',
          description: 'Demo checks',
        },
        system: 'onprem',
      },
      {
        tool: 'UpdateCheckVariant',
        args: {
          check_variant_name: 'ZDEMO_CHECKS',
          checks: [
            {
              check: '<check from the list of checks>',
              parameters: [{ name: '<parameter>', value: '<value>' }],
            },
          ],
        },
        system: 'onprem',
      },
      { tool: 'GetInactiveObjects', args: {} },
      {
        tool: 'GetObjectDraft',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'GetObjectOutline',
        args: { object_type: ADT_CODES.CLASS, object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: ADT_CODES.CLASS,
          object_name: 'ZCL_DEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
      },
      {
        tool: 'UpdateSourcePart',
        args: {
          object_type: ADT_CODES.CLASS,
          object_name: 'ZCL_DEMO',
          include: '<include of the part read>',
          source_hash: '<source_hash of the part read>',
          edits: [
            {
              relative_to: 'part',
              first_line: 10,
              last_line: 20,
              diff: '<unified diff of the part>',
            },
          ],
          activate: false,
        },
      },
      {
        tool: 'CheckClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
      },
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' } },
      {
        tool: 'UpdateDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          ddl_source: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'GetBehaviorDefinition',
        args: { behavior_definition_name: 'ZI_DEMO' },
      },
      {
        tool: 'UpdateBehaviorDefinition',
        args: {
          name: 'ZI_DEMO',
          source_code: '<the whole source>',
          activate: false,
        },
      },
      { tool: 'GetTable', args: { table_name: 'ZDEMO_TAB' } },
      {
        tool: 'UpdateTable',
        args: {
          table_name: 'ZDEMO_TAB',
          ddl_code: '<the whole source>',
          activate: false,
        },
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
      },
      {
        tool: 'ActivateObjects',
        args: {
          objects: [
            { name: 'ZDEMO_TAB', type: ADT_CODES.TABLE },
            { name: 'ZI_DEMO', type: ADT_CODES.DDL },
            { name: 'ZCL_DEMO', type: ADT_CODES.CLASS },
          ],
        },
      },
      ...CORE_TRANSPORT,
      CORE_DESCRIBE,
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerRun',
        args: {
          action: 'atc_run',
          atc_objects: [{ object_type: 'PACKAGE', object_name: 'ZDEMO' }],
        },
      },
      {
        tool: 'HandlerTest',
        args: { action: 'atc_status', run_id: '<run_id>' },
      },
      {
        tool: 'HandlerTest',
        args: { action: 'atc_findings', worklist_id: '<worklist_id>' },
      },
      {
        tool: 'HandlerTest',
        args: { action: 'atc_results', created_by: '*' },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'atc_result',
          display_id: '<display_id from the list>',
        },
      },
      { tool: 'HandlerTest', args: { action: 'atc_customizing' } },
      { tool: 'HandlerTest', args: { action: 'atc_variants', name: '*' } },
      {
        tool: 'HandlerRead',
        args: { object_type: 'CHECK_VARIANT', object_name: 'ZDEMO' },
        system: 'onprem',
      },
      { tool: 'HandlerTest', args: { action: 'atc_checks' } },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'create',
          object_type: 'CHECK_VARIANT',
          object_name: 'ZDEMO_CHECKS',
          package_name: '$TMP',
          description: 'Demo checks',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'lock',
          object_type: 'CHECK_VARIANT',
          object_name: 'ZDEMO_CHECKS',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CHECK_VARIANT',
          object_name: 'ZDEMO_CHECKS',
          checks: [{ check: '<check from the list of checks>' }],
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'unlock',
          object_type: 'CHECK_VARIANT',
          object_name: 'ZDEMO_CHECKS',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          object_type: 'CHECK_VARIANT',
          object_name: 'ZDEMO_CHECKS',
        },
        system: 'onprem',
      },
      { tool: 'HandlerSearch', args: { action: 'inactive_objects' } },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          part: 'draft',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          part: 'elements',
          read: 'METHOD_BODY',
          unit_name: 'RUN',
        },
      },
      {
        tool: 'HandlerWrite',
        args: { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          part: 'edits',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          source_hash: '<source_hash of the part read>',
          edits: [
            {
              relative_to: 'part',
              first_line: 10,
              last_line: 20,
              diff: '<unified diff of the part>',
            },
          ],
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'DDL', object_name: 'ZI_DEMO' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
          ddl_source: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
          source_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'TABLE', object_name: 'ZDEMO_TAB' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          ddl_code: '<the whole source>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          objects: [
            { object_name: 'ZDEMO_TAB', object_adt_type: ADT_CODES.TABLE },
            { object_name: 'ZI_DEMO', object_adt_type: ADT_CODES.DDL },
            { object_name: 'ZCL_DEMO', object_adt_type: ADT_CODES.CLASS },
          ],
        },
      },
      ACTIVATION_RESULT,
      ...COMPACT_TRANSPORT,
      COMPACT_DESCRIBE,
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'prepare-transport',
    title: 'Prepare a transport',
    group: 'development',
    task: 'Prepare a transport for its release: create the request, workbench or customizing, and the tasks of those who work on it; add the objects that belong to it, take out or move to another task what does not; sort a task and merge its duplicates; and say what is missing: an object the change uses that no transport carries, an object not yet activated, a task still open. The log of the request says who added or took out what. No tool releases a request. The transport tools do not show the table keys a customizing entry records; they are rows of the table E071K, read on premise where table data may be read.',
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'transport',
        description:
          'The number of the request or task to prepare; without it, a new request is created.',
        required: false,
      },
      {
        name: 'objects',
        description: 'The objects that belong to it, or the change they make.',
        required: false,
      },
      {
        name: 'description',
        description: 'What a new request is for; it becomes its text.',
        required: false,
      },
    ],
    oneOf: ['transport', 'objects'],
    onlyWith: {
      core: [
        'CreateTransport',
        'AddTransportObject',
        'RemoveTransportObject',
        'MoveTransportObjects',
      ],
      compact: ['HandlerTransport'],
    },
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
        tool: 'CreateTransport',
        args: { transport_type: 'workbench', description: 'Demo change' },
      },
      {
        tool: 'CreateTransportTask',
        args: { transport_number: 'DEVK900001', target_user: 'DEVELOPER' },
      },
      {
        tool: 'AddTransportObject',
        args: {
          transport_number: '<task number>',
          object_name: 'ZCL_DEMO',
          object_type: CLASS_MAIN,
        },
      },
      {
        tool: 'RemoveTransportObject',
        args: {
          transport_number: '<task number>',
          object_name: 'ZCL_DEMO',
          object_type: CLASS_MAIN,
          position: '<position from the object list>',
        },
      },
      {
        tool: 'MoveTransportObjects',
        args: {
          transport_number: '<task number>',
          target_number: '<other task number>',
          objects: [
            {
              object_name: 'ZCL_DEMO',
              object_type: CLASS_MAIN,
              position: '<position from the object list>',
            },
          ],
        },
      },
      {
        tool: 'SortAndCompressTransportTask',
        args: { transport_number: '<task number>' },
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            "SELECT objname, tabkey FROM e071k WHERE trkorr = 'DEVK900002'",
          row_number: 100,
        },
        when: 'a customizing entry, where table data may be read',
        system: 'onprem',
      },
      { tool: 'GetInactiveObjects', args: {} },
      { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
      },
      CORE_DESCRIBE,
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: { action: 'transports', user: 'DEVELOPER' },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'TRANSPORT', object_name: 'DEVK900001' },
      },
      {
        tool: 'HandlerTransport',
        args: {
          action: 'create_request',
          transport_type: 'workbench',
          description: 'Demo change',
        },
      },
      {
        tool: 'HandlerTransport',
        args: {
          action: 'create_task',
          transport_number: 'DEVK900001',
          target_user: 'DEVELOPER',
        },
      },
      {
        tool: 'HandlerTransport',
        args: {
          action: 'add_object',
          transport_number: '<task number>',
          object_name: 'ZCL_DEMO',
          object_type: CLASS_MAIN,
        },
      },
      {
        tool: 'HandlerTransport',
        args: {
          action: 'remove_object',
          transport_number: '<task number>',
          object_name: 'ZCL_DEMO',
          object_type: CLASS_MAIN,
          position: '<position from the object list>',
        },
      },
      {
        tool: 'HandlerTransport',
        args: {
          action: 'move_objects',
          transport_number: '<task number>',
          target_number: '<other task number>',
          objects: [
            {
              object_name: 'ZCL_DEMO',
              object_type: CLASS_MAIN,
              position: '<position from the object list>',
            },
          ],
        },
      },
      {
        tool: 'HandlerTransport',
        args: {
          action: 'sort_and_compress',
          transport_number: '<task number>',
        },
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            "SELECT objname, tabkey FROM e071k WHERE trkorr = 'DEVK900002'",
          max_rows: 100,
        },
        when: 'a customizing entry, where table data may be read',
        system: 'onprem',
      },
      { tool: 'HandlerSearch', args: { action: 'inactive_objects' } },
      {
        tool: 'HandlerSearch',
        args: { action: 'search_object', query: 'ZDEMO*' },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
      COMPACT_DESCRIBE,
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'restore-version',
    title: 'Restore an earlier version',
    group: 'development',
    task: "Bring an earlier version of an object back, active, as a new change of it. The object's history names each version by its date, its author and its transport, and shows what differs from the present one. It covers the source of a class, an interface, a program, an include, a function module, a CDS view, a metadata extension, a behavior definition, a service definition, a table or a structure; a program and an include are written on premise only. Of any other object that keeps versions its history is shown, and nothing is written back.",
    arguments: [
      {
        name: 'object',
        description: 'The object, by its type and name.',
        required: true,
      },
      {
        name: 'version',
        description:
          'Which version comes back: a date, a transport, or the one before a change you describe.',
        required: true,
      },
    ],
    onlyWith: {
      core: [
        'UpdateClass',
        'UpdateInterface',
        'UpdateProgram',
        'UpdateInclude',
        'UpdateFunctionModule',
        'UpdateDdl',
        'UpdateTable',
        'UpdateStructure',
      ],
      compact: ['HandlerWrite.update'],
    },
    core: [
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'class', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'GetObjectVersionDiff',
        args: {
          object_type: 'class',
          object_name: 'ZCL_DEMO',
          version_id_from: '<older version_id from the list>',
          version_id_to: '<newer version_id from the list>',
        },
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'class',
          object_name: 'ZCL_DEMO',
          version_id: '<version_id from the list>',
        },
      },
      {
        tool: 'UpdateClass',
        args: {
          class_name: 'ZCL_DEMO',
          source_code: '<the whole source of the earlier version>',
          activate: false,
        },
      },
      {
        tool: 'UpdateInterface',
        args: {
          interface_name: 'ZIF_DEMO',
          source_code: '<the whole source of the earlier version>',
          activate: false,
        },
      },
      {
        tool: 'UpdateProgram',
        args: {
          program_name: 'ZDEMO',
          source_code: '<the whole source of the earlier version>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'UpdateInclude',
        args: {
          include_name: 'ZDEMO_F01',
          source_code: '<the whole source of the earlier version>',
          activate: false,
        },
        system: 'onprem',
      },
      {
        tool: 'UpdateFunctionModule',
        args: {
          function_group_name: 'ZDEMO',
          function_module_name: 'Z_DEMO',
          source_code: '<the whole source of the earlier version>',
          activate: false,
        },
      },
      {
        tool: 'UpdateDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          ddl_source: '<the whole source of the earlier version>',
          activate: false,
        },
      },
      {
        tool: 'UpdateMetadataExtension',
        args: {
          name: 'ZC_DEMO',
          source_code: '<the whole source of the earlier version>',
          activate: false,
        },
      },
      {
        tool: 'UpdateBehaviorDefinition',
        args: {
          name: 'ZI_DEMO',
          source_code: '<the whole source of the earlier version>',
          activate: false,
        },
      },
      {
        tool: 'UpdateServiceDefinition',
        args: {
          service_definition_name: 'ZUI_DEMO',
          source_code: '<the whole source of the earlier version>',
          activate: false,
        },
      },
      {
        tool: 'UpdateTable',
        args: {
          table_name: 'ZDEMO_TAB',
          ddl_code: '<the whole source of the earlier version>',
          activate: false,
        },
      },
      {
        tool: 'UpdateStructure',
        args: {
          structure_name: 'ZDEMO_S',
          ddl_code: '<the whole source of the earlier version>',
          activate: false,
        },
      },
      {
        tool: 'CheckClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
      },
      {
        tool: 'ActivateObjects',
        args: { objects: [{ name: 'ZCL_DEMO', type: ADT_CODES.CLASS }] },
      },
      ...CORE_TRANSPORT,
    ],
    compact: [
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          source_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
          source_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          source_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
          part: 'versions',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
          source_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          parent_name: 'ZDEMO',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'FUNCTION_MODULE',
          parent_name: 'ZDEMO',
          object_name: 'Z_DEMO',
          source_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'DDL', object_name: 'ZI_DEMO', part: 'versions' },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
          ddl_source: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'METADATA_EXTENSION',
          object_name: 'ZC_DEMO',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'METADATA_EXTENSION',
          object_name: 'ZC_DEMO',
          source_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
          source_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'SERVICE_DEFINITION',
          object_name: 'ZUI_DEMO',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'SERVICE_DEFINITION',
          object_name: 'ZUI_DEMO',
          source_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          ddl_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'update',
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
          ddl_code: '<the whole source of the earlier version>',
          lock_handle: '<lock_handle>',
        },
      },
      ...compactVersions([
        'class',
        'interface',
        'program',
        'include',
        'function_module',
        'ddl',
        'metadata_extension',
        'behavior_definition',
        'service_definition',
        'table',
        'structure',
      ]),
      {
        tool: 'HandlerWrite',
        args: { action: 'lock', object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'activate',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
        },
      },
      ACTIVATION_RESULT,
      ...COMPACT_TRANSPORT,
    ],
  },
  {
    name: 'delete-objects',
    title: 'Delete objects',
    group: 'development',
    task: 'Delete objects nobody needs any more, by a script, the users among them before what they use, and say what SAP refused to delete and why. It covers programs and includes on premise; classes, interfaces, function groups, function modules, message classes, domains, data elements, structures, tables, table types, CDS views, metadata extensions, behavior definitions and their classes, service definitions, service bindings and packages. What still has users outside the list is named and left, as far as the tools find them: a use by a name put together at run time, or kept in a table, is not found.',
    also: { core: 'The includes of function groups are deleted too.' },
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'objects',
        description:
          'What to delete: the objects by type and name, or the package they are in.',
        required: true,
      },
      {
        name: 'transport',
        description:
          'The request that records the deletions; a local object needs none.',
        required: false,
      },
    ],
    onlyWith: {
      core: [
        'DeleteBehaviorDefinition',
        'DeleteBehaviorImplementation',
        'DeleteClass',
        'DeleteDataElement',
        'DeleteDdl',
        'DeleteDomain',
        'DeleteFunctionGroup',
        'DeleteFunctionInclude',
        'DeleteFunctionModule',
        'DeleteInclude',
        'DeleteInterface',
        'DeleteMessageClass',
        'DeleteMetadataExtension',
        'DeletePackage',
        'DeleteProgram',
        'DeleteServiceBinding',
        'DeleteServiceDefinition',
        'DeleteStructure',
        'DeleteTable',
        'DeleteTableType',
      ],
      compact: ['HandlerWrite.delete'],
    },
    core: [
      { tool: 'SearchObject', args: { object_name: 'ZDEMO*' }, inScript: true },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
        inScript: true,
      },
      { tool: 'DeleteClass', args: { class_name: 'ZCL_DEMO' }, inScript: true },
      {
        tool: 'DeleteInterface',
        args: { interface_name: 'ZIF_DEMO' },
        inScript: true,
      },
      {
        tool: 'DeleteProgram',
        args: { program_name: 'ZDEMO' },
        inScript: true,
        system: 'onprem',
      },
      {
        tool: 'DeleteInclude',
        args: { include_name: 'ZDEMO_F01' },
        inScript: true,
        system: 'onprem',
      },
      {
        tool: 'DeleteFunctionGroup',
        args: { function_group_name: 'ZDEMO' },
        inScript: true,
      },
      {
        tool: 'DeleteFunctionModule',
        args: { function_group_name: 'ZDEMO', function_module_name: 'Z_DEMO' },
        inScript: true,
      },
      {
        tool: 'DeleteFunctionInclude',
        args: { function_group_name: 'ZDEMO', include_name: 'LZDEMOF01' },
        inScript: true,
      },
      {
        tool: 'DeleteMessageClass',
        args: { message_class_name: 'ZDEMO' },
        inScript: true,
      },
      {
        tool: 'DeleteDomain',
        args: { domain_name: 'ZDEMO_DOM' },
        inScript: true,
      },
      {
        tool: 'DeleteDataElement',
        args: { data_element_name: 'ZDEMO_DTEL' },
        inScript: true,
      },
      {
        tool: 'DeleteStructure',
        args: { structure_name: 'ZDEMO_S' },
        inScript: true,
      },
      {
        tool: 'DeleteTable',
        args: { table_name: 'ZDEMO_TAB' },
        inScript: true,
      },
      {
        tool: 'DeleteTableType',
        args: { table_type_name: 'ZDEMO_TT' },
        inScript: true,
      },
      { tool: 'DeleteDdl', args: { ddl_name: 'ZI_DEMO' }, inScript: true },
      {
        tool: 'DeleteMetadataExtension',
        args: { metadata_extension_name: 'ZC_DEMO' },
        inScript: true,
      },
      {
        tool: 'DeleteBehaviorDefinition',
        args: { behavior_definition_name: 'ZI_DEMO' },
        inScript: true,
      },
      {
        tool: 'DeleteBehaviorImplementation',
        args: { behavior_implementation_name: 'ZBP_I_DEMO' },
        inScript: true,
      },
      {
        tool: 'DeleteServiceDefinition',
        args: { service_definition_name: 'ZUI_DEMO' },
        inScript: true,
      },
      {
        tool: 'DeleteServiceBinding',
        args: { service_binding_name: 'ZUI_DEMO_O4' },
        inScript: true,
      },
      {
        tool: 'DeletePackage',
        args: { package_name: 'ZDEMO' },
        inScript: true,
      },
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: { action: 'search_object', query: 'ZDEMO*' },
        inScript: true,
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
        inScript: true,
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'delete_check',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
        },
        inScript: true,
      },
      {
        tool: 'HandlerWrite',
        args: {
          action: 'delete',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
        },
        inScript: true,
      },
    ],
  },
  {
    name: 'use-abapgit',
    title: 'Work with abapGit',
    group: 'development',
    task: 'Work with the abapGit repositories of a system, by a script: list the linked ones, look at a remote repository and link a package to it, pull its objects, see what changed here and there and push what you choose as a commit, switch to another branch or create it, on premise only, and end a link, which keeps the objects.',
    arguments: [
      {
        name: 'request',
        description:
          'What to do: link, pull, push, switch the branch or end the link, and what for.',
        required: true,
      },
      {
        name: 'package',
        description: 'The package the repository is linked to.',
        required: false,
      },
      {
        name: 'repository',
        description:
          'The HTTPS address of the remote repository, for a new link.',
        required: false,
      },
      {
        name: 'branch',
        description:
          'The branch; without it, the one the repository is linked on.',
        required: false,
      },
    ],
    onlyWith: {
      core: [
        'LinkAbapGitRepo',
        'PullAbapGitRepo',
        'PushAbapGitRepo',
        'SwitchAbapGitBranch',
        'UnlinkAbapGitRepo',
      ],
      compact: [
        'HandlerAbapGit.link',
        'HandlerAbapGit.pull',
        'HandlerAbapGit.push',
        'HandlerAbapGit.switch_branch',
        'HandlerAbapGit.unlink',
      ],
    },
    core: [
      { tool: 'ListAbapGitRepos', args: {}, inScript: true },
      {
        tool: 'CheckAbapGitExternalRepo',
        args: { url: 'https://git.example.com/demo.git' },
        inScript: true,
      },
      {
        tool: 'LinkAbapGitRepo',
        args: {
          package_name: 'ZDEMO',
          url: 'https://git.example.com/demo.git',
          branch: 'refs/heads/main',
        },
        inScript: true,
      },
      {
        tool: 'CheckAbapGitRepo',
        args: { repository_key: '<repository key>' },
        inScript: true,
      },
      {
        tool: 'PullAbapGitRepo',
        args: { repository_key: '<repository key>' },
        inScript: true,
      },
      {
        tool: 'GetAbapGitStaging',
        args: { repository_key: '<repository key>', detail: 'medium' },
        inScript: true,
      },
      {
        tool: 'GetAbapGitFile',
        args: {
          repository_key: '<repository key>',
          filename: '<file name>',
          version: 'remote',
        },
        inScript: true,
      },
      {
        tool: 'PushAbapGitRepo',
        args: {
          repository_key: '<repository key>',
          objects: [
            {
              wbkey: '<wbkey>',
              version: '<version>',
              uri: '<uri>',
              type: '<type>',
              name: '<name>',
              package_name: 'ZDEMO',
              files: [
                {
                  name: '<file name>',
                  path: '<path>',
                  local_state: '<local state>',
                  remote_state: '<remote state>',
                },
              ],
            },
          ],
          comment: 'Demo change',
          author: { name: '<name>', email: '<e-mail address>' },
          committer: { name: '<name>', email: '<e-mail address>' },
        },
        inScript: true,
      },
      {
        tool: 'SwitchAbapGitBranch',
        args: {
          repository_key: '<repository key>',
          branch: 'refs/heads/feature',
          create: true,
        },
        inScript: true,
        system: 'onprem',
      },
      {
        tool: 'UnlinkAbapGitRepo',
        args: { repository_key: '<repository key>' },
        inScript: true,
      },
    ],
    compact: [
      { tool: 'HandlerAbapGit', args: { action: 'repos' }, inScript: true },
      {
        tool: 'HandlerAbapGit',
        args: {
          action: 'external_repo',
          url: 'https://git.example.com/demo.git',
        },
        inScript: true,
      },
      {
        tool: 'HandlerAbapGit',
        args: {
          action: 'link',
          package_name: 'ZDEMO',
          url: 'https://git.example.com/demo.git',
          branch: 'refs/heads/main',
        },
        inScript: true,
      },
      {
        tool: 'HandlerAbapGit',
        args: { action: 'checks', repository_key: '<repository key>' },
        inScript: true,
      },
      {
        tool: 'HandlerAbapGit',
        args: { action: 'pull', repository_key: '<repository key>' },
        inScript: true,
      },
      {
        tool: 'HandlerAbapGit',
        args: {
          action: 'staging',
          repository_key: '<repository key>',
          detail: 'medium',
        },
        inScript: true,
      },
      {
        tool: 'HandlerAbapGit',
        args: {
          action: 'file',
          repository_key: '<repository key>',
          filename: '<file name>',
          version: 'remote',
        },
        inScript: true,
      },
      {
        tool: 'HandlerAbapGit',
        args: {
          action: 'push',
          repository_key: '<repository key>',
          objects: [
            {
              wbkey: '<wbkey>',
              version: '<version>',
              uri: '<uri>',
              type: '<type>',
              name: '<name>',
              package_name: 'ZDEMO',
              files: [
                {
                  name: '<file name>',
                  path: '<path>',
                  local_state: '<local state>',
                  remote_state: '<remote state>',
                },
              ],
            },
          ],
          comment: 'Demo change',
          author: { name: '<name>', email: '<e-mail address>' },
          committer: { name: '<name>', email: '<e-mail address>' },
        },
        inScript: true,
      },
      {
        tool: 'HandlerAbapGit',
        args: {
          action: 'switch_branch',
          repository_key: '<repository key>',
          branch: 'refs/heads/feature',
          create: true,
        },
        inScript: true,
        system: 'onprem',
      },
      {
        tool: 'HandlerAbapGit',
        args: { action: 'unlink', repository_key: '<repository key>' },
        inScript: true,
      },
    ],
  },
];
