/**
 * The use cases of `changes`: the goals of somebody who reads versions, saved
 * changes and transports. The calls say which tools a goal
 * needs, each with one example its handler takes; which kinds it covers
 * stands in `task`, and the model decides how to go. A call that is another
 * profile's work carries that profile. A name in an argument is an example; a
 * value in angle brackets comes from an earlier answer.
 */
import { COMPACT_SOURCE_PART_ADT_TYPES } from '@mcp-abap-adt/lib/compact-shared';
import { READING_MUCH } from '../readingPages.js';
import {
  belongingTo,
  COMPACT_BATCH_READ,
  COMPACT_DESCRIBE,
  CORE_BATCH_READ,
  CORE_DESCRIBE,
  compactVersions,
} from './calls.js';
import type { UseCase } from './types.js';

/** The codes an outline and an include list take. */
const { CLASS } = COMPACT_SOURCE_PART_ADT_TYPES;

export const CHANGES_USE_CASES: readonly UseCase[] = [
  {
    name: 'examine-change',
    title: 'Examine a change',
    group: 'changes',
    task: "Examine a change that is made, saved or only planned: of one object, of one object between two versions or since a date, or of a whole transport. Say why it was made, as far as the transport's text, its author and the versions tell; what it differs in; whether it is free of syntax errors; and what it has affected or will affect: the users of the object and the users of those, the lines that use it, the enhancements inside it, a change of it nobody has activated yet, an open transport of a developer you name. It covers a class, an interface, a program, an include, a function module, a CDS view, a behavior definition, a table or a structure, and of any other object that keeps versions its history; a program's saved change and the history of an include are read on premise only. A planned change is checked as a source that is not stored, where the check of its kind takes one; of the other kinds only the stored source is checked, and of an include alone nothing is: it is checked with a program that includes it. A stored ATC result is named with its date: it may be older than the change and may not name the object it covered. No test is run.",
    also: {
      core: 'The checks of a class, a CDS view, a structure and a table take a source that is not stored.',
      compact:
        'The checks of a class, a CDS view and a structure take a source that is not stored.',
    },
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'object',
        description:
          'The object the change is of, by its type and name, with the one method, routine or field if it is only that. With no version and no planned change given, its saved change is examined.',
        required: false,
      },
      {
        name: 'transport',
        description:
          'The number of the request or task; or a developer, whose requests are listed and looked through: of the released ones those of the last 14 days.',
        required: false,
      },
      {
        name: 'from',
        description:
          'For the object: the older version, or the date since which its changes are shown.',
        required: false,
      },
      {
        name: 'to',
        description:
          'For the object: the newer version or date; without it, the newest version in the list.',
        required: false,
      },
      {
        name: 'change',
        description: 'The planned change, in words or as the new source.',
        required: false,
      },
      {
        name: 'purpose',
        description:
          'What you want to know, in your own words: why it was made, who is affected. Not given, the whole task is answered.',
        required: false,
      },
    ],
    oneOf: ['object', 'transport'],
    core: [
      { tool: 'GetInactiveObjects', args: {} },
      {
        tool: 'GetObjectDraft',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'GetClass',
        args: {
          class_name: 'ZCL_DEMO',
          version: 'active',
        },
      },
      {
        tool: 'CheckClass',
        args: {
          class_name: 'ZCL_DEMO',
          source_code: '<the whole planned source of the class>',
        },
        when: 'a planned change',
        profile: 'quality',
      },
      {
        tool: 'GetWhereUsed',
        args: {
          object_name: 'ZCL_DEMO',
          object_type: 'class',
          detail: 'full',
        },
      },
      {
        tool: 'GetInterface',
        args: {
          interface_name: 'ZIF_DEMO',
          version: 'active',
        },
        profile: 'code',
      },
      {
        tool: 'CheckInterface',
        args: {
          interface_name: 'ZIF_DEMO',
          version: 'inactive',
        },
        profile: 'quality',
      },
      {
        tool: 'GetProgram',
        args: {
          program_name: 'ZDEMO',
          version: 'active',
        },
      },
      {
        tool: 'CheckProgram',
        args: {
          program_name: 'ZDEMO',
          version: 'inactive',
        },
      },
      {
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
          version: 'active',
        },
      },
      {
        tool: 'CheckFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
          function_group_name: 'ZDEMO',
          version: 'inactive',
        },
        profile: 'quality',
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          version: 'active',
        },
        profile: 'model',
      },
      {
        tool: 'CheckDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          version: 'inactive',
        },
        profile: 'quality',
      },
      {
        tool: 'GetBehaviorDefinition',
        args: {
          behavior_definition_name: 'ZI_DEMO',
          version: 'active',
        },
        profile: 'model',
      },
      {
        tool: 'CheckBehaviorDefinition',
        args: {
          name: 'ZI_DEMO',
          version: 'inactive',
        },
        profile: 'quality',
      },
      {
        tool: 'GetTable',
        args: {
          table_name: 'ZDEMO_TAB',
          version: 'active',
        },
        profile: 'model',
      },
      {
        tool: 'CheckTable',
        args: {
          table_name: 'ZDEMO_TAB',
          version: 'inactive',
        },
        profile: 'quality',
      },
      {
        tool: 'GetStructure',
        args: {
          structure_name: 'ZDEMO_S',
          version: 'active',
        },
        profile: 'model',
      },
      {
        tool: 'CheckStructure',
        args: {
          structure_name: 'ZDEMO_S',
          version: 'inactive',
        },
        profile: 'quality',
      },
      {
        tool: 'ListATCResults',
        args: {
          created_by: '*',
        },
        profile: 'quality',
      },
      {
        tool: 'GetATCResult',
        args: {
          display_id: '<display_id from the list>',
        },
        profile: 'quality',
      },
      { tool: 'GetATCCustomizing', args: {}, profile: 'quality' },
      { tool: 'ListCheckVariants', args: { name: '*' }, profile: 'quality' },
      {
        tool: 'GetCheckVariant',
        args: { check_variant_name: 'ZDEMO' },
        system: 'onprem',
        profile: 'quality',
      },
      { tool: 'GetATCChecks', args: {}, profile: 'quality' },
      {
        tool: 'ListTransports',
        args: {
          user: 'DEVELOPER',
          modifiable_only: false,
        },
      },
      {
        tool: 'GetTransport',
        args: {
          transport_number: 'DEVK900001',
        },
      },
      {
        tool: 'ReadTransportObjects',
        args: {
          transport_number: 'DEVK900001',
        },
      },
      {
        tool: 'ReadTransportActionLog',
        args: {
          transport_number: 'DEVK900001',
        },
      },
      {
        tool: 'GetObjectVersions',
        args: {
          object_type: 'class',
          object_name: 'ZCL_DEMO',
        },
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
        tool: 'GetObjectOutline',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          view: 'parts',
          element_name: 'RUN',
        },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          targets: [
            {
              ref: '<ref from the outline>',
            },
          ],
        },
      },
      {
        tool: 'SearchSource',
        args: {
          query: 'run(',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'GetEnhancements',
        args: {
          object_name: 'ZDEMO',
          object_type: 'program',
          include_nested: true,
        },
        profile: 'code',
      },
      {
        tool: 'GetDataElement',
        args: {
          data_element_name: 'ZDEMO_DTEL',
        },
        profile: 'model',
      },
      {
        tool: 'GetDdicFields',
        args: {
          object_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'GetInclude',
        args: { include_name: 'ZDEMO_F01', version: 'inactive' },
      },
      {
        tool: 'GetMainPrograms',
        args: { include_name: 'ZDEMO_F01' },
        profile: 'code',
      },
      {
        tool: 'GetLocalDefinitions',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
        profile: 'code',
      },
      {
        tool: 'GetLocalTypes',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
        profile: 'code',
      },
      {
        tool: 'GetLocalMacros',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
        profile: 'code',
      },
      {
        tool: 'GetLocalTestClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
        profile: 'code',
      },
      ...belongingTo('code', [CORE_DESCRIBE]),
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: {
          action: 'inactive_objects',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          part: 'draft',
        },
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'syntax',
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          source_code: '<the whole planned source of the class>',
        },
        when: 'a planned change',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZCL_DEMO',
          object_type: 'class',
          detail: 'full',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
          version: 'active',
        },
        profile: 'code',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          part: 'enhancements',
          include_nested: true,
        },
        profile: 'code',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_MODULE',
          object_name: 'Z_DEMO',
          parent_name: 'ZDEMO',
          version: 'active',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
          version: 'active',
        },
        profile: 'model',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZI_DEMO',
          version: 'active',
        },
        profile: 'model',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
          part: 'fields',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
          version: 'active',
        },
        profile: 'model',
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
      {
        tool: 'HandlerTest',
        args: {
          action: 'atc_results',
          created_by: '*',
        },
        profile: 'quality',
      },
      {
        tool: 'HandlerTest',
        args: {
          action: 'atc_result',
          display_id: '<display_id from the list>',
        },
        profile: 'quality',
      },
      {
        tool: 'HandlerTest',
        args: { action: 'atc_customizing' },
        profile: 'quality',
      },
      {
        tool: 'HandlerTest',
        args: { action: 'atc_variants', name: '*' },
        profile: 'quality',
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'CHECK_VARIANT', object_name: 'ZDEMO' },
        system: 'onprem',
        profile: 'quality',
      },
      {
        tool: 'HandlerTest',
        args: { action: 'atc_checks' },
        profile: 'quality',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'transports',
          user: 'DEVELOPER',
          modifiable_only: false,
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TRANSPORT',
          object_name: 'DEVK900001',
        },
      },
      ...compactVersions(),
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
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'run(',
          packages: ['ZDEMO'],
        },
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
        tool: 'HandlerRead',
        args: {
          object_type: 'DATA_ELEMENT',
          object_name: 'ZDEMO_DTEL',
        },
        profile: 'model',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          include: 'definitions',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          include: 'implementations',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          include: 'macros',
          version: 'inactive',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          include: 'testclasses',
          version: 'inactive',
        },
      },
      ...belongingTo('code', [COMPACT_DESCRIBE]),
      ...COMPACT_BATCH_READ,
    ],
  },
];
