/**
 * The use cases of `read-code`: the goals of somebody who reads a program, a class
 * or a function group with what stands around it. The calls say which tools a goal
 * needs, each with one example its handler takes; which kinds it covers
 * stands in `task`, and the model decides how to go. A call that is another
 * profile's work carries that profile. A name in an argument is an example; a
 * value in angle brackets comes from an earlier answer.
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
} from './calls.js';
import type { UseCase } from './types.js';

/** The codes an outline and an include list take. */
const { CLASS, PROGRAM } = COMPACT_SOURCE_PART_ADT_TYPES;

/** The main type a search for an enhancement spot is narrowed to. */
const SPOTS: TableMainOf<'ENHS/XSB'> = 'ENHS';

export const CODE_USE_CASES: readonly UseCase[] = [
  {
    name: 'explain-development',
    title: 'Explain a development',
    group: 'read-code',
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
        profile: 'model',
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
        profile: 'support',
      },
      {
        tool: 'GetProgramVariant',
        args: { program: 'ZDEMO', language: 'E' },
        when: "a program's variants, the values it is run with, on premise where the free-style data preview is served",
        system: 'onprem',
        profile: 'support',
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
        profile: 'model',
      },
      {
        tool: 'GetServiceBindingPreviewUrl',
        args: {
          service_binding_name: 'ZUI_DEMO_O4',
        },
        profile: 'model',
      },
      {
        tool: 'GetServiceDefinition',
        args: {
          service_definition_name: 'ZUI_DEMO',
        },
        profile: 'model',
      },
      {
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZC_DEMO',
        },
        profile: 'model',
      },
      {
        tool: 'GetMetadataExtension',
        args: {
          metadata_extension_name: 'ZC_DEMO',
        },
        profile: 'model',
      },
      {
        tool: 'GetBehaviorDefinition',
        args: {
          behavior_definition_name: 'ZC_DEMO',
        },
        profile: 'model',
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
        profile: 'changes',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'include',
          object_name: '<include from the list>',
          version_id: '<version_id from the list>',
        },
        when: 'a class enhancement',
        system: 'onprem',
        profile: 'changes',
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
        profile: 'model',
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
        profile: 'support',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'STYLE',
          object_name: 'ZDEMO',
        },
        when: 'a SAPscript form or text, on premise where the free-style data preview is served',
        system: 'onprem',
        profile: 'support',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'STANDARD_TEXT',
          object_name: 'ZDEMO',
        },
        when: 'a SAPscript form or text, on premise where the free-style data preview is served',
        system: 'onprem',
        profile: 'support',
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
        profile: 'support',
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
        profile: 'support',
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
        profile: 'model',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'SERVICE_DEFINITION',
          object_name: 'ZUI_DEMO',
        },
        profile: 'model',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DDL',
          object_name: 'ZC_DEMO',
        },
        profile: 'model',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'METADATA_EXTENSION',
          object_name: 'ZC_DEMO',
        },
        profile: 'model',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'BEHAVIOR_DEFINITION',
          object_name: 'ZC_DEMO',
        },
        profile: 'model',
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
        profile: 'changes',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          object_name: '<include from the list>',
          part: 'version_source',
          version_id: '<version_id from the list>',
        },
        when: 'a class enhancement',
        system: 'onprem',
        profile: 'changes',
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
    name: 'write-specification',
    title: 'Write a specification',
    group: 'read-code',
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
        profile: 'changes',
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
        profile: 'model',
      },
      {
        tool: 'GetTableType',
        args: {
          table_type_name: 'ZDEMO_TT',
        },
        profile: 'model',
      },
      {
        tool: 'GetDataElement',
        args: {
          data_element_name: 'ZDEMO_DTEL',
        },
        profile: 'model',
      },
      {
        tool: 'GetDomain',
        args: {
          domain_name: 'ZDEMO_DOM',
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
        tool: 'GetDdl',
        args: {
          ddl_name: 'ZI_DEMO',
        },
        profile: 'model',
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
        profile: 'changes',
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
        profile: 'model',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'TABLE_TYPE',
          object_name: 'ZDEMO_TT',
        },
        profile: 'model',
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
          object_type: 'DOMAIN',
          object_name: 'ZDEMO_DOM',
        },
        profile: 'model',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DDL',
          object_name: 'ZI_DEMO',
        },
        profile: 'model',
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
    group: 'read-code',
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
        profile: 'model',
      },
      {
        tool: 'GetDomain',
        args: {
          domain_name: 'ZDEMO_STATUS',
        },
        profile: 'model',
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
        profile: 'model',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'DOMAIN',
          object_name: 'ZDEMO_STATUS',
        },
        profile: 'model',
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
    group: 'read-code',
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
        profile: 'changes',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'include',
          object_name: '<include from the list>',
          version_id: '<version_id from the list>',
        },
        when: 'a class enhancement',
        system: 'onprem',
        profile: 'changes',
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
        profile: 'changes',
      },
      {
        tool: 'HandlerRead',
        args: {
          object_type: 'INCLUDE',
          object_name: '<include from the list>',
          part: 'version_source',
          version_id: '<version_id from the list>',
        },
        when: 'a class enhancement',
        system: 'onprem',
        profile: 'changes',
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
    name: 'find-authorization-checks',
    title: 'Which authorizations the code checks',
    group: 'read-code',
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
        profile: 'model',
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
        profile: 'changes',
      },
      {
        tool: 'GetObjectVersionSource',
        args: {
          object_type: 'access_control',
          object_name: 'ZDEMO_ACCESS',
          version_id: '<version_id from the list>',
        },
        profile: 'changes',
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
        profile: 'model',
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
        profile: 'changes',
      },
      ...COMPACT_BATCH_READ,
    ],
  },
];
