/**
 * The use case of `development` that deletes: with its calls the profile
 * holds the deletion of every type of object it creates.
 */
import { READING_MUCH } from '../readingPages.js';
import type { UseCase } from './types.js';

export const DELETE_OBJECTS: UseCase = {
  name: 'delete-objects',
  title: 'Delete objects',
  group: 'development',
  task: 'Delete objects nobody needs any more, the users among them before what they use, many of them by one script, and say what SAP refused to delete and why. It covers programs, includes, Adobe forms and check variants on premise; classes, interfaces, function groups, function modules, message classes, domains, data elements, structures, tables, table types, CDS views, metadata extensions, behavior definitions and their classes, service definitions, service bindings, the test classes of CDS views and packages. What still has users outside the list is named and left, as far as the tools find them: a use by a name put together at run time, or kept in a table, is not found.',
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
      'DeleteAdobeForm',
      'DeleteBehaviorDefinition',
      'DeleteBehaviorImplementation',
      'DeleteCdsUnitTest',
      'DeleteCheckVariant',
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
    { tool: 'SearchObject', args: { object_name: 'ZDEMO*' } },
    {
      tool: 'GetWhereUsed',
      args: { object_name: 'ZCL_DEMO', object_type: 'class' },
    },
    { tool: 'DeleteClass', args: { class_name: 'ZCL_DEMO' } },
    {
      tool: 'DeleteInterface',
      args: { interface_name: 'ZIF_DEMO' },
    },
    {
      tool: 'DeleteProgram',
      args: { program_name: 'ZDEMO' },
      system: 'onprem',
    },
    {
      tool: 'DeleteInclude',
      args: { include_name: 'ZDEMO_F01' },
      system: 'onprem',
    },
    {
      tool: 'DeleteFunctionGroup',
      args: { function_group_name: 'ZDEMO' },
    },
    {
      tool: 'DeleteFunctionModule',
      args: { function_group_name: 'ZDEMO', function_module_name: 'Z_DEMO' },
    },
    {
      tool: 'DeleteFunctionInclude',
      args: { function_group_name: 'ZDEMO', include_name: 'LZDEMOF01' },
    },
    {
      tool: 'DeleteMessageClass',
      args: { message_class_name: 'ZDEMO' },
    },
    {
      tool: 'DeleteDomain',
      args: { domain_name: 'ZDEMO_DOM' },
    },
    {
      tool: 'DeleteDataElement',
      args: { data_element_name: 'ZDEMO_DTEL' },
    },
    {
      tool: 'DeleteStructure',
      args: { structure_name: 'ZDEMO_S' },
    },
    {
      tool: 'DeleteTable',
      args: { table_name: 'ZDEMO_TAB' },
    },
    {
      tool: 'DeleteTableType',
      args: { table_type_name: 'ZDEMO_TT' },
    },
    { tool: 'DeleteDdl', args: { ddl_name: 'ZI_DEMO' } },
    {
      tool: 'DeleteMetadataExtension',
      args: { metadata_extension_name: 'ZC_DEMO' },
    },
    {
      tool: 'DeleteBehaviorDefinition',
      args: { behavior_definition_name: 'ZI_DEMO' },
    },
    {
      tool: 'DeleteBehaviorImplementation',
      args: { behavior_implementation_name: 'ZBP_I_DEMO' },
    },
    {
      tool: 'DeleteServiceDefinition',
      args: { service_definition_name: 'ZUI_DEMO' },
    },
    {
      tool: 'DeleteServiceBinding',
      args: { service_binding_name: 'ZUI_DEMO_O4' },
    },
    {
      tool: 'DeleteAdobeForm',
      args: { adobe_form_name: 'ZDEMO_FORM' },
      system: 'onprem',
    },
    {
      tool: 'DeleteCheckVariant',
      args: { check_variant_name: 'ZDEMO' },
      system: 'onprem',
    },
    { tool: 'DeleteCdsUnitTest', args: { class_name: 'ZCL_DEMO_CDS_TEST' } },
    {
      tool: 'DeletePackage',
      args: { package_name: 'ZDEMO' },
    },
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
        object_name: 'ZCL_DEMO',
        object_type: 'class',
      },
    },
    {
      tool: 'HandlerWrite',
      args: {
        action: 'delete_check',
        object_type: 'CLASS',
        object_name: 'ZCL_DEMO',
      },
    },
    {
      tool: 'HandlerWrite',
      args: {
        action: 'delete',
        object_type: 'CLASS',
        object_name: 'ZCL_DEMO',
      },
    },
  ],
};
