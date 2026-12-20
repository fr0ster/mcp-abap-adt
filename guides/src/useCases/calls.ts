/**
 * Calls more than one group's use cases make: the debugger beside a run, and
 * the errors a run left.
 */
import type { TableMainOf } from '@mcp-abap-adt/lib/compact-shared';
import type { UseCaseCall } from './types.js';

/** A class's main type, as a breakpoint, a test run and a transport entry name it. */
export const CLASS_MAIN: TableMainOf<'CLAS/OC'> = 'CLAS';

/** The debugger beside a run of what was written: a stop, the stack, the values, a step, the end. */
export const CORE_DEBUG: readonly UseCaseCall[] = [
  {
    tool: 'DebugStartListener',
    args: {
      breakpoints: [
        { object_type: CLASS_MAIN, object_name: 'ZCL_DEMO', line: 25 },
      ],
    },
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
  { tool: 'DebugStop', args: { state_handle: '<state_handle>' } },
];
export const COMPACT_DEBUG: readonly UseCaseCall[] = [
  {
    tool: 'HandlerDebugBreakpoints',
    args: {
      kind: 'abap',
      operation: 'setBreakpoints',
      breakpoints: [
        { object_type: CLASS_MAIN, object_name: 'ZCL_DEMO', line: 25 },
      ],
    },
  },
  {
    tool: 'HandlerDebugSession',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      operation: 'listen',
      hold_seconds: 60,
    },
  },
  {
    tool: 'HandlerDebugSession',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      operation: 'attach',
      debuggee_id: '<debuggee_id>',
    },
  },
  {
    tool: 'HandlerDebugSession',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      operation: 'setDebuggerSettings',
      settings: { update_debugging: true },
    },
    when: 'the code to stop in runs in an update task or is a system program',
  },
  {
    tool: 'HandlerDebugMaintain',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      operation: 'getStack',
    },
  },
  {
    tool: 'HandlerDebugMaintain',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      operation: 'getVariables',
      names: ['LV_TOTAL'],
    },
  },
  {
    tool: 'HandlerDebugStep',
    args: {
      state_handle: '<state_handle>',
      kind: 'abap',
      operation: 'stepOver',
    },
  },
  {
    tool: 'HandlerDebugSession',
    args: { state_handle: '<state_handle>', kind: 'abap', operation: 'end' },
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
  { tool: 'HandlerDumpList', args: { feed_type: 'dumps', user: 'DEVELOPER' } },
  {
    tool: 'HandlerDumpView',
    args: { dump_id: '<dump_id from the list>', view: 'formatted' },
  },
];
