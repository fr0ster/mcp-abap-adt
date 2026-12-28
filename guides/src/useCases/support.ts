/**
 * The use cases of `support`: classes of tasks of somebody who finds out why
 * something fails or behaves as it does. They change no development object;
 * changing a variable of a stopped program and ending it belong here alone.
 * A name in an argument is an example; a value in angle brackets comes from
 * an earlier answer.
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
} from './calls.js';
import type { DescribedArgument, UseCase, UseCaseCall } from './types.js';

/** What the user wants to know, where the task alone is a goal already. */
const PURPOSE: DescribedArgument = {
  name: 'purpose',
  description:
    'What you want to know, in your own words. Not given, the whole task is answered.',
  required: false,
};

/** The code a fault leads to: found, outlined, and read by its part or whole, several objects at once. */
const CORE_CODE: readonly UseCaseCall[] = [
  { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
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
  { tool: 'GetClass', args: { class_name: 'ZCL_DEMO' } },
  { tool: 'GetLocalDefinitions', args: { class_name: 'ZCL_DEMO' } },
  { tool: 'GetLocalTypes', args: { class_name: 'ZCL_DEMO' } },
  { tool: 'GetLocalMacros', args: { class_name: 'ZCL_DEMO' } },
  { tool: 'GetLocalTestClass', args: { class_name: 'ZCL_DEMO' } },
  { tool: 'GetInterface', args: { interface_name: 'ZIF_DEMO' } },
  { tool: 'GetPackageTree', args: { package_name: 'ZDEMO' } },
  CORE_KEYWORD,
  CORE_DESCRIBE,
  ...CORE_BATCH_READ,
];
const COMPACT_CODE: readonly UseCaseCall[] = [
  {
    tool: 'HandlerSearch',
    args: { action: 'search_object', query: 'ZDEMO*' },
  },
  {
    tool: 'HandlerRead',
    args: {
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      part: 'elements',
      list: 'METHODS',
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
      include: 'definitions',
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
    tool: 'HandlerRead',
    args: { object_type: 'CLASS', object_name: 'ZCL_DEMO', include: 'macros' },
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
    tool: 'HandlerRead',
    args: { object_type: 'CLASS_TEXT_ELEMENTS', object_name: 'ZCL_DEMO' },
  },
  {
    tool: 'HandlerRead',
    args: { object_type: 'INTERFACE', object_name: 'ZIF_DEMO' },
  },
  {
    tool: 'HandlerSearch',
    args: { action: 'package_tree', package_name: 'ZDEMO' },
  },
  COMPACT_KEYWORD,
  COMPACT_DESCRIBE,
  ...COMPACT_BATCH_READ,
];

/** The same for a report and a function module. */
const CORE_PROGRAM_CODE: readonly UseCaseCall[] = [
  { tool: 'GetProgram', args: { program_name: 'ZDEMO' } },
  { tool: 'GetInclude', args: { include_name: 'ZDEMO_F01' } },
  { tool: 'GetMainPrograms', args: { include_name: 'ZDEMO_F01' } },
  {
    tool: 'GetTextElements',
    args: { object_kind: 'program', object_name: 'ZDEMO' },
  },
  { tool: 'GetFunctionGroup', args: { function_group_name: 'ZDEMO' } },
  {
    tool: 'GetFunctionModule',
    args: { function_module_name: 'Z_DEMO' },
  },
  {
    tool: 'GetFunctionInclude',
    args: { function_group_name: 'ZDEMO', include_name: 'LZDEMOTOP' },
  },
];
const COMPACT_PROGRAM_CODE: readonly UseCaseCall[] = [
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
    tool: 'HandlerRead',
    args: { object_type: 'PROGRAM', object_name: 'ZDEMO' },
  },
  {
    tool: 'HandlerRead',
    args: { object_type: 'INCLUDE', object_name: 'ZDEMO_F01' },
  },
  {
    tool: 'HandlerRead',
    args: { object_type: 'PROGRAM_TEXT_ELEMENTS', object_name: 'ZDEMO' },
  },
  {
    tool: 'HandlerRead',
    args: { object_type: 'FUNCTION_GROUP', object_name: 'ZDEMO' },
  },
  {
    tool: 'HandlerRead',
    args: {
      object_type: 'FUNCTION_GROUP_TEXT_ELEMENTS',
      object_name: 'ZDEMO',
    },
  },
  {
    tool: 'HandlerRead',
    args: {
      object_type: 'FUNCTION_GROUP',
      object_name: 'ZDEMO',
      part: 'outline',
      outline_view: 'index',
    },
  },
  {
    tool: 'HandlerRead',
    args: {
      object_type: 'FUNCTION_MODULE',
      object_name: 'Z_DEMO',
      parent_name: 'ZDEMO',
      part: 'elements',
      read: 'FUNCTION_MODULE_BODY',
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
];

/** The dictionary types a value or a parameter in that code has. */
const CORE_TYPES: readonly UseCaseCall[] = [
  { tool: 'GetTable', args: { table_name: 'ZDEMO_TAB' } },
  { tool: 'GetStructure', args: { structure_name: 'ZDEMO_S' } },
  { tool: 'GetTableType', args: { table_type_name: 'ZDEMO_TT' } },
  { tool: 'GetDataElement', args: { data_element_name: 'ZDEMO_DTEL' } },
  { tool: 'GetDomain', args: { domain_name: 'ZDEMO_DOM' } },
  { tool: 'GetTypeGroup', args: { type_group_name: 'ZDEMO' } },
];
const COMPACT_TYPES: readonly UseCaseCall[] = [
  {
    tool: 'HandlerRead',
    args: { object_type: 'STRUCTURE', object_name: 'ZDEMO_S' },
  },
  {
    tool: 'HandlerRead',
    args: { object_type: 'TABLE_TYPE', object_name: 'ZDEMO_TT' },
  },
  {
    tool: 'HandlerRead',
    args: { object_type: 'DATA_ELEMENT', object_name: 'ZDEMO_DTEL' },
  },
  {
    tool: 'HandlerRead',
    args: { object_type: 'DOMAIN', object_name: 'ZDEMO_DOM' },
  },
  {
    tool: 'HandlerRead',
    args: { object_type: 'TYPE_GROUP', object_name: 'ZDEMO' },
  },
];

/** A transaction's program, on premise where table data may be read. */
const CORE_TRANSACTION: readonly UseCaseCall[] = [
  { tool: 'GetTransaction', args: { transaction_name: 'ZDEMO' } },
  {
    tool: 'GetSqlQuery',
    args: {
      sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
      row_number: 1,
    },
    when: 'a transaction, where table data may be read',
    system: 'onprem',
  },
];
const COMPACT_TRANSACTION: readonly UseCaseCall[] = [
  {
    tool: 'HandlerRead',
    args: {
      object_type: 'TRANSACTION',
      object_name: 'ZDEMO',
      part: 'metadata',
    },
  },
  {
    tool: 'HandlerGetData',
    args: {
      sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
      max_rows: 1,
    },
    when: 'a transaction, where table data may be read',
    system: 'onprem',
  },
];

/** What changed lately in the code that fails, and what a transport brought. */
const CORE_CHANGES: readonly UseCaseCall[] = [
  {
    tool: 'GetObjectVersions',
    args: { object_type: 'class', object_name: 'ZCL_DEMO' },
  },
  {
    tool: 'GetObjectVersionDiff',
    args: {
      object_type: 'class',
      content_uri_from: '<content_uri of the older version>',
      content_uri_to: '<content_uri of the newer version>',
    },
  },
  {
    tool: 'GetObjectVersionSource',
    args: {
      object_type: 'class',
      content_uri: '<content_uri from the list>',
    },
  },
  {
    tool: 'ReadTransportObjects',
    args: { transport_number: 'DEVK900002' },
  },
];
const COMPACT_CHANGES: readonly UseCaseCall[] = [
  ...compactVersions(),
  {
    tool: 'HandlerRead',
    args: { object_type: 'TRANSPORT', object_name: 'DEVK900002' },
  },
];

/** The stop moved to a caller's variables. */
const CORE_FRAME: UseCaseCall = {
  tool: 'DebugSetStackPosition',
  args: { state_handle: '<state_handle>', position: 1 },
};
const COMPACT_FRAME: UseCaseCall = {
  tool: 'HandlerDebug',
  args: {
    state_handle: '<state_handle>',
    kind: 'abap',
    action: 'set_stack_position',
    position: 1,
  },
};

/** The code outside an object that runs inside it, and the source of one. */
const CORE_ENHANCEMENTS: readonly UseCaseCall[] = [
  {
    tool: 'GetEnhancements',
    args: { object_type: 'class', object_name: 'ZCL_DEMO' },
  },
  {
    tool: 'GetEnhancementImpl',
    args: { enhancement_spot: 'enhoxhh', enhancement_name: 'ZDEMO_ENH' },
    when: 'a source code plug-in',
    system: 'onprem',
  },
];
/** On compact part `enhancements` of a program's, an include's or a class's read lists them. */
const COMPACT_ENHANCEMENT: UseCaseCall = {
  tool: 'HandlerRead',
  args: {
    object_type: 'ENHANCEMENT_IMPLEMENTATION',
    object_name: 'ZDEMO_ENH',
  },
  when: 'a source code plug-in',
  system: 'onprem',
};

export const SUPPORT_USE_CASES: readonly UseCase[] = [
  {
    name: 'analyze-dump',
    title: 'Analyze a short dump',
    group: 'support',
    task: 'Find out why a program ended with a short dump: the runtime error or exception, the line it happened at, the calls that led there and the values that caused it, and what would prevent it. The formatted view of a dump holds the error, the call stack and the source around the line; what else the cause may lie in is read in the system: the code of the line and of its callers, the enhancements inside it, the versions of these objects. What the dump and the code do not show, the debugger does when the same run is repeated.',
    arguments: [
      {
        name: 'dump',
        description:
          'The dump: its ID, or the user, the program and the time it happened at.',
        required: true,
      },
      PURPOSE,
    ],
    onlyWith: { core: ['RuntimeGetDumpById'], compact: ['HandlerFeed.view'] },
    core: [
      ...CORE_DUMPS,
      {
        tool: 'GetApplicationLog',
        args: { object: 'ZDEMO', date_from: '20260101', language: 'E' },
        when: 'an application log the run wrote (SLG1), on premise where the free-style data preview is served',
        system: 'onprem',
      },
      {
        tool: 'GetProgramVariant',
        args: { program: 'ZDEMO', variant: 'ZJOB' },
        when: 'the variant a job or a run started the program with, on premise where the free-style data preview is served',
        system: 'onprem',
      },
      ...CORE_CODE,
      ...CORE_PROGRAM_CODE,
      ...CORE_ENHANCEMENTS,
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      ...CORE_TYPES,
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZCL_DEMO', object_type: 'class' },
      },
      ...CORE_CHANGES,
      ...CORE_DEBUG,
      CORE_FRAME,
    ],
    compact: [
      ...COMPACT_DUMPS,
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'APPLICATION_LOG',
          log_object: 'ZDEMO',
          log_date_from: '20260101',
          log_language: 'E',
        },
        when: 'an application log the run wrote (SLG1), on premise where the free-style data preview is served',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM_VARIANT',
          object_name: 'ZJOB',
          parent_name: 'ZDEMO',
        },
        when: 'the variant a job or a run started the program with, on premise where the free-style data preview is served',
        system: 'onprem',
      },
      ...COMPACT_CODE,
      ...COMPACT_PROGRAM_CODE,
      COMPACT_ENHANCEMENT,
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          part: 'fields',
        },
      },
      ...COMPACT_TYPES,
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
      ...COMPACT_CHANGES,
      ...COMPACT_DEBUG,
      COMPACT_FRAME,
    ],
  },
  {
    name: 'analyze-execution',
    title: 'Analyze how a program runs',
    group: 'support',
    task: 'Find out what a program does while it runs: why its result is wrong, where a value comes from and when it changes, why it is slow, why its memory grows, or what an AMDP method does in the database. The debugger shows the values of a run, by breakpoints, watchpoints, the stack, the variables and steps; where the user agrees, a variable is changed to try another way or the program is ended. A trace shows, where a debugger cannot be used too, what was called, in which order and how long it took, with the database accesses, and no values. A class that implements if_oo_adt_classrun is run, on premise also a report, without selection values, and either is traced when asked; of other code a trace already recorded is read, or the user starts it while the debugger listens. Memory and AMDP methods are examined by a script.',
    also: {
      compact:
        'A memory snapshot is made, and its content is read in SAP GUI or the development environment.',
    },
    arguments: [
      {
        name: 'purpose',
        description:
          'What you want to know, in your own words: why the total is wrong, when the status changes, why the run takes so long.',
        required: true,
      },
      {
        name: 'object',
        description:
          'What runs, by its type and name: a report, a class, a transaction, a function module or a service, and how it is started.',
        required: false,
      },
    ],
    onlyWith: {
      core: [
        'DebugStartListener',
        'RuntimeAnalyzeProfilerTrace',
        'RuntimeGetProfilerTraceData',
        'MemorySnapshotGet',
        'AmdpDebugStart',
      ],
      compact: ['HandlerDebug', 'HandlerRead.RUNTIME_PROFILE'],
    },
    core: [
      ...CORE_TRANSACTION,
      ...CORE_CODE,
      ...CORE_PROGRAM_CODE,
      {
        tool: 'SearchSource',
        args: { query: 'lv_total', packages: ['ZDEMO'] },
      },
      ...CORE_ENHANCEMENTS,
      { tool: 'GetDdicFields', args: { object_name: 'ZDEMO_TAB' } },
      ...CORE_TYPES,
      {
        tool: 'RuntimeCreateProfilerTraceParameters',
        args: { description: 'Demo trace', sql_trace: true },
      },
      {
        tool: 'RuntimeRunClass',
        args: { class_name: 'ZCL_DEMO', profile: true },
      },
      {
        tool: 'RuntimeRunProgram',
        args: { program_name: 'ZDEMO', profile: true },
        system: 'onprem',
      },
      { tool: 'RuntimeListProfilerTraceFiles', args: {} },
      {
        tool: 'RuntimeAnalyzeProfilerTrace',
        args: {
          trace_id_or_uri: '<trace id from the list>',
          view: 'hitlist',
          top: 20,
        },
      },
      {
        tool: 'RuntimeGetProfilerTraceData',
        args: {
          trace_id_or_uri: '<trace id from the list>',
          view: 'statements',
        },
      },
      ...CORE_DEBUG,
      {
        tool: 'DebugSetBreakpoints',
        args: {
          state_handle: '<state_handle>',
          breakpoints: [
            {
              object_type: CLASS_MAIN,
              object_name: 'ZCL_DEMO',
              line: 40,
              condition: 'LV_TOTAL < 0',
            },
          ],
        },
      },
      CORE_FRAME,
      {
        tool: 'DebugCreateWatchpoint',
        args: { state_handle: '<state_handle>', name: 'LV_TOTAL' },
      },
      {
        tool: 'DebugSetVariable',
        args: { state_handle: '<state_handle>', name: 'LV_TOTAL', value: '0' },
        when: 'the user agrees to change the running program',
      },
      {
        tool: 'DebugTerminate',
        args: { state_handle: '<state_handle>' },
        when: 'the user agrees to end the running program',
      },
      {
        tool: 'DebugGetMemorySizes',
        args: { state_handle: '<state_handle>' },
        inScript: true,
        when: 'memory',
      },
      {
        tool: 'DebugCreateMemorySnapshot',
        args: { state_handle: '<state_handle>' },
        inScript: true,
        when: 'memory',
      },
      {
        tool: 'MemorySnapshotList',
        args: { user: 'DEVELOPER' },
        inScript: true,
        when: 'memory',
      },
      {
        tool: 'MemorySnapshotGet',
        args: {
          snapshot_id: '<snapshot id from the list>',
          view: 'ranking',
          max_objects: 20,
        },
        inScript: true,
        when: 'memory',
      },
      {
        tool: 'MemorySnapshotDelta',
        args: {
          from_id: '<id of the first snapshot>',
          to_id: '<id of the second snapshot>',
          view: 'ranking',
          max_objects: 20,
        },
        inScript: true,
        when: 'memory',
      },
      {
        tool: 'AmdpDebugStart',
        args: {
          breakpoints: [{ class_name: 'ZCL_DEMO_AMDP', line: 30 }],
          run: { kind: 'class', name: 'ZCL_DEMO' },
        },
        inScript: true,
        when: 'an AMDP method',
      },
      {
        tool: 'AmdpDebugWait',
        args: { state_handle: '<state_handle>', hold_seconds: 30 },
        inScript: true,
        when: 'an AMDP method',
      },
      {
        tool: 'AmdpDebugGetTable',
        args: {
          state_handle: '<state_handle>',
          variable: 'LT_ITEMS',
          row_number: 20,
        },
        inScript: true,
        when: 'an AMDP method',
      },
      {
        tool: 'AmdpDebugStep',
        args: { state_handle: '<state_handle>', action: 'over' },
        inScript: true,
        when: 'an AMDP method',
      },
      {
        tool: 'AmdpDebugStop',
        args: { state_handle: '<state_handle>' },
        inScript: true,
        when: 'an AMDP method',
      },
    ],
    compact: [
      ...COMPACT_TRANSACTION,
      ...COMPACT_CODE,
      ...COMPACT_PROGRAM_CODE,
      COMPACT_ENHANCEMENT,
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'lv_total',
          packages: ['ZDEMO'],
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
      ...COMPACT_TYPES,
      {
        tool: 'HandlerRun',
        args: {
          action: 'schedule',
          description: 'Demo trace',
          sql_trace: true,
        },
      },
      {
        tool: 'HandlerRun',
        args: {
          action: 'run',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          profiler_id: '<profiler id of the schedule>',
        },
      },
      { tool: 'HandlerRead', args: { object_type: 'RUNTIME_PROFILE' } },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'RUNTIME_PROFILE',
          object_name: '<trace id from the list>',
          part: 'hitlist',
          mode: 'analyze',
          top: 20,
        },
      },
      ...COMPACT_DEBUG,
      COMPACT_FRAME,
      {
        tool: 'HandlerDebug',
        args: {
          state_handle: '<state_handle>',
          kind: 'abap',
          action: 'create_watchpoint',
          variable_name: 'LV_TOTAL',
        },
      },
      {
        tool: 'HandlerDebug',
        args: {
          state_handle: '<state_handle>',
          kind: 'abap',
          action: 'set_variable_value',
          variable_name: 'LV_TOTAL',
          value: '0',
        },
        when: 'the user agrees to change the running program',
      },
      {
        tool: 'HandlerDebug',
        args: {
          state_handle: '<state_handle>',
          kind: 'abap',
          action: 'terminate_debuggee',
        },
        when: 'the user agrees to end the running program',
      },
      {
        tool: 'HandlerDebug',
        args: {
          state_handle: '<state_handle>',
          kind: 'abap',
          action: 'get_memory_sizes',
        },
        inScript: true,
        when: 'memory',
      },
      {
        tool: 'HandlerDebug',
        args: {
          state_handle: '<state_handle>',
          kind: 'abap',
          action: 'create_memory_snapshot',
        },
        inScript: true,
        when: 'memory',
      },
      {
        tool: 'HandlerDebug',
        args: { kind: 'amdp', action: 'start' },
        inScript: true,
        when: 'an AMDP method',
      },
      {
        tool: 'HandlerDebug',
        args: {
          state_handle: '<state_handle>',
          kind: 'amdp',
          action: 'sync_breakpoints',
          breakpoints: [
            { object_type: 'CLASS', object_name: 'ZCL_DEMO_AMDP', line: 30 },
          ],
        },
        inScript: true,
        when: 'an AMDP method',
      },
      {
        tool: 'HandlerDebug',
        args: {
          state_handle: '<state_handle>',
          kind: 'amdp',
          action: 'get_events',
        },
        inScript: true,
        when: 'an AMDP method',
      },
      {
        tool: 'HandlerDebug',
        args: {
          state_handle: '<state_handle>',
          kind: 'amdp',
          action: 'get_data_preview',
          debuggee_id: '<debuggee_id of the break event>',
          variable_name: 'LT_ITEMS',
          row_number: 20,
        },
        inScript: true,
        when: 'an AMDP method',
      },
      {
        tool: 'HandlerDebug',
        args: {
          state_handle: '<state_handle>',
          kind: 'amdp',
          action: 'stop',
        },
        inScript: true,
        when: 'an AMDP method',
      },
    ],
  },
  {
    name: 'analyze-failing-request',
    title: 'Analyze a failing OData or RAP request',
    group: 'support',
    task: 'Find out why a request to an OData service or a RAP application fails or answers wrong: what the Gateway error log and the short dumps say about it, which entity, view, behavior or method it reaches, and the line that refuses it. The service binding, its definition, its views, the behavior and the class behind it are read; what the log and the code do not show, the debugger does when the user sends the request again while it listens for that user. No tool sends the request; only the metadata document of the service is read, for its URL.',
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'service',
        description:
          'The service, its binding or the URL of the request that fails.',
        required: true,
      },
      {
        name: 'error',
        description:
          'What was answered: the message, the HTTP status, the user and the time.',
        required: false,
      },
      PURPOSE,
    ],
    core: [
      {
        tool: 'RuntimeGetGatewayErrorLog',
        args: { user: 'DEVELOPER', max_results: 20 },
      },
      ...CORE_DUMPS,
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
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' } },
      {
        tool: 'GetBehaviorDefinition',
        args: { behavior_definition_name: 'ZI_DEMO' },
      },
      ...CORE_CODE,
      { tool: 'GetDdicFields', args: { object_name: 'ZI_DEMO' } },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZI_DEMO', object_type: 'view' },
      },
      ...CORE_CHANGES,
      ...CORE_DEBUG,
      CORE_FRAME,
    ],
    compact: [
      {
        tool: 'HandlerFeed',
        args: {
          action: 'list',
          feed_type: 'gateway_errors',
          user: 'DEVELOPER',
        },
      },
      {
        tool: 'HandlerFeed',
        args: {
          action: 'view',
          link: '<link from the list>',
          detail: 'full',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'SERVICE_BINDING',
          object_name: 'ZUI_DEMO_O4',
          part: 'urls',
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
        tool: 'HandlerRead',
        args: { object_type: 'DDL', object_name: 'ZI_DEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
        },
      },
      ...COMPACT_CODE,
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZI_DEMO',
          object_type: 'view',
        },
      },
      ...COMPACT_CHANGES,
      ...COMPACT_DEBUG,
      COMPACT_FRAME,
    ],
  },
  {
    name: 'find-message-origin',
    title: 'Find where an error message comes from',
    group: 'support',
    task: 'Find the code that sends a message a user sees, and the condition under which it does: the text in its message class, the places that use its number, found in the source by the number on one line with its class, or by the number alone in a program that names the class in its first statement (the usages of the class are those of every message in it), the check in front of each, and which of them is on the way the user took. A number put together at run time is not found in the source; a breakpoint on the message stops where it is sent, while the user repeats the step. A text with no class and number is searched in the source as it is written.',
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'message',
        description:
          'The message: its class and number, or its text as it is shown.',
        required: true,
      },
      {
        name: 'object',
        description:
          'Where it appears: the transaction, the report, the service or the package to look in.',
        required: false,
      },
      PURPOSE,
    ],
    onlyWith: {
      core: ['SearchSource', 'GetWhereUsed', 'DebugStartListener'],
      compact: [
        'HandlerSearch.search_source',
        'HandlerSearch.where_used',
        'HandlerDebug.listen',
      ],
    },
    core: [
      {
        tool: 'GetMessageClassMessage',
        args: { message_class_name: 'ZDEMO', msgno: '001' },
      },
      { tool: 'GetMessageClass', args: { message_class_name: 'ZDEMO' } },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZDEMO', object_type: 'MSAG/N' },
      },
      {
        tool: 'SearchSource',
        args: { query: '001', query2: 'zdemo', packages: ['ZDEMO'] },
      },
      ...CORE_TRANSACTION,
      ...CORE_CODE,
      ...CORE_PROGRAM_CODE,
      ...CORE_ENHANCEMENTS,
      ...CORE_DEBUG,
      {
        tool: 'DebugSetBreakpoints',
        args: {
          state_handle: '<state_handle>',
          breakpoints: [{ message: { id: 'ZDEMO', number: '001', type: 'E' } }],
        },
      },
      CORE_FRAME,
    ],
    compact: [
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          object_name: '001',
          parent_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'MESSAGE_CLASS', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO',
          object_type: 'MSAG/N',
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: '001',
          query2: 'zdemo',
          packages: ['ZDEMO'],
        },
      },
      ...COMPACT_TRANSACTION,
      ...COMPACT_CODE,
      ...COMPACT_PROGRAM_CODE,
      COMPACT_ENHANCEMENT,
      ...COMPACT_DEBUG.slice(1),
      {
        tool: 'HandlerDebug',
        args: {
          kind: 'abap',
          action: 'set_breakpoints',
          breakpoints: [{ message: { id: 'ZDEMO', number: '001', type: 'E' } }],
        },
      },
      COMPACT_FRAME,
    ],
  },
  {
    name: 'find-missing-authorization',
    title: 'Find the authorization a user is missing',
    group: 'support',
    task: 'Find out which authorization a user is refused for: the check in the code that fails, its authorization object, the fields and the values asked for, and what to ask the administrator for. No tool reads a recorded failed check: where the user has one (transaction SU53, an authorization trace), it is given in `message`. Without it, the checks on the way the user took and their values are found in the code; a breakpoint on the statement AUTHORITY-CHECK stops at each check while the user repeats the step; the variables show the values asked for, and after a step the return code. A CDS view filters rows by its access control and reports no failure; its access control is read as a version from its history, which may be older than the active one. Which roles hold the authorization and which the user has is read on premise where table data may be read. No role is changed.',
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'object',
        description:
          'What the user was refused: the transaction, the report, the service or the function, and the step.',
        required: true,
      },
      {
        name: 'message',
        description:
          'What was shown: the message, or the failed check as transaction SU53 or a trace names it.',
        required: false,
      },
      {
        name: 'user',
        description: 'The SAP user who was refused.',
        required: false,
      },
    ],
    core: [
      { tool: 'GetTransaction', args: { transaction_name: 'ZDEMO' } },
      {
        tool: 'SearchSource',
        args: {
          query: 'AUTHORITY-CHECK',
          objects: [{ object_type: 'PROG/P', object_name: 'ZDEMO' }],
        },
      },
      {
        tool: 'GetWhereUsed',
        args: { object_name: 'ZI_DEMO', object_type: 'view' },
      },
      ...CORE_CODE,
      ...CORE_PROGRAM_CODE,
      { tool: 'GetDdl', args: { ddl_name: 'ZI_DEMO' } },
      {
        tool: 'GetBehaviorDefinition',
        args: { behavior_definition_name: 'ZI_DEMO' },
      },
      {
        tool: 'GetObjectVersions',
        args: { object_type: 'access_control', object_name: 'ZDEMO_ACCESS' },
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'access_control',
          content_uri: '<content_uri from the list>',
        },
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            "SELECT agr_name, field, low, high FROM agr_1251 WHERE object = 'S_TCODE'",
          row_number: 100,
        },
        when: 'the roles, where table data may be read',
        system: 'onprem',
      },
      ...CORE_DUMPS,
      ...CORE_DEBUG,
      {
        tool: 'DebugSetBreakpoints',
        args: {
          state_handle: '<state_handle>',
          breakpoints: [{ statement: 'AUTHORITY-CHECK' }],
        },
      },
    ],
    compact: [
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TRANSACTION',
          object_name: 'ZDEMO',
          part: 'metadata',
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'AUTHORITY-CHECK',
          source_objects: [{ object_adt_type: 'PROG/P', object_name: 'ZDEMO' }],
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZI_DEMO',
          object_type: 'view',
        },
      },
      ...COMPACT_CODE,
      ...COMPACT_PROGRAM_CODE,
      {
        tool: 'HandlerRead',
        args: { object_type: 'DDL', object_name: 'ZI_DEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ACCESS_CONTROL',
          object_name: 'ZDEMO_ACCESS',
          part: 'versions',
        },
      },
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            "SELECT agr_name, field, low, high FROM agr_1251 WHERE object = 'S_TCODE'",
          max_rows: 100,
        },
        when: 'the roles, where table data may be read',
        system: 'onprem',
      },
      ...COMPACT_DUMPS,
      ...COMPACT_DEBUG.slice(1),
      {
        tool: 'HandlerDebug',
        args: {
          kind: 'abap',
          action: 'set_breakpoints',
          breakpoints: [{ statement: 'AUTHORITY-CHECK' }],
        },
      },
    ],
  },
];
