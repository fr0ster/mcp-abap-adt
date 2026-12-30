/**
 * Calls more than one group's use cases make: the debugger beside a run, the
 * errors a run left, several reads in one request, a list of names
 * described at once, and the versions of an object.
 */
import {
  type TableMainOf,
  VERSIONED_KINDS,
} from '@mcp-abap-adt/lib/compact-shared';
import type { UseCaseCall } from './types.js';

/** A class's main type, as a breakpoint, a test run and a transport entry name it. */
export const CLASS_MAIN: TableMainOf<'CLAS/OC'> = 'CLAS';
/** A CDS view's, as a test run names it. */
export const VIEW_MAIN: TableMainOf<'DDLS/DF'> = 'DDLS';

/** The debugger beside a run of what was written: a stop, the stack, the values, a step, several of these in one request, the end. */
export const CORE_DEBUG: readonly UseCaseCall[] = [
  {
    tool: 'DebugStartListener',
    args: {
      breakpoints: [
        { object_type: CLASS_MAIN, object_name: 'ZCL_DEMO', line: 25 },
      ],
    },
  },
  {
    tool: 'DebugTakeOverListener',
    args: {
      breakpoints: [
        { object_type: CLASS_MAIN, object_name: 'ZCL_DEMO', line: 25 },
      ],
    },
    when: 'another debugger already listens for the same user',
  },
  { tool: 'DebugWait', args: { state_handle: '<state_handle>' } },
  { tool: 'DebugGetStack', args: { state_handle: '<state_handle>' } },
  {
    tool: 'DebugGetVariables',
    args: { state_handle: '<state_handle>', names: ['LV_TOTAL'] },
  },
  {
    tool: 'DebugStep',
    args: { state_handle: '<state_handle>', action: 'over' },
  },
  {
    tool: 'DebugStepToLine',
    args: {
      state_handle: '<state_handle>',
      mode: 'run',
      object_type: CLASS_MAIN,
      object_name: 'ZCL_DEMO',
      line: 40,
    },
  },
  {
    tool: 'DebugListBreakpoints',
    args: { state_handle: '<state_handle>' },
  },
  {
    tool: 'DebugSetSettings',
    args: { state_handle: '<state_handle>', update_debugging: true },
    when: 'the code to stop in runs in an update task or is a system program',
  },
  { tool: 'DebugBatchBegin', args: {}, beside: true },
  { tool: 'DebugBatchEnd', args: {}, beside: true },
  { tool: 'DebugBatchAnswers', args: { numbers: [1, 2] }, beside: true },
  { tool: 'DebugStop', args: { state_handle: '<state_handle>' } },
];
export const COMPACT_DEBUG: readonly UseCaseCall[] = [
  {
    tool: 'HandlerDebug',
    args: {
      kind: 'abap',
      action: 'set_breakpoints',
      breakpoints: [
        { object_type: 'CLASS', object_name: 'ZCL_DEMO', line: 25 },
      ],
    },
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      action: 'listen',
      hold_seconds: 60,
    },
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      action: 'attach',
      debuggee_id: '<debuggee_id>',
    },
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      action: 'set_debugger_settings',
      settings: { update_debugging: true },
    },
    when: 'the code to stop in runs in an update task or is a system program',
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      action: 'get_stack',
    },
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      action: 'get_variables',
      names: ['LV_TOTAL'],
    },
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      action: 'step_over',
    },
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      action: 'step_run_to_line',
      object_type: 'CLASS',
      object_name: 'ZCL_DEMO',
      line: 40,
    },
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      action: 'list_breakpoints',
    },
  },
  {
    tool: 'HandlerDebug',
    args: { state_handle: '<state_handle>', action: 'batch_begin' },
    beside: true,
  },
  {
    tool: 'HandlerDebug',
    args: { state_handle: '<state_handle>', action: 'batch_end' },
    beside: true,
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      action: 'batch_answers',
      numbers: [1, 2],
    },
    beside: true,
  },
  {
    tool: 'HandlerDebug',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      action: 'terminate_debugger',
    },
    when: 'the debugger is given up while the program is stopped',
  },
  {
    tool: 'HandlerDebug',
    args: { state_handle: '<state_handle>', kind: 'abap', action: 'end' },
  },
];

/** The errors a run left: the list, and one dump. */
export const CORE_DUMPS: readonly UseCaseCall[] = [
  {
    tool: 'RuntimeListFeeds',
    args: { feed_type: 'dumps', user: 'DEVELOPER' },
  },
  {
    tool: 'RuntimeGetDumpById',
    args: { dump_id: '<dump_id from the list>', view: 'formatted' },
  },
];
export const COMPACT_DUMPS: readonly UseCaseCall[] = [
  {
    tool: 'HandlerFeed',
    args: { action: 'list', feed_type: 'dumps', user: 'DEVELOPER' },
  },
  {
    tool: 'HandlerFeed',
    args: {
      action: 'view',
      link: '<dump_id from the list>',
      dump_view: 'formatted',
    },
  },
];

/** Several reads sent in one request. */
export const CORE_BATCH_READ: readonly UseCaseCall[] = [
  { tool: 'CreateReadEnvelope', args: {}, beside: true },
  {
    tool: 'ExecuteReadEnvelope',
    args: { envelope_handle: '<envelope_handle>' },
    beside: true,
  },
];
export const COMPACT_BATCH_READ: readonly UseCaseCall[] = [
  { tool: 'HandlerBatch', args: { action: 'begin' }, beside: true },
  { tool: 'HandlerBatch', args: { action: 'end' }, beside: true },
  {
    tool: 'HandlerBatch',
    args: { action: 'answers', numbers: [1, 2] },
    beside: true,
  },
];

/** The objects of a list of names, each described: it helps where one looks, and is no goal alone. */
export const CORE_DESCRIBE: UseCaseCall = {
  tool: 'DescribeByList',
  args: { objects: [{ name: 'ZCL_DEMO', type: 'class' }, { name: 'ZDEMO' }] },
  beside: true,
};
export const COMPACT_DESCRIBE: UseCaseCall = {
  tool: 'HandlerSearch',
  args: {
    action: 'describe',
    objects: [
      { object_name: 'ZCL_DEMO', object_type: 'class' },
      { object_name: 'ZDEMO' },
    ],
  },
  beside: true,
};

/** What a statement or an addition means; like a list of names, no goal alone. */
export const CORE_KEYWORD: UseCaseCall = {
  tool: 'GetAbapKeywordDocumentation',
  args: { query: 'READ TABLE' },
  beside: true,
};
export const COMPACT_KEYWORD: UseCaseCall = {
  tool: 'HandlerSearch',
  args: { action: 'keyword_documentation', query: 'READ TABLE' },
  beside: true,
};

/** A kind of object that keeps versions, as compact names it. */
type VersionedKind = (typeof VERSIONED_KINDS.onprem)[number];

/** An object of each kind that keeps versions. */
const VERSIONED: Readonly<Record<VersionedKind, string>> = {
  class: 'ZCL_DEMO',
  interface: 'ZIF_DEMO',
  program: 'ZDEMO',
  include: 'ZDEMO_F01',
  function_group: 'ZDEMO',
  function_module: 'ZDEMO|Z_DEMO',
  type_group: 'ZDEMO',
  ddl: 'ZI_DEMO',
  access_control: 'ZI_DEMO',
  metadata_extension: 'ZI_DEMO',
  behavior_definition: 'ZI_DEMO',
  service_definition: 'ZUI_DEMO',
  service_binding: 'ZUI_DEMO_O4',
  table: 'ZDEMO_TAB',
  structure: 'ZDEMO_S',
  table_type: 'ZDEMO_TT',
  data_element: 'ZDEMO_DTEL',
  domain: 'ZDEMO_DOM',
  enhancement: 'ZDEMO_ENH',
  transformation: 'ZDEMO_ST',
  check_variant: 'ZDEMO_CHECKS',
};

/** The kinds that keep versions on cloud too. */
const VERSIONED_ON_CLOUD: ReadonlySet<string> = new Set(VERSIONED_KINDS.cloud);

/**
 * The versions of an object of every kind that keeps them, `but` those the
 * use case names itself: core's one tool takes them all, compact is granted
 * each by its kind.
 */
export const compactVersions = (
  but: readonly VersionedKind[] = [],
): readonly UseCaseCall[] =>
  VERSIONED_KINDS.onprem
    .filter((kind) => !but.includes(kind))
    .map((kind) => ({
      tool: 'HandlerRead',
      args: {
        object_type:
          kind === 'enhancement'
            ? 'ENHANCEMENT_IMPLEMENTATION'
            : kind.toUpperCase(),
        // One name: a function module alone, its group the holder.
        ...(kind === 'function_module'
          ? { object_name: 'Z_DEMO', parent_name: 'ZDEMO' }
          : { object_name: VERSIONED[kind] }),
        part: 'versions',
      },
      ...(VERSIONED_ON_CLOUD.has(kind) ? {} : { system: 'onprem' }),
    }));
