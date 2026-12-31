/**
 * The use cases of `debug`: a run followed with the debugger. Changing a
 * variable of a stopped program and ending it belong here alone. The code is
 * read as far as a place to stop asks for it; what it means is the work of
 * another profile.
 */
import { COMPACT_SOURCE_PART_ADT_TYPES } from '@mcp-abap-adt/lib/compact-shared';
import {
  COMPACT_EXECUTION,
  COMPACT_EXECUTION_SCRIPTS,
  CORE_EXECUTION,
  CORE_EXECUTION_SCRIPTS,
} from './calls.js';
import type { UseCase } from './types.js';

export const DEBUG_USE_CASES: readonly UseCase[] = [
  {
    name: 'debug-program',
    title: 'Debug a program',
    group: 'debug',
    task: 'Follow a program with the debugger while it runs: the values its variables have at a line, where a value comes from and when it changes, which way the run takes and who called it. The place to stop is found in the source; breakpoints, also with a condition, on a statement or on a message, watchpoints, the stack, the variables of each caller and steps show the run. A class that implements if_oo_adt_classrun is started here, on premise also a report, without selection values; any other code the user starts while the debugger listens for that user. Where the user agrees, a variable is changed to try another way or the program is ended. Memory and AMDP methods are examined by a script.',
    also: {
      compact:
        'A memory snapshot is made, and its content is read in SAP GUI or the development environment.',
    },
    arguments: [
      {
        name: 'purpose',
        description:
          'What you want to know, in your own words: which value a variable has at a line, when the status changes, why a branch is not taken.',
        required: true,
      },
      {
        name: 'object',
        description:
          'What runs, by its type and name: a report, a class, a function module or a service, and how it is started.',
        required: false,
      },
    ],
    onlyWith: {
      core: ['DebugStartListener', 'AmdpDebugStart'],
      compact: ['HandlerDebug'],
    },
    core: [
      { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
      {
        tool: 'SearchSource',
        args: { query: 'lv_total', packages: ['ZDEMO'] },
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: COMPACT_SOURCE_PART_ADT_TYPES.CLASS,
          object_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: COMPACT_SOURCE_PART_ADT_TYPES.CLASS,
          object_name: 'ZCL_DEMO',
          targets: [{ ref: '<ref from the outline>' }],
        },
      },
      { tool: 'RuntimeRunClass', args: { class_name: 'ZCL_DEMO' } },
      {
        tool: 'RuntimeRunProgram',
        args: { program_name: 'ZDEMO' },
        system: 'onprem',
      },
      ...CORE_EXECUTION,
      ...CORE_EXECUTION_SCRIPTS,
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
          query: 'lv_total',
          packages: ['ZDEMO'],
        },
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
        tool: 'HandlerRun',
        args: {
          action: 'run',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
        },
      },
      ...COMPACT_EXECUTION,
      ...COMPACT_EXECUTION_SCRIPTS,
    ],
  },
];
