/**
 * The use cases of `quality`: what the checks of the system say of the code,
 * read only. A new ATC run is the work of `development`.
 */
import { COMPACT_SOURCE_PART_ADT_TYPES } from '@mcp-abap-adt/lib/compact-shared';
import { READING_MUCH } from '../readingPages.js';
import {
  COMPACT_BATCH_READ,
  COMPACT_DESCRIBE,
  CORE_BATCH_READ,
  CORE_DESCRIBE,
} from './calls.js';
import type { UseCase } from './types.js';

export const QUALITY_USE_CASES: readonly UseCase[] = [
  {
    name: 'check-quality',
    title: 'Check the quality of code',
    group: 'quality',
    task: 'Say what the checks of the system find in an object or in several: whether each is free of syntax errors, as it is active and as it is saved and not activated yet; what the stored ATC results say of it, each finding with its priority, its line and the reason in the code; and which check variant the system uses, which variants there are and which checks a variant holds. A class, an interface, a program, a function module, a CDS view, a behavior definition, a table and a structure are checked for syntax; an include is checked with a program that includes it. A stored ATC result is named with its date: it may be older than the code and may not name the object it covered. No new ATC run is started, no test is run and nothing is corrected. The checks one variant holds are read on premise only.',
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'object',
        description:
          'What to check, by its type and name: one object, several, or those of yours that are not activated yet.',
        required: true,
      },
      {
        name: 'purpose',
        description:
          'What you want to know, in your own words: whether it can be released, which findings are serious. Not given, the whole task is answered.',
        required: false,
      },
    ],
    onlyWith: {
      core: [
        'CheckClass',
        'CheckInterface',
        'CheckProgram',
        'CheckFunctionModule',
        'CheckDdl',
        'CheckBehaviorDefinition',
        'CheckTable',
        'CheckStructure',
        'GetATCResult',
      ],
      compact: ['HandlerTest.syntax', 'HandlerTest.atc_result'],
    },
    core: [
      { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
      CORE_DESCRIBE,
      { tool: 'GetInactiveObjects', args: {} },
      {
        tool: 'CheckClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
      },
      {
        tool: 'CheckInterface',
        args: { interface_name: 'ZIF_DEMO', version: 'inactive' },
      },
      {
        tool: 'CheckProgram',
        args: { program_name: 'ZDEMO', version: 'inactive' },
      },
      {
        tool: 'CheckFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
          version: 'inactive',
        },
      },
      { tool: 'CheckDdl', args: { ddl_name: 'ZI_DEMO', version: 'inactive' } },
      {
        tool: 'CheckBehaviorDefinition',
        args: { name: 'ZI_DEMO', version: 'inactive' },
      },
      {
        tool: 'CheckTable',
        args: { table_name: 'ZDEMO_TAB', version: 'inactive' },
      },
      {
        tool: 'CheckStructure',
        args: { structure_name: 'ZDEMO_S', version: 'inactive' },
      },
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
      { tool: 'GetProgram', args: { program_name: 'ZDEMO' } },
      { tool: 'GetInclude', args: { include_name: 'ZDEMO_F01' } },
      { tool: 'GetClass', args: { class_name: 'ZCL_DEMO' } },
      { tool: 'GetFunctionModule', args: { function_module_name: 'Z_DEMO' } },
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: { action: 'search_object', query: 'ZDEMO*' },
      },
      COMPACT_DESCRIBE,
      { tool: 'HandlerSearch', args: { action: 'inactive_objects' } },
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
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
          version: 'inactive',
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
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          parent_name: 'ZDEMO',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
          version: 'inactive',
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
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
          version: 'inactive',
        },
      },
      { tool: 'HandlerTest', args: { action: 'atc_results', created_by: '*' } },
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
        args: { object_type: 'PROGRAM', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INCLUDE', object_name: 'ZDEMO_F01' },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'CLASS', object_name: 'ZCL_DEMO' },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          parent_name: 'ZDEMO',
        },
      },
      ...COMPACT_BATCH_READ,
    ],
  },
];
