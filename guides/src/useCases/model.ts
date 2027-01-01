/**
 * The use cases of `model`: the goals of somebody who reads tables, views,
 * services and packages. The calls say which tools a goal
 * needs, each with one example its handler takes; which kinds it covers
 * stands in `task`, and the model decides how to go. A call that is another
 * profile's work carries that profile. A name in an argument is an example; a
 * value in angle brackets comes from an earlier answer.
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

/** The codes an outline and an include list take. */
const { CLASS } = COMPACT_SOURCE_PART_ADT_TYPES;

export const MODEL_USE_CASES: readonly UseCase[] = [
  {
    name: 'trace-field',
    title: 'Trace a field',
    group: 'model',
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
    group: 'model',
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
    group: 'model',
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
        profile: 'read-code',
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
    name: 'check-data',
    title: 'Check data against an assumption',
    group: 'model',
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
