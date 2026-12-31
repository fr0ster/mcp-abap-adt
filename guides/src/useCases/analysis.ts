/**
 * The use cases of `analysis`: the goals of somebody who reads a system and
 * changes nothing. The calls say which tools a goal needs, each with one
 * example its handler takes; which kinds it covers stands in `task`, and the
 * model decides how to go. A name in an argument is an example; a value in
 * angle brackets comes from an earlier answer.
 */
import {
  COMPACT_SOURCE_PART_ADT_TYPES,
  type TableMainOf,
} from '@mcp-abap-adt/lib/compact-shared';
import { READING_MUCH } from '../readingPages.js';
import {
  COMPACT_BATCH_READ,
  COMPACT_DESCRIBE,
  COMPACT_KEYWORD,
  CORE_BATCH_READ,
  CORE_DESCRIBE,
  CORE_KEYWORD,
  compactVersions,
} from './calls.js';
import type { UseCase } from './types.js';

/** The codes of a class and of a program, as an outline and an include list take them. */
const { CLASS, PROGRAM } = COMPACT_SOURCE_PART_ADT_TYPES;

/** The main type a search for an enhancement spot is narrowed to. */
const SPOTS: TableMainOf<'ENHS/XSB'> = 'ENHS';

export const ANALYSIS_USE_CASES: readonly UseCase[] = [
  {
    name: 'explain-development',
    title: 'Explain a development',
    group: 'analysis',
    task: 'Explain a development, whatever it is: a report, a transaction, a class, a function module, a BAdI with its implementations, an enhancement (a source code plug-in or a class enhancement), a CDS view, a RAP application or an OData service. Say who uses it, what it reads and writes, its flow and what it calls; of a service, its entities, the views and the behavior behind them, the code that implements it and its URL. A transaction leads to its program on premise where table data may be read; elsewhere name the program. Of a BAdI, the classes that implement its interface are found; which of them an enhancement registers for it stands in the table BADI_IMPL, read on premise where table data may be read; whether that is active is not read. Enhancement source is read on premise only: of a plug-in; of a class enhancement its declarations, its hooks and the bodies of its methods there, while a method it adds to the class may stand in an include of its own, which the enhancement tools do not list and which is read by its name. An Adobe form is read on premise: its description, package and layout; who prints it is found by its name in the source of its package, as each print program names it to FP_FUNCTION_MODULE_NAME.',
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'object',
        description:
          'What to explain, by its type and name: a program, a class, a BAdI, an enhancement, a view, a service binding or another object.',
        required: true,
      },
      {
        name: 'purpose',
        description:
          'What you want to know, in your own words: how the total is computed, who uses it. Not given, the whole task is answered.',
        required: false,
      },
    ],
    core: [
      {
        tool: 'SearchObject',
        args: {
          object_name: 'ZDEMO*',
        },
      },
      {
        tool: 'GetTransaction',
        args: {
          transaction_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          row_number: 1,
        },
        when: 'a transaction, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'GetPackageTree',
        args: {
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: PROGRAM,
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetProgram',
        args: {
          program_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetInclude',
        args: {
          include_name: 'ZDEMO_F01',
        },
      },
      {
        tool: 'GetMainPrograms',
        args: {
          include_name: 'ZDEMO_F01',
        },
      },
      {
        tool: 'GetTypeGroup',
        args: {
          type_group_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetAdobeForm',
        args: { adobe_form_name: 'ZDEMO_FORM', part: 'metadata' },
        when: 'an Adobe form',
        system: 'onprem',
      },
      CORE_KEYWORD,
      {
        tool: 'GetTextElements',
        args: {
          object_kind: 'program',
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetLongText',
        args: {
          kind: 'FORM',
          name: 'ZDEMO',
          id: 'DEF',
        },
        when: 'a SAPscript form or text, on premise where the free-style data preview is served',
        system: 'onprem',
      },
      {
        tool: 'GetApplicationLog',
        args: { object: 'ZDEMO', date_from: '20260101', language: 'E' },
        when: 'the application logs it writes (SLG1), on premise where the free-style data preview is served',
        system: 'onprem',
      },
      {
        tool: 'GetProgramVariant',
        args: { program: 'ZDEMO', language: 'E' },
        when: "a program's variants, the values it is run with, on premise where the free-style data preview is served",
        system: 'onprem',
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
        tool: 'GetClass',
        args: {
          class_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'GetLocalDefinitions',
        args: {
          class_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'GetLocalTypes',
        args: {
          class_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'GetLocalTestClass',
        args: {
          class_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'GetInterface',
        args: {
          interface_name: 'ZIF_DEMO',
        },
      },
      {
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
        },
      },
      {
        tool: 'GetFunctionGroup',
        args: {
          function_group_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetFunctionInclude',
        args: {
          function_group_name: 'ZDEMO',
          include_name: 'LZDEMOTOP',
        },
      },
      {
        tool: 'GetDdicFields',
        args: {
          object_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'GetWhereUsed',
        args: {
          object_name: 'ZDEMO',
          object_type: 'program',
        },
      },
      {
        tool: 'GetServiceBinding',
        args: {
          service_binding_name: 'ZUI_DEMO_O4',
        },
      },
      {
        tool: 'GetServiceBindingPreviewUrl',
        args: {
          service_binding_name: 'ZUI_DEMO_O4',
        },
      },
      {
        tool: 'GetServiceDefinition',
        args: {
          service_definition_name: 'ZUI_DEMO',
        },
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZC_DEMO',
        },
      },
      {
        tool: 'GetMetadataExtension',
        args: {
          metadata_extension_name: 'ZC_DEMO',
        },
      },
      {
        tool: 'GetBehaviorDefinition',
        args: {
          behavior_definition_name: 'ZC_DEMO',
        },
      },
      {
        tool: 'GetTable',
        args: {
          table_name: 'ZDEMO_TAB',
        },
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
        args: {
          enhancement_spot: 'enhoxhh',
          enhancement_name: 'ZDEMO_ENH',
        },
        when: 'a source code plug-in',
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersions',
        args: {
          object_type: 'enhancement',
          object_name: 'ZDEMO_CLASS_ENH',
        },
        when: 'a class enhancement',
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'include',
          content_uri: '<content_uri from the list>',
        },
        when: 'a class enhancement',
        system: 'onprem',
      },
      {
        tool: 'SearchSource',
        args: {
          query: 'GET BADI',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'GetEnhancementSpot',
        args: {
          enhancement_spot: 'ZDEMO_SPOT',
        },
      },
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_object',
          query: 'ZDEMO*',
        },
      },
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
      {
        tool: 'HandlerSearch',
        args: {
          action: 'package_tree',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          part: 'elements',
          list: 'EVENTS',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TYPE_GROUP',
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ADOBE_FORM',
          object_name: 'ZDEMO_FORM',
          part: 'metadata',
        },
        when: 'an Adobe form',
        system: 'onprem',
      },
      COMPACT_KEYWORD,
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM_TEXT_ELEMENTS',
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS_TEXT_ELEMENTS',
          object_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FORM',
          object_name: 'ZDEMO',
          text_id: 'DEF',
        },
        when: 'a SAPscript form or text, on premise where the free-style data preview is served',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'STYLE',
          object_name: 'ZDEMO',
        },
        when: 'a SAPscript form or text, on premise where the free-style data preview is served',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'STANDARD_TEXT',
          object_name: 'ZDEMO',
        },
        when: 'a SAPscript form or text, on premise where the free-style data preview is served',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'LONG_TEXT',
          object_name: '0000000001',
          text_object: 'VBBK',
        },
        when: 'a SAPscript form or text, on premise where the free-style data preview is served',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'APPLICATION_LOG',
          log_object: 'ZDEMO',
          log_date_from: '20260101',
          log_language: 'E',
        },
        when: 'the application logs it writes (SLG1), on premise where the free-style data preview is served',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM_VARIANT',
          parent_name: 'ZDEMO',
          variant_language: 'E',
        },
        when: "a program's variants, the values it is run with, on premise where the free-style data preview is served",
        system: 'onprem',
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
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          part: 'outline',
          outline_view: 'parts',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          include: 'implementations',
        },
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
        args: {
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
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
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          part: 'outline',
          outline_view: 'index',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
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
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO',
          object_type: 'program',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'SERVICE_BINDING',
          object_name: 'ZUI_DEMO_O4',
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
        args: {
          object_type: 'DDL',
          object_name: 'ZC_DEMO',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZC_DEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          object_name: 'ZDEMO_ENH',
        },
        when: 'a source code plug-in',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          part: 'version_source',
          content_uri: '<content_uri from the list>',
        },
        when: 'a class enhancement',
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
        args: {
          object_type: 'ENHANCEMENT_SPOT',
          object_name: 'ZDEMO_SPOT',
        },
      },
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'examine-change',
    title: 'Examine a change',
    group: 'analysis',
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
      },
      {
        tool: 'CheckInterface',
        args: {
          interface_name: 'ZIF_DEMO',
          version: 'inactive',
        },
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
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          version: 'active',
        },
      },
      {
        tool: 'CheckDdl',
        args: {
          ddl_name: 'ZI_DEMO',
          version: 'inactive',
        },
      },
      {
        tool: 'GetBehaviorDefinition',
        args: {
          behavior_definition_name: 'ZI_DEMO',
          version: 'active',
        },
      },
      {
        tool: 'CheckBehaviorDefinition',
        args: {
          name: 'ZI_DEMO',
          version: 'inactive',
        },
      },
      {
        tool: 'GetTable',
        args: {
          table_name: 'ZDEMO_TAB',
          version: 'active',
        },
      },
      {
        tool: 'CheckTable',
        args: {
          table_name: 'ZDEMO_TAB',
          version: 'inactive',
        },
      },
      {
        tool: 'GetStructure',
        args: {
          structure_name: 'ZDEMO_S',
          version: 'active',
        },
      },
      {
        tool: 'CheckStructure',
        args: {
          structure_name: 'ZDEMO_S',
          version: 'inactive',
        },
      },
      {
        tool: 'ListATCResults',
        args: {
          created_by: '*',
        },
      },
      {
        tool: 'GetATCResult',
        args: {
          display_id: '<display_id from the list>',
        },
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
      },
      {
        tool: 'GetDataElement',
        args: {
          data_element_name: 'ZDEMO_DTEL',
        },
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
      { tool: 'GetMainPrograms', args: { include_name: 'ZDEMO_F01' } },
      {
        tool: 'GetLocalDefinitions',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
      },
      {
        tool: 'GetLocalTypes',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
      },
      {
        tool: 'GetLocalMacros',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
      },
      {
        tool: 'GetLocalTestClass',
        args: { class_name: 'ZCL_DEMO', version: 'inactive' },
      },
      CORE_DESCRIBE,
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
      COMPACT_DESCRIBE,
      ...COMPACT_BATCH_READ,
    ],
  },

  {
    name: 'write-specification',
    title: 'Write a specification',
    group: 'analysis',
    task: 'Write the functional or technical specification of an existing development: its purpose, selection, data, rules, messages, outputs and the source code plug-ins inside it, their source on premise only. A transaction leads to its program on premise where table data may be read; elsewhere name the program.',
    guides: [READING_MUCH],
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
        args: {
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'ReadTransportObjects',
        args: {
          transport_number: 'DEVK900001',
        },
      },
      {
        tool: 'GetProgram',
        args: {
          program_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: PROGRAM,
          object_name: 'ZDEMO',
          view: 'parts',
          element_types: [COMPACT_SOURCE_PART_ADT_TYPES.INCLUDE],
        },
      },
      {
        tool: 'GetInclude',
        args: {
          include_name: 'ZDEMO_F01',
        },
      },
      {
        tool: 'GetClass',
        args: {
          class_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
        },
      },
      {
        tool: 'GetTextElements',
        args: {
          object_kind: 'program',
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetMessageClass',
        args: {
          message_class_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetTable',
        args: {
          table_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'GetStructure',
        args: {
          structure_name: 'ZDEMO_S',
        },
      },
      {
        tool: 'GetTableType',
        args: {
          table_type_name: 'ZDEMO_TT',
        },
      },
      {
        tool: 'GetDataElement',
        args: {
          data_element_name: 'ZDEMO_DTEL',
        },
      },
      {
        tool: 'GetDomain',
        args: {
          domain_name: 'ZDEMO_DOM',
        },
      },
      {
        tool: 'GetDdicFields',
        args: {
          object_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZI_DEMO',
        },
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
        args: {
          enhancement_spot: 'enhoxhh',
          enhancement_name: 'ZDEMO_ENH',
        },
        when: 'a source code plug-in',
        system: 'onprem',
      },
      {
        tool: 'GetTransaction',
        args: {
          transaction_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          row_number: 1,
        },
        when: 'a transaction, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'GetWhereUsed',
        args: {
          object_name: 'ZDEMO',
          object_type: 'program',
        },
      },
      CORE_DESCRIBE,
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: {
          action: 'package_tree',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TRANSPORT',
          object_name: 'DEVK900001',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          part: 'outline',
          outline_view: 'parts',
          element_types: [COMPACT_SOURCE_PART_ADT_TYPES.INCLUDE],
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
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
          object_type: 'PROGRAM_TEXT_ELEMENTS',
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS_TEXT_ELEMENTS',
          object_name: 'ZCL_DEMO',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'MESSAGE_CLASS',
          object_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE_TYPE',
          object_name: 'ZDEMO_TT',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DATA_ELEMENT',
          object_name: 'ZDEMO_DTEL',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DOMAIN',
          object_name: 'ZDEMO_DOM',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          object_name: 'ZDEMO_ENH',
        },
        when: 'a source code plug-in',
        system: 'onprem',
      },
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
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO',
          object_type: 'program',
        },
      },
      COMPACT_DESCRIBE,
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'find-business-rule',
    title: 'Find a business rule',
    group: 'analysis',
    task: 'Find where the code decides something known only by its effect: a message, a status, a customizing table or a term. Show the rule and the settings it reads. A message is found by its class and number; by its text alone only on premise, where table data may be read.',
    guides: [READING_MUCH],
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
    onlyWith: {
      core: ['SearchSource', 'GetWhereUsed'],
      compact: ['HandlerSearch.search_source', 'HandlerSearch.where_used'],
    },
    core: [
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query:
            "SELECT arbgb, msgnr, text FROM t100 WHERE sprsl = 'E' AND text LIKE '%not allowed%'",
          row_number: 20,
        },
        when: 'the text of a message alone',
        system: 'onprem',
      },
      {
        tool: 'GetMessageClassMessage',
        args: {
          message_class_name: 'ZDEMO',
          msgno: '001',
        },
        when: 'a message by its class and number',
      },
      {
        tool: 'GetMessageClass',
        args: {
          message_class_name: 'ZDEMO',
        },
      },
      {
        tool: 'SearchSource',
        args: {
          query: '001',
          query2: 'zdemo',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'GetDataElement',
        args: {
          data_element_name: 'ZDEMO_STATUS',
        },
      },
      {
        tool: 'GetDomain',
        args: {
          domain_name: 'ZDEMO_STATUS',
        },
      },
      {
        tool: 'SearchObject',
        args: {
          object_name: 'ZDEMO*',
          object_type: 'table',
        },
      },
      {
        tool: 'GetWhereUsed',
        args: {
          object_name: 'ZDEMO_TAB',
          object_type: 'table',
        },
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          view: 'parts',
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
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
        },
      },
      {
        tool: 'GetInclude',
        args: {
          include_name: 'ZDEMO_F01',
        },
      },
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerGetData',
        args: {
          sql_query:
            "SELECT arbgb, msgnr, text FROM t100 WHERE sprsl = 'E' AND text LIKE '%not allowed%'",
          max_rows: 20,
        },
        when: 'the text of a message alone',
        system: 'onprem',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          parent_name: 'ZDEMO',
          object_name: '001',
        },
        when: 'a message by its class and number',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'MESSAGE_CLASS',
          object_name: 'ZDEMO',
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
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DATA_ELEMENT',
          object_name: 'ZDEMO_STATUS',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DOMAIN',
          object_name: 'ZDEMO_STATUS',
        },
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
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          object_name: 'ZDEMO_TAB',
          object_type: 'table',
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
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
        },
      },
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'find-enhancements',
    title: 'Find the enhancements and BAdIs of a process',
    group: 'analysis',
    task: 'List the customer code inside a standard process, starting at its transaction or program: the source code plug-ins, the enhancements of the classes it uses, the BAdIs it calls and the classes that implement their interfaces. A transaction leads to its program on premise where table data may be read; elsewhere name the program. Of a BAdI, the classes that implement its interface are found; which of them an enhancement registers for it stands in the table BADI_IMPL, read on premise where table data may be read; whether that is active is not read. Enhancement source is read on premise only: of a plug-in; of a class enhancement its declarations, its hooks and the bodies of its methods there, while a method it adds to the class may stand in an include of its own, which the enhancement tools do not list and which is read by its name.',
    guides: [READING_MUCH],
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
    onlyWith: {
      core: [
        'GetEnhancements',
        'GetEnhancementImpl',
        'GetEnhancementSpot',
        'GetWhereUsed',
      ],
      compact: [
        'HandlerRead.ENHANCEMENT_IMPLEMENTATION',
        'HandlerRead.ENHANCEMENT_SPOT',
        'HandlerRead.PROGRAM',
        'HandlerSearch.where_used',
      ],
    },
    core: [
      {
        tool: 'GetTransaction',
        args: {
          transaction_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          row_number: 1,
        },
        when: 'a transaction, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'GetPackageTree',
        args: {
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: PROGRAM,
          object_name: 'ZDEMO',
          view: 'parts',
          element_types: [COMPACT_SOURCE_PART_ADT_TYPES.INCLUDE],
        },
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
        args: {
          enhancement_spot: 'enhoxhh',
          enhancement_name: 'ZDEMO_ENH',
        },
        when: 'a source code plug-in',
        system: 'onprem',
      },
      {
        tool: 'GetWhereUsed',
        args: {
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
      {
        tool: 'GetObjectVersions',
        args: {
          object_type: 'enhancement',
          object_name: 'ZDEMO_CLASS_ENH',
        },
        when: 'a class enhancement',
        system: 'onprem',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'include',
          content_uri: '<content_uri from the list>',
        },
        when: 'a class enhancement',
        system: 'onprem',
      },
      {
        tool: 'SearchSource',
        args: {
          query: 'GET BADI',
          objects: [{ object_type: 'PROG/P', object_name: 'ZDEMO' }],
        },
      },
      {
        tool: 'SearchObject',
        args: {
          object_name: 'ZDEMO_SPOT*',
          object_type: SPOTS,
        },
      },
      {
        tool: 'GetEnhancementSpot',
        args: {
          enhancement_spot: 'ZDEMO_SPOT',
        },
      },
      {
        tool: 'GetInterface',
        args: {
          interface_name: 'ZIF_EX_DEMO',
        },
      },
      {
        tool: 'GetClass',
        args: {
          class_name: 'ZCL_IM_DEMO',
        },
      },
      {
        tool: 'GetInclude',
        args: { include_name: 'ZDEMO_F01' },
      },
      ...CORE_BATCH_READ,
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
        tool: 'HandlerGetData',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          max_rows: 1,
        },
        when: 'a transaction, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'package_tree',
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          part: 'outline',
          outline_view: 'parts',
          element_types: [COMPACT_SOURCE_PART_ADT_TYPES.INCLUDE],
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
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'FUNCTION_GROUP',
          object_name: 'ZDEMO',
          part: 'enhancements',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ENHANCEMENT_IMPLEMENTATION',
          object_name: 'ZDEMO_ENH',
        },
        when: 'a source code plug-in',
        system: 'onprem',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          part: 'version_source',
          content_uri: '<content_uri from the list>',
        },
        when: 'a class enhancement',
        system: 'onprem',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'GET BADI',
          source_objects: [{ object_adt_type: 'PROG/P', object_name: 'ZDEMO' }],
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_object',
          query: 'ZDEMO_SPOT*',
          object_type: SPOTS,
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ENHANCEMENT_SPOT',
          object_name: 'ZDEMO_SPOT',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INTERFACE',
          object_name: 'ZIF_EX_DEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_IM_DEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: { object_type: 'INCLUDE', object_name: 'ZDEMO_F01' },
      },
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'trace-field',
    title: 'Trace a field',
    group: 'analysis',
    task: 'Follow a field of a table, a structure or a CDS view to its origin: its type and values, the views and structures that carry it, under the names they give it, and the code that fills it.',
    guides: [READING_MUCH],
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
      {
        tool: 'GetDdicFields',
        args: {
          object_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'GetTable',
        args: {
          table_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'GetStructure',
        args: {
          structure_name: 'ZDEMO_S',
        },
      },
      {
        tool: 'GetStructuresList',
        args: {
          structure_name: 'ZDEMO_S',
        },
      },
      {
        tool: 'GetDataElement',
        args: {
          data_element_name: 'ZDEMO_DTEL',
        },
      },
      {
        tool: 'GetDomain',
        args: {
          domain_name: 'ZDEMO_DOM',
        },
      },
      {
        tool: 'GetWhereUsed',
        args: {
          object_name: 'ZDEMO_TAB',
          object_type: 'table',
        },
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'SearchSource',
        args: {
          query: 'amount',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          view: 'parts',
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
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: {
          action: 'structures',
          structure_name: 'ZDEMO_S',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DATA_ELEMENT',
          object_name: 'ZDEMO_DTEL',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DOMAIN',
          object_name: 'ZDEMO_DOM',
        },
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
        tool: 'HandlerRead',
        args: {
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'amount',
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
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'find-reusable-api',
    title: 'Find a reusable API',
    group: 'analysis',
    task: 'Find an existing class, interface, function module or CDS view that does what is needed: its signature, the types it takes, an example of its use and who uses it.',
    guides: [READING_MUCH],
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
    onlyWith: {
      core: ['SearchObject', 'GetPackageTree'],
      compact: ['HandlerSearch.search_object', 'HandlerSearch.package_tree'],
    },
    core: [
      {
        tool: 'SearchObject',
        args: {
          object_name: '*DEMO*',
          object_type: 'class',
        },
      },
      {
        tool: 'GetPackageTree',
        args: {
          package_name: 'ZDEMO',
          include_descriptions: true,
        },
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          view: 'parts',
        },
      },
      {
        tool: 'GetClass',
        args: {
          class_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'GetInterface',
        args: {
          interface_name: 'ZIF_DEMO',
        },
      },
      {
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
        },
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'GetStructure',
        args: {
          structure_name: 'ZDEMO_S',
        },
      },
      {
        tool: 'GetTableType',
        args: {
          table_type_name: 'ZDEMO_TT',
        },
      },
      {
        tool: 'GetWhereUsed',
        args: {
          object_name: 'ZCL_DEMO',
          object_type: 'class',
        },
      },
      {
        tool: 'GetSourcePart',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO_USER',
          targets: [
            {
              ref: '<ref from the outline>',
            },
          ],
        },
      },
      CORE_DESCRIBE,
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_object',
          query: '*DEMO*',
          object_type: 'class',
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'package_tree',
          package_name: 'ZDEMO',
          include_descriptions: true,
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          part: 'elements',
          read: 'CLASS_DEFINITION',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INTERFACE',
          object_name: 'ZIF_DEMO',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'STRUCTURE',
          object_name: 'ZDEMO_S',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE_TYPE',
          object_name: 'ZDEMO_TT',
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
      COMPACT_DESCRIBE,
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'package-overview',
    title: 'Overview of a package',
    group: 'analysis',
    task: 'Describe a package: its attributes, its subpackages and objects, its transactions, reports and services, the main tables and classes and who uses them, and what of other packages the search of its source finds.',
    guides: [READING_MUCH],
    arguments: [
      {
        name: 'package',
        description: 'The package, by its name.',
        required: true,
      },
      {
        name: 'purpose',
        description:
          'What you want to know, in your own words: what it is for, who uses its tables. Not given, the whole task is answered.',
        required: false,
      },
    ],
    onlyWith: {
      core: ['GetPackageTree', 'SearchObject'],
      compact: ['HandlerSearch.package_tree', 'HandlerSearch.search_object'],
    },
    core: [
      { tool: 'GetPackage', args: { package_name: 'ZDEMO' } },
      {
        tool: 'GetPackageTree',
        args: {
          package_name: 'ZDEMO',
          include_descriptions: true,
        },
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
        },
      },
      {
        tool: 'GetProgram',
        args: {
          program_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetFunctionGroup',
        args: {
          function_group_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetTable',
        args: {
          table_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'GetServiceBinding',
        args: {
          service_binding_name: 'ZUI_DEMO_O4',
        },
      },
      {
        tool: 'GetWhereUsed',
        args: {
          objects: [
            {
              object_name: 'ZCL_DEMO',
              object_type: 'class',
            },
            {
              object_name: 'ZDEMO_TAB',
              object_type: 'table',
            },
          ],
        },
      },
      {
        tool: 'SearchSource',
        args: {
          query: 'CALL FUNCTION',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'SearchObject',
        args: {
          object_name: 'CL_OTHER',
        },
      },
      CORE_DESCRIBE,
      ...CORE_BATCH_READ,
    ],
    compact: [
      {
        tool: 'HandlerRead',
        args: { object_type: 'PACKAGE', object_name: 'ZDEMO' },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'package_tree',
          package_name: 'ZDEMO',
          include_descriptions: true,
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'CLASS',
          object_name: 'ZCL_DEMO',
          part: 'outline',
          outline_view: 'kinds',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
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
          object_type: 'TABLE',
          object_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'SERVICE_BINDING',
          object_name: 'ZUI_DEMO_O4',
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'where_used',
          objects: [
            {
              object_name: 'ZCL_DEMO',
              object_type: 'class',
            },
            {
              object_name: 'ZDEMO_TAB',
              object_type: 'table',
            },
          ],
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_source',
          query: 'CALL FUNCTION',
          packages: ['ZDEMO'],
        },
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'search_object',
          query: 'CL_OTHER',
        },
      },
      COMPACT_DESCRIBE,
      ...COMPACT_BATCH_READ,
    ],
  },
  {
    name: 'find-authorization-checks',
    title: 'Which authorizations the code checks',
    group: 'analysis',
    task: 'List the authorization objects and values a transaction, a report, a class, a function module or a CDS view checks, with the line of each check and what happens when it fails. A transaction leads to its program on premise where table data may be read; elsewhere name the program. The access control of a CDS view is found among the users of the view or in its package. It is read as a version from its history, which may be older than the active one.',
    guides: [READING_MUCH],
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
        args: {
          transaction_name: 'ZDEMO',
        },
      },
      {
        tool: 'GetSqlQuery',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          row_number: 1,
        },
        when: 'a transaction, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'GetPackageTree',
        args: {
          package_name: 'ZDEMO',
        },
      },
      {
        tool: 'SearchSource',
        args: {
          query: 'AUTHORITY-CHECK',
          objects: [{ object_type: 'PROG/P', object_name: 'ZDEMO' }],
        },
      },
      {
        tool: 'GetInclude',
        args: {
          include_name: 'ZDEMO_F01',
        },
      },
      {
        tool: 'GetObjectOutline',
        args: {
          object_type: CLASS,
          object_name: 'ZCL_DEMO',
          view: 'parts',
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
        tool: 'GetFunctionModule',
        args: {
          function_module_name: 'Z_DEMO',
        },
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZI_DEMO',
        },
      },
      {
        tool: 'GetWhereUsed',
        args: {
          object_name: 'ZI_DEMO',
          object_type: 'view',
        },
      },
      {
        tool: 'GetObjectVersions',
        args: {
          object_type: 'access_control',
          object_name: 'ZDEMO_ACCESS',
        },
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'access_control',
          content_uri: '<content_uri from the list>',
        },
      },
      ...CORE_BATCH_READ,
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
        tool: 'HandlerGetData',
        args: {
          sql_query: "SELECT tcode, pgmna FROM tstc WHERE tcode = 'ZDEMO'",
          max_rows: 1,
        },
        when: 'a transaction, where table data may be read',
        system: 'onprem',
      },
      {
        tool: 'HandlerSearch',
        args: {
          action: 'package_tree',
          package_name: 'ZDEMO',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'PROGRAM',
          object_name: 'ZDEMO',
          part: 'outline',
          outline_view: 'parts',
          element_types: [COMPACT_SOURCE_PART_ADT_TYPES.INCLUDE],
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          object_name: 'ZDEMO_F01',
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
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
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
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'ACCESS_CONTROL',
          object_name: 'ZDEMO_ACCESS',
          part: 'versions',
        },
      },
      ...COMPACT_BATCH_READ,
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
    onlyWith: { core: ['GetSqlQuery'], compact: ['HandlerGetData'] },
    core: [
      {
        tool: 'SearchObject',
        args: {
          object_name: 'ZDEMO*',
          object_type: 'table',
        },
      },
      {
        tool: 'GetDdicFields',
        args: {
          object_name: 'ZDEMO_TAB',
        },
      },
      {
        tool: 'GetDataElement',
        args: {
          data_element_name: 'ZDEMO_DTEL',
        },
      },
      {
        tool: 'GetDomain',
        args: {
          domain_name: 'ZDEMO_DOM',
        },
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZI_DEMO',
        },
      },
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
        tool: 'HandlerSearch',
        args: {
          action: 'search_object',
          query: 'ZDEMO*',
          object_type: 'table',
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
        tool: 'HandlerRead',
        args: {
          object_type: 'DATA_ELEMENT',
          object_name: 'ZDEMO_DTEL',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DOMAIN',
          object_name: 'ZDEMO_DOM',
        },
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
        },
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
