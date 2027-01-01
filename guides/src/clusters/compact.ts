/**
 * The clusters of the compact tools, each member a tool with the value its
 * call dispatches on: the object type, or the action or operation where the
 * tool has one (`HandlerRead` by object type; `HandlerWrite` by action and object type).
 * Reading an object and changing it are two clusters; a write goes under
 * the lock of its object, so both are in one.
 */
import type { FamilyClusters } from './types.js';

export const COMPACT_CLUSTERS: FamilyClusters = {
  clusters: [
    // Changing one kind of object.
    // The local includes are written under the lock of the class.
    {
      name: 'change-class',
      members: [
        'HandlerWrite.lock.CLASS',
        'HandlerWrite.unlock.CLASS',
        'HandlerWrite.update.CLASS',
        'HandlerWrite.activate.CLASS',
      ],
      writes: [
        'HandlerWrite.lock.CLASS',
        'HandlerWrite.unlock.CLASS',
        'HandlerWrite.update.CLASS',
        'HandlerWrite.activate.CLASS',
      ],
    },
    {
      name: 'change-interface',
      members: [
        'HandlerWrite.lock.INTERFACE',
        'HandlerWrite.unlock.INTERFACE',
        'HandlerWrite.update.INTERFACE',
        'HandlerWrite.activate.INTERFACE',
      ],
      writes: [
        'HandlerWrite.lock.INTERFACE',
        'HandlerWrite.unlock.INTERFACE',
        'HandlerWrite.update.INTERFACE',
        'HandlerWrite.activate.INTERFACE',
      ],
    },
    {
      name: 'change-program',
      members: [
        'HandlerWrite.lock.PROGRAM',
        'HandlerWrite.unlock.PROGRAM',
        'HandlerWrite.update.PROGRAM',
        'HandlerWrite.activate.PROGRAM',
      ],
      writes: [
        'HandlerWrite.lock.PROGRAM',
        'HandlerWrite.unlock.PROGRAM',
        'HandlerWrite.update.PROGRAM',
        'HandlerWrite.activate.PROGRAM',
      ],
      onprem: [
        'HandlerWrite.lock.PROGRAM',
        'HandlerWrite.unlock.PROGRAM',
        'HandlerWrite.update.PROGRAM',
        'HandlerWrite.activate.PROGRAM',
      ],
    },
    {
      name: 'change-include',
      members: [
        'HandlerWrite.lock.INCLUDE',
        'HandlerWrite.unlock.INCLUDE',
        'HandlerWrite.update.INCLUDE',
        'HandlerWrite.activate.INCLUDE',
      ],
      writes: [
        'HandlerWrite.lock.INCLUDE',
        'HandlerWrite.unlock.INCLUDE',
        'HandlerWrite.update.INCLUDE',
        'HandlerWrite.activate.INCLUDE',
      ],
    },
    {
      name: 'change-function-module',
      members: [
        'HandlerWrite.lock.FUNCTION_MODULE',
        'HandlerWrite.unlock.FUNCTION_MODULE',
        'HandlerWrite.update.FUNCTION_MODULE',
        'HandlerWrite.activate.FUNCTION_MODULE',
      ],
      writes: [
        'HandlerWrite.lock.FUNCTION_MODULE',
        'HandlerWrite.unlock.FUNCTION_MODULE',
        'HandlerWrite.update.FUNCTION_MODULE',
        'HandlerWrite.activate.FUNCTION_MODULE',
      ],
    },
    {
      name: 'change-type-group',
      members: [
        'HandlerWrite.lock.TYPE_GROUP',
        'HandlerWrite.unlock.TYPE_GROUP',
        'HandlerWrite.update.TYPE_GROUP',
        'HandlerWrite.activate.TYPE_GROUP',
      ],
      writes: [
        'HandlerWrite.lock.TYPE_GROUP',
        'HandlerWrite.unlock.TYPE_GROUP',
        'HandlerWrite.update.TYPE_GROUP',
        'HandlerWrite.activate.TYPE_GROUP',
      ],
    },
    // An Adobe form's parts are written under one lock, metadata, layout,
    // then the data provider, and activated after the unlock.
    {
      name: 'change-adobe-form',
      members: [
        'HandlerWrite.lock.ADOBE_FORM',
        'HandlerWrite.unlock.ADOBE_FORM',
        'HandlerWrite.update.ADOBE_FORM',
        'HandlerWrite.activate.ADOBE_FORM',
      ],
      writes: [
        'HandlerWrite.lock.ADOBE_FORM',
        'HandlerWrite.unlock.ADOBE_FORM',
        'HandlerWrite.update.ADOBE_FORM',
        'HandlerWrite.activate.ADOBE_FORM',
      ],
    },
    {
      name: 'change-check-variant',
      members: [
        'HandlerWrite.lock.CHECK_VARIANT',
        'HandlerWrite.unlock.CHECK_VARIANT',
        'HandlerWrite.update.CHECK_VARIANT',
        'HandlerWrite.activate.CHECK_VARIANT',
      ],
      writes: [
        'HandlerWrite.lock.CHECK_VARIANT',
        'HandlerWrite.unlock.CHECK_VARIANT',
        'HandlerWrite.update.CHECK_VARIANT',
        'HandlerWrite.activate.CHECK_VARIANT',
      ],
    },
    {
      name: 'change-ddl',
      members: [
        'HandlerWrite.lock.DDL',
        'HandlerWrite.unlock.DDL',
        'HandlerWrite.update.DDL',
        'HandlerWrite.activate.DDL',
      ],
      writes: [
        'HandlerWrite.lock.DDL',
        'HandlerWrite.unlock.DDL',
        'HandlerWrite.update.DDL',
        'HandlerWrite.activate.DDL',
      ],
    },
    {
      name: 'change-metadata-extension',
      members: [
        'HandlerWrite.lock.METADATA_EXTENSION',
        'HandlerWrite.unlock.METADATA_EXTENSION',
        'HandlerWrite.update.METADATA_EXTENSION',
        'HandlerWrite.activate.METADATA_EXTENSION',
      ],
      writes: [
        'HandlerWrite.lock.METADATA_EXTENSION',
        'HandlerWrite.unlock.METADATA_EXTENSION',
        'HandlerWrite.update.METADATA_EXTENSION',
        'HandlerWrite.activate.METADATA_EXTENSION',
      ],
    },
    {
      name: 'change-behavior-definition',
      members: [
        'HandlerWrite.lock.BEHAVIOR_DEFINITION',
        'HandlerWrite.unlock.BEHAVIOR_DEFINITION',
        'HandlerWrite.update.BEHAVIOR_DEFINITION',
        'HandlerWrite.activate.BEHAVIOR_DEFINITION',
      ],
      writes: [
        'HandlerWrite.lock.BEHAVIOR_DEFINITION',
        'HandlerWrite.unlock.BEHAVIOR_DEFINITION',
        'HandlerWrite.update.BEHAVIOR_DEFINITION',
        'HandlerWrite.activate.BEHAVIOR_DEFINITION',
      ],
    },
    {
      name: 'change-behavior-implementation',
      members: [
        'HandlerWrite.lock.BEHAVIOR_IMPLEMENTATION',
        'HandlerWrite.unlock.BEHAVIOR_IMPLEMENTATION',
        'HandlerWrite.update.BEHAVIOR_IMPLEMENTATION',
        'HandlerWrite.activate.BEHAVIOR_IMPLEMENTATION',
      ],
      writes: [
        'HandlerWrite.lock.BEHAVIOR_IMPLEMENTATION',
        'HandlerWrite.unlock.BEHAVIOR_IMPLEMENTATION',
        'HandlerWrite.update.BEHAVIOR_IMPLEMENTATION',
        'HandlerWrite.activate.BEHAVIOR_IMPLEMENTATION',
      ],
    },
    {
      name: 'change-service-definition',
      members: [
        'HandlerWrite.lock.SERVICE_DEFINITION',
        'HandlerWrite.unlock.SERVICE_DEFINITION',
        'HandlerWrite.update.SERVICE_DEFINITION',
        'HandlerWrite.activate.SERVICE_DEFINITION',
      ],
      writes: [
        'HandlerWrite.lock.SERVICE_DEFINITION',
        'HandlerWrite.unlock.SERVICE_DEFINITION',
        'HandlerWrite.update.SERVICE_DEFINITION',
        'HandlerWrite.activate.SERVICE_DEFINITION',
      ],
    },
    {
      name: 'change-service-binding',
      members: [
        'HandlerWrite.lock.SERVICE_BINDING',
        'HandlerWrite.unlock.SERVICE_BINDING',
        'HandlerWrite.update.SERVICE_BINDING',
        'HandlerWrite.activate.SERVICE_BINDING',
      ],
      writes: [
        'HandlerWrite.lock.SERVICE_BINDING',
        'HandlerWrite.unlock.SERVICE_BINDING',
        'HandlerWrite.update.SERVICE_BINDING',
        'HandlerWrite.activate.SERVICE_BINDING',
      ],
    },
    {
      // The technical settings are activated with their table.
      name: 'change-table',
      members: [
        'HandlerWrite.lock.TABLE',
        'HandlerWrite.unlock.TABLE',
        'HandlerWrite.update.TABLE',
        'HandlerWrite.lock.TABLE_SETTINGS',
        'HandlerWrite.unlock.TABLE_SETTINGS',
        'HandlerWrite.update.TABLE_SETTINGS',
        'HandlerWrite.activate.TABLE',
      ],
      writes: [
        'HandlerWrite.lock.TABLE',
        'HandlerWrite.unlock.TABLE',
        'HandlerWrite.update.TABLE',
        'HandlerWrite.lock.TABLE_SETTINGS',
        'HandlerWrite.unlock.TABLE_SETTINGS',
        'HandlerWrite.update.TABLE_SETTINGS',
        'HandlerWrite.activate.TABLE',
      ],
    },
    {
      name: 'change-structure',
      members: [
        'HandlerWrite.lock.STRUCTURE',
        'HandlerWrite.unlock.STRUCTURE',
        'HandlerWrite.update.STRUCTURE',
        'HandlerWrite.activate.STRUCTURE',
      ],
      writes: [
        'HandlerWrite.lock.STRUCTURE',
        'HandlerWrite.unlock.STRUCTURE',
        'HandlerWrite.update.STRUCTURE',
        'HandlerWrite.activate.STRUCTURE',
      ],
    },
    {
      name: 'change-table-type',
      members: [
        'HandlerWrite.lock.TABLE_TYPE',
        'HandlerWrite.unlock.TABLE_TYPE',
        'HandlerWrite.update.TABLE_TYPE',
        'HandlerWrite.activate.TABLE_TYPE',
      ],
      writes: [
        'HandlerWrite.lock.TABLE_TYPE',
        'HandlerWrite.unlock.TABLE_TYPE',
        'HandlerWrite.update.TABLE_TYPE',
        'HandlerWrite.activate.TABLE_TYPE',
      ],
    },
    {
      name: 'change-data-element',
      members: [
        'HandlerWrite.lock.DATA_ELEMENT',
        'HandlerWrite.unlock.DATA_ELEMENT',
        'HandlerWrite.update.DATA_ELEMENT',
        'HandlerWrite.activate.DATA_ELEMENT',
      ],
      writes: [
        'HandlerWrite.lock.DATA_ELEMENT',
        'HandlerWrite.unlock.DATA_ELEMENT',
        'HandlerWrite.update.DATA_ELEMENT',
        'HandlerWrite.activate.DATA_ELEMENT',
      ],
    },
    {
      name: 'change-domain',
      members: [
        'HandlerWrite.lock.DOMAIN',
        'HandlerWrite.unlock.DOMAIN',
        'HandlerWrite.update.DOMAIN',
        'HandlerWrite.activate.DOMAIN',
      ],
      writes: [
        'HandlerWrite.lock.DOMAIN',
        'HandlerWrite.unlock.DOMAIN',
        'HandlerWrite.update.DOMAIN',
        'HandlerWrite.activate.DOMAIN',
      ],
    },
    {
      name: 'change-package',
      members: [
        'HandlerWrite.lock.PACKAGE',
        'HandlerWrite.unlock.PACKAGE',
        'HandlerWrite.update.PACKAGE',
        'HandlerWrite.activate.PACKAGE',
      ],
      writes: [
        'HandlerWrite.lock.PACKAGE',
        'HandlerWrite.unlock.PACKAGE',
        'HandlerWrite.update.PACKAGE',
        'HandlerWrite.activate.PACKAGE',
      ],
    },
    {
      name: 'change-class-text-elements',
      members: [
        'HandlerWrite.lock.CLASS_TEXT_ELEMENTS',
        'HandlerWrite.unlock.CLASS_TEXT_ELEMENTS',
        'HandlerWrite.update.CLASS_TEXT_ELEMENTS',
        'HandlerWrite.activate.CLASS_TEXT_ELEMENTS',
      ],
      writes: [
        'HandlerWrite.lock.CLASS_TEXT_ELEMENTS',
        'HandlerWrite.unlock.CLASS_TEXT_ELEMENTS',
        'HandlerWrite.update.CLASS_TEXT_ELEMENTS',
        'HandlerWrite.activate.CLASS_TEXT_ELEMENTS',
      ],
    },
    {
      name: 'change-program-text-elements',
      members: [
        'HandlerWrite.lock.PROGRAM_TEXT_ELEMENTS',
        'HandlerWrite.unlock.PROGRAM_TEXT_ELEMENTS',
        'HandlerWrite.update.PROGRAM_TEXT_ELEMENTS',
        'HandlerWrite.activate.PROGRAM_TEXT_ELEMENTS',
      ],
      writes: [
        'HandlerWrite.lock.PROGRAM_TEXT_ELEMENTS',
        'HandlerWrite.unlock.PROGRAM_TEXT_ELEMENTS',
        'HandlerWrite.update.PROGRAM_TEXT_ELEMENTS',
        'HandlerWrite.activate.PROGRAM_TEXT_ELEMENTS',
      ],
    },
    {
      name: 'change-function-group-text-elements',
      members: [
        'HandlerWrite.lock.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerWrite.unlock.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerWrite.update.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerWrite.activate.FUNCTION_GROUP_TEXT_ELEMENTS',
      ],
      writes: [
        'HandlerWrite.lock.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerWrite.unlock.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerWrite.update.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerWrite.activate.FUNCTION_GROUP_TEXT_ELEMENTS',
      ],
    },
    // The description of the group, and an include of it: the include is
    // locked by itself and written as a part of the group, by the one update
    // of the group (its description or `part` `edits`); it is activated with
    // the group and the group's main program, an include too.
    {
      name: 'change-function-group',
      members: [
        'HandlerWrite.lock.FUNCTION_GROUP',
        'HandlerWrite.unlock.FUNCTION_GROUP',
        'HandlerWrite.lock.FUNCTION_INCLUDE',
        'HandlerWrite.unlock.FUNCTION_INCLUDE',
        'HandlerWrite.update.FUNCTION_GROUP',
        'HandlerWrite.activate.FUNCTION_GROUP',
        'HandlerWrite.activate.FUGR/I',
      ],
      writes: [
        'HandlerWrite.lock.FUNCTION_GROUP',
        'HandlerWrite.unlock.FUNCTION_GROUP',
        'HandlerWrite.lock.FUNCTION_INCLUDE',
        'HandlerWrite.unlock.FUNCTION_INCLUDE',
        'HandlerWrite.update.FUNCTION_GROUP',
        'HandlerWrite.activate.FUNCTION_GROUP',
        'HandlerWrite.activate.FUGR/I',
      ],
    },
    // Deleting one kind of object.
    {
      name: 'delete-package',
      members: [
        'HandlerWrite.delete_check.PACKAGE',
        'HandlerWrite.delete.PACKAGE',
      ],
      writes: ['HandlerWrite.delete.PACKAGE'],
    },
    {
      name: 'delete-domain',
      members: [
        'HandlerWrite.delete_check.DOMAIN',
        'HandlerWrite.delete.DOMAIN',
      ],
      writes: ['HandlerWrite.delete.DOMAIN'],
    },
    {
      name: 'delete-data-element',
      members: [
        'HandlerWrite.delete_check.DATA_ELEMENT',
        'HandlerWrite.delete.DATA_ELEMENT',
      ],
      writes: ['HandlerWrite.delete.DATA_ELEMENT'],
    },
    {
      name: 'delete-table',
      members: ['HandlerWrite.delete_check.TABLE', 'HandlerWrite.delete.TABLE'],
      writes: ['HandlerWrite.delete.TABLE'],
    },
    {
      name: 'delete-structure',
      members: [
        'HandlerWrite.delete_check.STRUCTURE',
        'HandlerWrite.delete.STRUCTURE',
      ],
      writes: ['HandlerWrite.delete.STRUCTURE'],
    },
    {
      name: 'delete-table-type',
      members: [
        'HandlerWrite.delete_check.TABLE_TYPE',
        'HandlerWrite.delete.TABLE_TYPE',
      ],
      writes: ['HandlerWrite.delete.TABLE_TYPE'],
    },
    {
      name: 'delete-ddl',
      members: ['HandlerWrite.delete_check.DDL', 'HandlerWrite.delete.DDL'],
      writes: ['HandlerWrite.delete.DDL'],
    },
    {
      name: 'delete-service-definition',
      members: [
        'HandlerWrite.delete_check.SERVICE_DEFINITION',
        'HandlerWrite.delete.SERVICE_DEFINITION',
      ],
      writes: ['HandlerWrite.delete.SERVICE_DEFINITION'],
    },
    {
      name: 'delete-service-binding',
      members: [
        'HandlerWrite.delete_check.SERVICE_BINDING',
        'HandlerWrite.delete.SERVICE_BINDING',
      ],
      writes: ['HandlerWrite.delete.SERVICE_BINDING'],
    },
    {
      name: 'delete-class',
      members: ['HandlerWrite.delete_check.CLASS', 'HandlerWrite.delete.CLASS'],
      writes: ['HandlerWrite.delete.CLASS'],
    },
    {
      name: 'delete-cds-unit-test',
      members: [
        'HandlerWrite.delete_check.CDS_UNIT_TEST',
        'HandlerWrite.delete.CDS_UNIT_TEST',
      ],
      writes: ['HandlerWrite.delete.CDS_UNIT_TEST'],
    },
    {
      name: 'delete-program',
      members: [
        'HandlerWrite.delete_check.PROGRAM',
        'HandlerWrite.delete.PROGRAM',
      ],
      writes: ['HandlerWrite.delete.PROGRAM'],
      onprem: ['HandlerWrite.delete.PROGRAM'],
    },
    {
      name: 'delete-include',
      members: [
        'HandlerWrite.delete_check.INCLUDE',
        'HandlerWrite.delete.INCLUDE',
      ],
      writes: ['HandlerWrite.delete.INCLUDE'],
      onprem: ['HandlerWrite.delete.INCLUDE'],
    },
    {
      name: 'delete-interface',
      members: [
        'HandlerWrite.delete_check.INTERFACE',
        'HandlerWrite.delete.INTERFACE',
      ],
      writes: ['HandlerWrite.delete.INTERFACE'],
    },
    {
      name: 'delete-function-group',
      members: [
        'HandlerWrite.delete_check.FUNCTION_GROUP',
        'HandlerWrite.delete.FUNCTION_GROUP',
      ],
      writes: ['HandlerWrite.delete.FUNCTION_GROUP'],
    },
    {
      name: 'delete-function-module',
      members: [
        'HandlerWrite.delete_check.FUNCTION_MODULE',
        'HandlerWrite.delete.FUNCTION_MODULE',
      ],
      writes: ['HandlerWrite.delete.FUNCTION_MODULE'],
    },
    {
      name: 'delete-behavior-definition',
      members: [
        'HandlerWrite.delete_check.BEHAVIOR_DEFINITION',
        'HandlerWrite.delete.BEHAVIOR_DEFINITION',
      ],
      writes: ['HandlerWrite.delete.BEHAVIOR_DEFINITION'],
    },
    {
      name: 'delete-behavior-implementation',
      members: [
        'HandlerWrite.delete_check.BEHAVIOR_IMPLEMENTATION',
        'HandlerWrite.delete.BEHAVIOR_IMPLEMENTATION',
      ],
      writes: ['HandlerWrite.delete.BEHAVIOR_IMPLEMENTATION'],
    },
    {
      name: 'delete-metadata-extension',
      members: [
        'HandlerWrite.delete_check.METADATA_EXTENSION',
        'HandlerWrite.delete.METADATA_EXTENSION',
      ],
      writes: ['HandlerWrite.delete.METADATA_EXTENSION'],
    },
    {
      name: 'delete-message-class',
      members: [
        'HandlerWrite.delete_check.MESSAGE_CLASS',
        'HandlerWrite.delete.MESSAGE_CLASS',
      ],
      writes: ['HandlerWrite.delete.MESSAGE_CLASS'],
    },
    // Checks and tests.
    {
      name: 'run-atc',
      members: [
        'HandlerRun.atc_run',
        'HandlerTest.atc_status',
        'HandlerTest.atc_findings',
      ],
    },
    {
      name: 'stored-atc-results',
      members: ['HandlerTest.atc_results', 'HandlerTest.atc_result'],
    },
    // What a run can check: the system's variant, the variants, the checks.
    {
      name: 'atc-setup',
      members: [
        'HandlerTest.atc_customizing',
        'HandlerTest.atc_variants',
        'HandlerTest.atc_checks',
      ],
    },
    {
      name: 'run-unit-tests',
      members: [
        'HandlerRun.unit_run',
        'HandlerTest.unit_status',
        'HandlerTest.unit_result',
      ],
    },
    // A CDS view's unit tests: written, run and read as one, as core's
    // cds-unit-tests (owner, 2026-12-26); deleting one is a cluster of its own.
    {
      name: 'cds-unit-tests',
      members: [
        'HandlerWrite.create.CDS_UNIT_TEST',
        'HandlerWrite.update.CDS_UNIT_TEST',
        'HandlerTest.cds_status',
        'HandlerTest.cds_result',
      ],
      writes: [
        'HandlerWrite.create.CDS_UNIT_TEST',
        'HandlerWrite.update.CDS_UNIT_TEST',
      ],
    },
    // Runs, dumps and traces.
    {
      name: 'background-runs',
      members: [
        'HandlerScript.run_get',
        'HandlerScript.run_list',
        'HandlerScript.run_discard',
      ],
    },
    { name: 'read-dumps', members: ['HandlerFeed.list', 'HandlerFeed.view'] },
    {
      name: 'read-profiler-traces',
      members: ['HandlerRead.RUNTIME_PROFILE'],
    },
    // The debugger: reading a stopped program, and interfering with it, are two.
    {
      name: 'debug',
      members: [
        'HandlerDebug.set_breakpoints',
        'HandlerDebug.list_breakpoints',
        'HandlerDebug.delete_breakpoint',
        'HandlerDebug.listen',
        'HandlerDebug.stop_listener',
        'HandlerDebug.attach',
        'HandlerDebug.detach_debugger',
        'HandlerDebug.end',
        'HandlerDebug.get_stack',
        'HandlerDebug.get_variables',
        'HandlerDebug.get_child_variables',
        'HandlerDebug.step_into',
        'HandlerDebug.step_over',
        'HandlerDebug.step_return',
        'HandlerDebug.step_continue',
        'HandlerDebug.set_stack_position',
      ],
    },
    {
      name: 'debug-watchpoints',
      members: [
        'HandlerDebug.create_watchpoint',
        'HandlerDebug.list_watchpoints',
        'HandlerDebug.delete_watchpoint',
      ],
    },
    {
      name: 'debug-batch',
      members: [
        'HandlerDebug.batch_begin',
        'HandlerDebug.batch_end',
        'HandlerDebug.batch_answers',
      ],
    },
    // Steps with the operations of the cluster debug.
    {
      name: 'debug-amdp',
      members: [
        'HandlerDebug.start',
        'HandlerDebug.get_events',
        'HandlerDebug.stop',
        'HandlerDebug.sync_breakpoints',
        'HandlerDebug.get_data_preview',
      ],
    },
    // abapGit.
    {
      name: 'abapgit-link',
      members: ['HandlerAbapGit.external_repo', 'HandlerAbapGit.link'],
      writes: ['HandlerAbapGit.link'],
    },
    {
      name: 'abapgit-push',
      members: ['HandlerAbapGit.staging', 'HandlerAbapGit.push'],
      writes: ['HandlerAbapGit.push'],
    },
    // Scripts, resources and sessions.
    {
      name: 'script-runs',
      members: [
        'HandlerScript.run',
        'HandlerScript.get',
        'HandlerScript.list',
        'HandlerScript.stop',
      ],
    },
    {
      name: 'resources',
      members: [
        'HandlerResource.read',
        'HandlerResource.write',
        'HandlerResource.list',
        'HandlerResource.discard',
      ],
    },
    {
      name: 'batch',
      members: [
        'HandlerBatch.begin',
        'HandlerBatch.end',
        'HandlerBatch.answers',
      ],
    },
    {
      name: 'long-session',
      members: ['HandlerSession.open', 'HandlerSession.close'],
    },
    {
      name: 'leftover-sessions',
      members: [
        'HandlerSession.leftover_list',
        'HandlerSession.leftover_logoff',
      ],
    },
  ],
  alone: [
    // Reading one object.
    'HandlerRead.CLASS',
    'HandlerRead.CLASS_TEXT_ELEMENTS',
    'HandlerRead.INTERFACE',
    'HandlerRead.PROGRAM',
    'HandlerRead.INCLUDE',
    'HandlerRead.PROGRAM_TEXT_ELEMENTS',
    'HandlerRead.FUNCTION_GROUP',
    'HandlerRead.FUNCTION_MODULE',
    'HandlerRead.FUNCTION_GROUP_TEXT_ELEMENTS',
    'HandlerRead.TYPE_GROUP',
    'HandlerRead.ADOBE_FORM',
    'HandlerRead.DDL',
    'HandlerRead.METADATA_EXTENSION',
    'HandlerRead.BEHAVIOR_DEFINITION',
    'HandlerRead.BEHAVIOR_IMPLEMENTATION',
    'HandlerRead.SERVICE_DEFINITION',
    'HandlerRead.SERVICE_BINDING',
    'HandlerRead.TABLE',
    'HandlerRead.TABLE_SETTINGS',
    'HandlerRead.STRUCTURE',
    'HandlerRead.TABLE_TYPE',
    'HandlerRead.DATA_ELEMENT',
    'HandlerRead.DOMAIN',
    'HandlerRead.MESSAGE_CLASS',
    'HandlerRead.MESSAGE_CLASS_MESSAGE',
    'HandlerRead.PACKAGE',
    'HandlerRead.TRANSPORT',
    'HandlerRead.ENHANCEMENT_IMPLEMENTATION',
    'HandlerRead.ENHANCEMENT_SPOT',
    // Read through their versions alone.
    'HandlerRead.ACCESS_CONTROL',
    'HandlerRead.TRANSFORMATION',
    // Finding and describing objects.
    'HandlerSearch.search_object',
    'HandlerSearch.search_source',
    'HandlerSearch.where_used',
    'HandlerSearch.package_tree',
    'HandlerSearch.transports',
    'HandlerSearch.keyword_documentation',
    'HandlerSearch.inactive_objects',
    'HandlerRead.TRANSACTION',
    'HandlerSearch.adt_types',
    'HandlerSearch.describe',
    'HandlerSearch.object_list',
    'HandlerSearch.structures',
    'HandlerSearch.type_info',
    'HandlerSearch.browse',
    // Checking an object's syntax: a read, of use by itself.
    'HandlerTest.syntax',
    // Data.
    'HandlerGetData',
    // SAPscript texts: decoded lines, nothing else reads them.
    'HandlerRead.FORM',
    'HandlerRead.STYLE',
    'HandlerRead.STANDARD_TEXT',
    'HandlerRead.LONG_TEXT',
    // Application logs: decoded messages, nothing else reads them.
    'HandlerRead.APPLICATION_LOG',
    // Program variants: decoded values, nothing else reads them.
    'HandlerRead.PROGRAM_VARIANT',
    // ATC check variants with their checks, on premise.
    'HandlerRead.CHECK_VARIANT',
    // Creating.
    'HandlerWrite.create.CLASS',
    'HandlerWrite.create.INTERFACE',
    'HandlerWrite.create.PROGRAM',
    'HandlerWrite.create.INCLUDE',
    'HandlerWrite.create.FUNCTION_GROUP',
    'HandlerWrite.create.FUNCTION_MODULE',
    'HandlerWrite.create.TYPE_GROUP',
    'HandlerWrite.create.ADOBE_FORM',
    'HandlerWrite.create.CHECK_VARIANT',
    'HandlerWrite.create.DDL',
    'HandlerWrite.create.METADATA_EXTENSION',
    'HandlerWrite.create.BEHAVIOR_DEFINITION',
    'HandlerWrite.create.BEHAVIOR_IMPLEMENTATION',
    'HandlerWrite.create.SERVICE_DEFINITION',
    'HandlerWrite.create.SERVICE_BINDING',
    'HandlerWrite.create.TABLE',
    'HandlerWrite.create.STRUCTURE',
    'HandlerWrite.create.TABLE_TYPE',
    'HandlerWrite.create.DATA_ELEMENT',
    'HandlerWrite.create.DOMAIN',
    'HandlerWrite.create.MESSAGE_CLASS',
    'HandlerWrite.create.MESSAGE_CLASS_MESSAGE',
    'HandlerWrite.create.PACKAGE',
    'HandlerWrite.validate.CLASS',
    'HandlerWrite.validate.INTERFACE',
    'HandlerWrite.validate.PROGRAM',
    'HandlerWrite.validate.INCLUDE',
    'HandlerWrite.validate.FUNCTION_GROUP',
    'HandlerWrite.validate.FUNCTION_MODULE',
    'HandlerWrite.validate.TYPE_GROUP',
    'HandlerWrite.validate.ADOBE_FORM',
    'HandlerWrite.validate.CHECK_VARIANT',
    'HandlerWrite.validate.DDL',
    'HandlerWrite.validate.METADATA_EXTENSION',
    'HandlerWrite.validate.BEHAVIOR_DEFINITION',
    'HandlerWrite.validate.BEHAVIOR_IMPLEMENTATION',
    'HandlerWrite.validate.SERVICE_BINDING',
    'HandlerWrite.validate.TABLE',
    'HandlerWrite.validate.STRUCTURE',
    'HandlerWrite.validate.TABLE_TYPE',
    'HandlerWrite.validate.DATA_ELEMENT',
    'HandlerWrite.validate.DOMAIN',
    'HandlerWrite.validate.PACKAGE',
    'HandlerWrite.binding_types',
    // An activation's run: its status and its results.
    'HandlerWrite.activation_status',
    'HandlerWrite.activation_results',
    // Written under locks of their own.
    'HandlerWrite.update.MESSAGE_CLASS',
    'HandlerWrite.update.MESSAGE_CLASS_MESSAGE',
    // Deletions without a deletion check.
    'HandlerWrite.delete.TYPE_GROUP',
    'HandlerWrite.delete.ADOBE_FORM',
    'HandlerWrite.delete.CHECK_VARIANT',
    'HandlerWrite.delete.MESSAGE_CLASS_MESSAGE',
    // Transports.
    'HandlerTransport.create_request',
    'HandlerTransport.create_task',
    'HandlerTransport.add_object',
    'HandlerTransport.remove_object',
    'HandlerTransport.move_objects',
    'HandlerTransport.sort_and_compress',
    // Running a class or a report.
    'HandlerRun.run',
    'HandlerRun.schedule',
    // The debugger, beside its clusters.
    'HandlerDebug.set_variable_value',
    'HandlerDebug.terminate_debuggee',
    'HandlerDebug.check_listener',
    'HandlerDebug.set_debugger_settings',
    'HandlerDebug.terminate_debugger',
    'HandlerDebug.delete_debuggee',
    'HandlerDebug.step_run_to_line',
    'HandlerDebug.step_jump_to_line',
    'HandlerDebug.get_memory_sizes',
    'HandlerDebug.create_memory_snapshot',
    // abapGit.
    'HandlerAbapGit.repos',
    'HandlerAbapGit.checks',
    'HandlerAbapGit.file',
    'HandlerAbapGit.modified_objects',
    'HandlerAbapGit.error_log',
    'HandlerAbapGit.pull',
    'HandlerAbapGit.switch_branch',
    'HandlerAbapGit.unlink',
  ],
  debugOnly: [
    'HandlerDebug.set_variable_value',
    'HandlerDebug.terminate_debuggee',
  ],

  // An activation answers a run id where it is started as a run.
  runs: [
    {
      starts: 'HandlerWrite.activate',
      readBy: 'HandlerWrite.activation_results',
    },
  ],
};
