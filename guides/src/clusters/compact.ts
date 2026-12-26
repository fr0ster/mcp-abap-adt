/**
 * The clusters of the compact tools, each member a tool with the value its
 * call dispatches on: the object type, or the action or operation where the
 * tool has one (`HandlerVersionHistory` and `HandlerLock` by object type).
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
        'HandlerLock.CLASS',
        'HandlerUpdate.CLASS',
        'HandlerUpdate.LOCAL_DEFINITIONS',
        'HandlerUpdate.LOCAL_TYPES',
        'HandlerUpdate.LOCAL_MACROS',
        'HandlerUpdate.LOCAL_TEST_CLASS',
        'HandlerUpdatePartial.CLASS',
        'HandlerCheckRun.CLASS',
        'HandlerActivate.CLASS',
      ],
      writes: [
        'HandlerLock.CLASS',
        'HandlerUpdate.CLASS',
        'HandlerUpdate.LOCAL_DEFINITIONS',
        'HandlerUpdate.LOCAL_TYPES',
        'HandlerUpdate.LOCAL_MACROS',
        'HandlerUpdate.LOCAL_TEST_CLASS',
        'HandlerUpdatePartial.CLASS',
        'HandlerActivate.CLASS',
      ],
    },
    {
      name: 'change-interface',
      members: [
        'HandlerLock.INTERFACE',
        'HandlerUpdate.INTERFACE',
        'HandlerUpdatePartial.INTERFACE',
        'HandlerCheckRun.INTERFACE',
        'HandlerActivate.INTERFACE',
      ],
      writes: [
        'HandlerLock.INTERFACE',
        'HandlerUpdate.INTERFACE',
        'HandlerUpdatePartial.INTERFACE',
        'HandlerActivate.INTERFACE',
      ],
    },
    {
      name: 'change-program',
      members: [
        'HandlerLock.PROGRAM',
        'HandlerUpdate.PROGRAM',
        'HandlerUpdatePartial.PROGRAM',
        'HandlerCheckRun.PROGRAM',
        'HandlerActivate.PROGRAM',
      ],
      writes: [
        'HandlerLock.PROGRAM',
        'HandlerUpdate.PROGRAM',
        'HandlerUpdatePartial.PROGRAM',
        'HandlerActivate.PROGRAM',
      ],
      onprem: [
        'HandlerLock.PROGRAM',
        'HandlerUpdate.PROGRAM',
        'HandlerUpdatePartial.PROGRAM',
        'HandlerActivate.PROGRAM',
      ],
    },
    {
      name: 'change-include',
      members: [
        'HandlerLock.INCLUDE',
        'HandlerUpdate.INCLUDE',
        'HandlerUpdatePartial.INCLUDE',
        'HandlerActivate.INCLUDE',
      ],
      writes: [
        'HandlerLock.INCLUDE',
        'HandlerUpdate.INCLUDE',
        'HandlerUpdatePartial.INCLUDE',
        'HandlerActivate.INCLUDE',
      ],
    },
    {
      name: 'change-function-module',
      members: [
        'HandlerLock.FUNCTION_MODULE',
        'HandlerUpdate.FUNCTION_MODULE',
        'HandlerUpdatePartial.FUNCTION_MODULE',
        'HandlerCheckRun.FUNCTION_MODULE',
        'HandlerActivate.FUNCTION_MODULE',
      ],
      writes: [
        'HandlerLock.FUNCTION_MODULE',
        'HandlerUpdate.FUNCTION_MODULE',
        'HandlerUpdatePartial.FUNCTION_MODULE',
        'HandlerActivate.FUNCTION_MODULE',
      ],
    },
    {
      name: 'change-type-group',
      members: [
        'HandlerLock.TYPE_GROUP',
        'HandlerUpdate.TYPE_GROUP',
        'HandlerActivate.TYPE_GROUP',
      ],
      writes: [
        'HandlerLock.TYPE_GROUP',
        'HandlerUpdate.TYPE_GROUP',
        'HandlerActivate.TYPE_GROUP',
      ],
    },
    // An Adobe form's parts are written under one lock, metadata, layout,
    // then the data provider, and activated after the unlock.
    {
      name: 'change-adobe-form',
      members: [
        'HandlerLock.ADOBE_FORM',
        'HandlerUpdate.ADOBE_FORM',
        'HandlerActivate.ADOBE_FORM',
      ],
      writes: [
        'HandlerLock.ADOBE_FORM',
        'HandlerUpdate.ADOBE_FORM',
        'HandlerActivate.ADOBE_FORM',
      ],
    },
    {
      name: 'change-ddl',
      members: [
        'HandlerLock.DDL',
        'HandlerUpdate.DDL',
        'HandlerCheckRun.DDL',
        'HandlerActivate.DDL',
      ],
      writes: ['HandlerLock.DDL', 'HandlerUpdate.DDL', 'HandlerActivate.DDL'],
    },
    {
      name: 'change-metadata-extension',
      members: [
        'HandlerLock.METADATA_EXTENSION',
        'HandlerUpdate.METADATA_EXTENSION',
        'HandlerCheckRun.METADATA_EXTENSION',
        'HandlerActivate.METADATA_EXTENSION',
      ],
      writes: [
        'HandlerLock.METADATA_EXTENSION',
        'HandlerUpdate.METADATA_EXTENSION',
        'HandlerActivate.METADATA_EXTENSION',
      ],
    },
    {
      name: 'change-behavior-definition',
      members: [
        'HandlerLock.BEHAVIOR_DEFINITION',
        'HandlerUpdate.BEHAVIOR_DEFINITION',
        'HandlerCheckRun.BEHAVIOR_DEFINITION',
        'HandlerActivate.BEHAVIOR_DEFINITION',
      ],
      writes: [
        'HandlerLock.BEHAVIOR_DEFINITION',
        'HandlerUpdate.BEHAVIOR_DEFINITION',
        'HandlerActivate.BEHAVIOR_DEFINITION',
      ],
    },
    {
      name: 'change-behavior-implementation',
      members: [
        'HandlerLock.BEHAVIOR_IMPLEMENTATION',
        'HandlerUpdate.BEHAVIOR_IMPLEMENTATION',
        'HandlerActivate.BEHAVIOR_IMPLEMENTATION',
      ],
      writes: [
        'HandlerLock.BEHAVIOR_IMPLEMENTATION',
        'HandlerUpdate.BEHAVIOR_IMPLEMENTATION',
        'HandlerActivate.BEHAVIOR_IMPLEMENTATION',
      ],
    },
    {
      name: 'change-service-definition',
      members: [
        'HandlerLock.SERVICE_DEFINITION',
        'HandlerUpdate.SERVICE_DEFINITION',
        'HandlerActivate.SERVICE_DEFINITION',
      ],
      writes: [
        'HandlerLock.SERVICE_DEFINITION',
        'HandlerUpdate.SERVICE_DEFINITION',
        'HandlerActivate.SERVICE_DEFINITION',
      ],
    },
    {
      name: 'change-service-binding',
      members: [
        'HandlerLock.SERVICE_BINDING',
        'HandlerUpdate.SERVICE_BINDING',
        'HandlerActivate.SERVICE_BINDING',
      ],
      writes: [
        'HandlerLock.SERVICE_BINDING',
        'HandlerUpdate.SERVICE_BINDING',
        'HandlerActivate.SERVICE_BINDING',
      ],
    },
    {
      // The technical settings are activated with their table.
      name: 'change-table',
      members: [
        'HandlerLock.TABLE',
        'HandlerUpdate.TABLE',
        'HandlerLock.TABLE_SETTINGS',
        'HandlerUpdate.TABLE_SETTINGS',
        'HandlerCheckRun.TABLE',
        'HandlerActivate.TABLE',
      ],
      writes: [
        'HandlerLock.TABLE',
        'HandlerUpdate.TABLE',
        'HandlerLock.TABLE_SETTINGS',
        'HandlerUpdate.TABLE_SETTINGS',
        'HandlerActivate.TABLE',
      ],
    },
    {
      name: 'change-structure',
      members: [
        'HandlerLock.STRUCTURE',
        'HandlerUpdate.STRUCTURE',
        'HandlerCheckRun.STRUCTURE',
        'HandlerActivate.STRUCTURE',
      ],
      writes: [
        'HandlerLock.STRUCTURE',
        'HandlerUpdate.STRUCTURE',
        'HandlerActivate.STRUCTURE',
      ],
    },
    {
      name: 'change-table-type',
      members: [
        'HandlerLock.TABLE_TYPE',
        'HandlerUpdate.TABLE_TYPE',
        'HandlerCheckRun.TABLE_TYPE',
        'HandlerActivate.TABLE_TYPE',
      ],
      writes: [
        'HandlerLock.TABLE_TYPE',
        'HandlerUpdate.TABLE_TYPE',
        'HandlerActivate.TABLE_TYPE',
      ],
    },
    {
      name: 'change-data-element',
      members: [
        'HandlerLock.DATA_ELEMENT',
        'HandlerUpdate.DATA_ELEMENT',
        'HandlerCheckRun.DATA_ELEMENT',
        'HandlerActivate.DATA_ELEMENT',
      ],
      writes: [
        'HandlerLock.DATA_ELEMENT',
        'HandlerUpdate.DATA_ELEMENT',
        'HandlerActivate.DATA_ELEMENT',
      ],
    },
    {
      name: 'change-domain',
      members: [
        'HandlerLock.DOMAIN',
        'HandlerUpdate.DOMAIN',
        'HandlerCheckRun.DOMAIN',
        'HandlerActivate.DOMAIN',
      ],
      writes: [
        'HandlerLock.DOMAIN',
        'HandlerUpdate.DOMAIN',
        'HandlerActivate.DOMAIN',
      ],
    },
    {
      name: 'change-package',
      members: [
        'HandlerLock.PACKAGE',
        'HandlerUpdate.PACKAGE',
        'HandlerCheckRun.PACKAGE',
        'HandlerActivate.PACKAGE',
      ],
      writes: [
        'HandlerLock.PACKAGE',
        'HandlerUpdate.PACKAGE',
        'HandlerActivate.PACKAGE',
      ],
    },
    {
      name: 'change-class-text-elements',
      members: [
        'HandlerLock.CLASS_TEXT_ELEMENTS',
        'HandlerUpdate.CLASS_TEXT_ELEMENTS',
        'HandlerActivate.CLASS_TEXT_ELEMENTS',
      ],
      writes: [
        'HandlerLock.CLASS_TEXT_ELEMENTS',
        'HandlerUpdate.CLASS_TEXT_ELEMENTS',
        'HandlerActivate.CLASS_TEXT_ELEMENTS',
      ],
    },
    {
      name: 'change-program-text-elements',
      members: [
        'HandlerLock.PROGRAM_TEXT_ELEMENTS',
        'HandlerUpdate.PROGRAM_TEXT_ELEMENTS',
        'HandlerActivate.PROGRAM_TEXT_ELEMENTS',
      ],
      writes: [
        'HandlerLock.PROGRAM_TEXT_ELEMENTS',
        'HandlerUpdate.PROGRAM_TEXT_ELEMENTS',
        'HandlerActivate.PROGRAM_TEXT_ELEMENTS',
      ],
    },
    {
      name: 'change-function-group-text-elements',
      members: [
        'HandlerLock.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerUpdate.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerActivate.FUNCTION_GROUP_TEXT_ELEMENTS',
      ],
      writes: [
        'HandlerLock.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerUpdate.FUNCTION_GROUP_TEXT_ELEMENTS',
        'HandlerActivate.FUNCTION_GROUP_TEXT_ELEMENTS',
      ],
    },
    // The description of the group.
    {
      name: 'change-function-group',
      members: ['HandlerLock.FUNCTION_GROUP', 'HandlerUpdate.FUNCTION_GROUP'],
      writes: ['HandlerLock.FUNCTION_GROUP', 'HandlerUpdate.FUNCTION_GROUP'],
    },
    // An include of a group is locked by itself and written as a part of the group;
    // it is activated with the group and the group's main program, an include too.
    {
      name: 'change-function-include',
      members: [
        'HandlerLock.FUNCTION_INCLUDE',
        'HandlerUpdatePartial.FUNCTION_GROUP',
        'HandlerCheckRun.FUNCTION_GROUP',
        'HandlerActivate.FUNCTION_GROUP',
        'HandlerActivate.FUGR/I',
      ],
      writes: [
        'HandlerLock.FUNCTION_INCLUDE',
        'HandlerUpdatePartial.FUNCTION_GROUP',
        'HandlerActivate.FUNCTION_GROUP',
        'HandlerActivate.FUGR/I',
      ],
    },
    // Deleting one kind of object.
    {
      name: 'delete-package',
      members: ['HandlerDeletionCheck.PACKAGE', 'HandlerDelete.PACKAGE'],
      writes: ['HandlerDelete.PACKAGE'],
    },
    {
      name: 'delete-domain',
      members: ['HandlerDeletionCheck.DOMAIN', 'HandlerDelete.DOMAIN'],
      writes: ['HandlerDelete.DOMAIN'],
    },
    {
      name: 'delete-data-element',
      members: [
        'HandlerDeletionCheck.DATA_ELEMENT',
        'HandlerDelete.DATA_ELEMENT',
      ],
      writes: ['HandlerDelete.DATA_ELEMENT'],
    },
    {
      name: 'delete-table',
      members: ['HandlerDeletionCheck.TABLE', 'HandlerDelete.TABLE'],
      writes: ['HandlerDelete.TABLE'],
    },
    {
      name: 'delete-structure',
      members: ['HandlerDeletionCheck.STRUCTURE', 'HandlerDelete.STRUCTURE'],
      writes: ['HandlerDelete.STRUCTURE'],
    },
    {
      name: 'delete-table-type',
      members: ['HandlerDeletionCheck.TABLE_TYPE', 'HandlerDelete.TABLE_TYPE'],
      writes: ['HandlerDelete.TABLE_TYPE'],
    },
    {
      name: 'delete-ddl',
      members: ['HandlerDeletionCheck.DDL', 'HandlerDelete.DDL'],
      writes: ['HandlerDelete.DDL'],
    },
    {
      name: 'delete-service-definition',
      members: [
        'HandlerDeletionCheck.SERVICE_DEFINITION',
        'HandlerDelete.SERVICE_DEFINITION',
      ],
      writes: ['HandlerDelete.SERVICE_DEFINITION'],
    },
    {
      name: 'delete-service-binding',
      members: [
        'HandlerDeletionCheck.SERVICE_BINDING',
        'HandlerDelete.SERVICE_BINDING',
      ],
      writes: ['HandlerDelete.SERVICE_BINDING'],
    },
    {
      name: 'delete-class',
      members: ['HandlerDeletionCheck.CLASS', 'HandlerDelete.CLASS'],
      writes: ['HandlerDelete.CLASS'],
    },
    {
      name: 'delete-cds-unit-test',
      members: [
        'HandlerDeletionCheck.CDS_UNIT_TEST',
        'HandlerDelete.CDS_UNIT_TEST',
      ],
      writes: ['HandlerDelete.CDS_UNIT_TEST'],
    },
    {
      name: 'delete-program',
      members: ['HandlerDeletionCheck.PROGRAM', 'HandlerDelete.PROGRAM'],
      writes: ['HandlerDelete.PROGRAM'],
      onprem: ['HandlerDelete.PROGRAM'],
    },
    {
      name: 'delete-include',
      members: ['HandlerDeletionCheck.INCLUDE', 'HandlerDelete.INCLUDE'],
      writes: ['HandlerDelete.INCLUDE'],
      onprem: ['HandlerDelete.INCLUDE'],
    },
    {
      name: 'delete-interface',
      members: ['HandlerDeletionCheck.INTERFACE', 'HandlerDelete.INTERFACE'],
      writes: ['HandlerDelete.INTERFACE'],
    },
    {
      name: 'delete-function-group',
      members: [
        'HandlerDeletionCheck.FUNCTION_GROUP',
        'HandlerDelete.FUNCTION_GROUP',
      ],
      writes: ['HandlerDelete.FUNCTION_GROUP'],
    },
    {
      name: 'delete-function-module',
      members: [
        'HandlerDeletionCheck.FUNCTION_MODULE',
        'HandlerDelete.FUNCTION_MODULE',
      ],
      writes: ['HandlerDelete.FUNCTION_MODULE'],
    },
    {
      name: 'delete-behavior-definition',
      members: [
        'HandlerDeletionCheck.BEHAVIOR_DEFINITION',
        'HandlerDelete.BEHAVIOR_DEFINITION',
      ],
      writes: ['HandlerDelete.BEHAVIOR_DEFINITION'],
    },
    {
      name: 'delete-behavior-implementation',
      members: [
        'HandlerDeletionCheck.BEHAVIOR_IMPLEMENTATION',
        'HandlerDelete.BEHAVIOR_IMPLEMENTATION',
      ],
      writes: ['HandlerDelete.BEHAVIOR_IMPLEMENTATION'],
    },
    {
      name: 'delete-metadata-extension',
      members: [
        'HandlerDeletionCheck.METADATA_EXTENSION',
        'HandlerDelete.METADATA_EXTENSION',
      ],
      writes: ['HandlerDelete.METADATA_EXTENSION'],
    },
    {
      name: 'delete-message-class',
      members: [
        'HandlerDeletionCheck.MESSAGE_CLASS',
        'HandlerDelete.MESSAGE_CLASS',
      ],
      writes: ['HandlerDelete.MESSAGE_CLASS'],
    },
    // Checks and tests.
    {
      name: 'run-atc',
      members: [
        'HandlerSystem.atc_run',
        'HandlerSystem.atc_status',
        'HandlerSystem.atc_findings',
      ],
    },
    {
      name: 'stored-atc-results',
      members: ['HandlerSystem.atc_results', 'HandlerSystem.atc_result'],
    },
    {
      name: 'run-unit-tests',
      members: [
        'HandlerUnitTestRun',
        'HandlerUnitTestStatus',
        'HandlerUnitTestResult',
      ],
    },
    {
      name: 'cds-unit-test-run',
      members: ['HandlerCdsUnitTestStatus', 'HandlerCdsUnitTestResult'],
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
      members: ['HandlerProfileList', 'HandlerProfileView'],
    },
    // The debugger: reading a stopped program, and interfering with it, are two.
    {
      name: 'debug',
      members: [
        'HandlerDebugBreakpoints.setBreakpoints',
        'HandlerDebugBreakpoints.listBreakpoints',
        'HandlerDebugBreakpoints.deleteBreakpoint',
        'HandlerDebugSession.listen',
        'HandlerDebugSession.stopListener',
        'HandlerDebugSession.attach',
        'HandlerDebugSession.detachDebugger',
        'HandlerDebugSession.end',
        'HandlerDebugMaintain.getStack',
        'HandlerDebugMaintain.getVariables',
        'HandlerDebugMaintain.getChildVariables',
        'HandlerDebugStep.stepInto',
        'HandlerDebugStep.stepOver',
        'HandlerDebugStep.stepReturn',
        'HandlerDebugStep.stepContinue',
        'HandlerDebugStep.setStackPosition',
      ],
    },
    {
      name: 'debug-watchpoints',
      members: [
        'HandlerDebugBreakpoints.createWatchpoint',
        'HandlerDebugBreakpoints.listWatchpoints',
        'HandlerDebugBreakpoints.deleteWatchpoint',
      ],
    },
    {
      name: 'debug-batch',
      members: [
        'HandlerDebugBatch.begin',
        'HandlerDebugBatch.end',
        'HandlerDebugBatch.answers',
      ],
    },
    // Steps with the operations of the cluster debug.
    {
      name: 'debug-amdp',
      members: [
        'HandlerDebugSession.start',
        'HandlerDebugSession.getEvents',
        'HandlerDebugSession.stop',
        'HandlerDebugBreakpoints.syncBreakpoints',
        'HandlerDebugMaintain.getDataPreview',
      ],
    },
    // abapGit.
    {
      name: 'abapgit-link',
      members: ['HandlerAbapGitGet.external_repo', 'HandlerAbapGit.link'],
      writes: ['HandlerAbapGit.link'],
    },
    {
      name: 'abapgit-push',
      members: ['HandlerAbapGitGet.staging', 'HandlerAbapGit.push'],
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
        'ListResources',
        'ReadResource',
        'WriteResource',
        'DiscardResource',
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
    'HandlerGet.CLASS',
    'HandlerGet.LOCAL_DEFINITIONS',
    'HandlerGet.LOCAL_TYPES',
    'HandlerGet.LOCAL_MACROS',
    'HandlerGet.LOCAL_TEST_CLASS',
    'HandlerGet.CLASS_TEXT_ELEMENTS',
    'HandlerGet.UNIT_TEST',
    'HandlerGet.INTERFACE',
    'HandlerGet.PROGRAM',
    'HandlerGet.INCLUDE',
    'HandlerGet.PROGRAM_TEXT_ELEMENTS',
    'HandlerGet.FUNCTION_GROUP',
    'HandlerGet.FUNCTION_MODULE',
    'HandlerGet.FUNCTION_GROUP_TEXT_ELEMENTS',
    'HandlerGet.TYPE_GROUP',
    'HandlerGet.ADOBE_FORM',
    'HandlerGet.DDL',
    'HandlerGet.CDS_UNIT_TEST',
    'HandlerGet.METADATA_EXTENSION',
    'HandlerGet.BEHAVIOR_DEFINITION',
    'HandlerGet.BEHAVIOR_IMPLEMENTATION',
    'HandlerGet.SERVICE_DEFINITION',
    'HandlerGet.SERVICE_BINDING',
    'HandlerGet.TABLE',
    'HandlerGet.TABLE_SETTINGS',
    'HandlerGet.STRUCTURE',
    'HandlerGet.TABLE_TYPE',
    'HandlerGet.DATA_ELEMENT',
    'HandlerGet.DOMAIN',
    'HandlerGet.MESSAGE_CLASS',
    'HandlerGet.MESSAGE_CLASS_MESSAGE',
    'HandlerGet.PACKAGE',
    'HandlerGet.TRANSPORT',
    'HandlerGet.ENHANCEMENT_IMPLEMENTATION',
    'HandlerGet.ENHANCEMENT_SPOT',
    // Its outline, and units of it.
    'HandlerGetPartial.CLASS',
    'HandlerGetPartial.INTERFACE',
    'HandlerGetPartial.PROGRAM',
    'HandlerGetPartial.INCLUDE',
    'HandlerGetPartial.FUNCTION_GROUP',
    'HandlerGetPartial.FUNCTION_MODULE',
    // Its versions: list, source and comparison are one tool.
    'HandlerVersionHistory.class',
    'HandlerVersionHistory.interface',
    'HandlerVersionHistory.program',
    'HandlerVersionHistory.include',
    'HandlerVersionHistory.function_group',
    'HandlerVersionHistory.function_module',
    'HandlerVersionHistory.type_group',
    'HandlerVersionHistory.ddl',
    'HandlerVersionHistory.access_control',
    'HandlerVersionHistory.metadata_extension',
    'HandlerVersionHistory.behavior_definition',
    'HandlerVersionHistory.service_definition',
    'HandlerVersionHistory.service_binding',
    'HandlerVersionHistory.table',
    'HandlerVersionHistory.structure',
    'HandlerVersionHistory.table_type',
    'HandlerVersionHistory.data_element',
    'HandlerVersionHistory.domain',
    'HandlerVersionHistory.enhancement',
    'HandlerVersionHistory.transformation',
    // Finding and describing objects.
    'HandlerSystem.search_object',
    'HandlerSystem.search_source',
    'HandlerSystem.where_used',
    'HandlerSystem.package_tree',
    'HandlerSystem.transports',
    'HandlerSystem.keyword_documentation',
    'HandlerRepository.inactive_objects',
    'HandlerRepository.transaction',
    'HandlerRepository.adt_types',
    'HandlerRepository.describe',
    'HandlerRepository.object_list',
    'HandlerRepository.structures',
    'HandlerRepository.type_info',
    // Data.
    'HandlerGetData',
    // SAPscript texts: decoded lines, nothing else reads them.
    'HandlerGet.FORM',
    'HandlerGet.STYLE',
    'HandlerGet.STANDARD_TEXT',
    'HandlerGet.LONG_TEXT',
    // Application logs: decoded messages, nothing else reads them.
    'HandlerGet.APPLICATION_LOG',
    // Program variants: decoded values, nothing else reads them.
    'HandlerGet.PROGRAM_VARIANT',
    // Creating.
    'HandlerCreate.CLASS',
    'HandlerCreate.INTERFACE',
    'HandlerCreate.PROGRAM',
    'HandlerCreate.INCLUDE',
    'HandlerCreate.FUNCTION_GROUP',
    'HandlerCreate.FUNCTION_MODULE',
    'HandlerCreate.TYPE_GROUP',
    'HandlerCreate.ADOBE_FORM',
    'HandlerCreate.DDL',
    'HandlerCreate.METADATA_EXTENSION',
    'HandlerCreate.BEHAVIOR_DEFINITION',
    'HandlerCreate.BEHAVIOR_IMPLEMENTATION',
    'HandlerCreate.SERVICE_DEFINITION',
    'HandlerCreate.SERVICE_BINDING',
    'HandlerCreate.TABLE',
    'HandlerCreate.STRUCTURE',
    'HandlerCreate.TABLE_TYPE',
    'HandlerCreate.DATA_ELEMENT',
    'HandlerCreate.DOMAIN',
    'HandlerCreate.MESSAGE_CLASS',
    'HandlerCreate.MESSAGE_CLASS_MESSAGE',
    'HandlerCreate.PACKAGE',
    'HandlerValidate.CLASS',
    'HandlerValidate.INTERFACE',
    'HandlerValidate.PROGRAM',
    'HandlerValidate.INCLUDE',
    'HandlerValidate.FUNCTION_GROUP',
    'HandlerValidate.FUNCTION_MODULE',
    'HandlerValidate.TYPE_GROUP',
    'HandlerValidate.ADOBE_FORM',
    'HandlerValidate.DDL',
    'HandlerValidate.METADATA_EXTENSION',
    'HandlerValidate.BEHAVIOR_DEFINITION',
    'HandlerValidate.BEHAVIOR_IMPLEMENTATION',
    'HandlerValidate.SERVICE_BINDING',
    'HandlerValidate.TABLE',
    'HandlerValidate.STRUCTURE',
    'HandlerValidate.TABLE_TYPE',
    'HandlerValidate.DATA_ELEMENT',
    'HandlerValidate.DOMAIN',
    'HandlerValidate.PACKAGE',
    'HandlerServiceBindingListTypes',
    'HandlerServiceBindingValidate',
    // Written under locks of their own.
    'HandlerUpdate.MESSAGE_CLASS',
    'HandlerUpdate.MESSAGE_CLASS_MESSAGE',
    // A second way to write what LOCAL_TEST_CLASS of the class writes.
    'HandlerUpdate.UNIT_TEST',
    'HandlerUpdate.CDS_UNIT_TEST',
    // Deletions without a deletion check.
    'HandlerDelete.TYPE_GROUP',
    'HandlerDelete.ADOBE_FORM',
    'HandlerDelete.LOCAL_TEST_CLASS',
    'HandlerDelete.LOCAL_TYPES',
    'HandlerDelete.LOCAL_DEFINITIONS',
    'HandlerDelete.LOCAL_MACROS',
    'HandlerDelete.UNIT_TEST',
    'HandlerDelete.MESSAGE_CLASS_MESSAGE',
    // Transports.
    'HandlerTransport.create_request',
    'HandlerTransport.create_task',
    'HandlerTransport.add_object',
    'HandlerTransport.remove_object',
    'HandlerTransport.move_objects',
    'HandlerTransport.sort_and_compress',
    // Running a class or a report.
    'HandlerProfileRun',
    'HandlerProfileSchedule',
    // The debugger, beside its clusters.
    'HandlerDebugMaintain.setVariableValue',
    'HandlerDebugSession.terminateDebuggee',
    'HandlerDebugSession.checkListener',
    'HandlerDebugSession.setDebuggerSettings',
    'HandlerDebugSession.terminateDebugger',
    'HandlerDebugSession.deleteDebuggee',
    'HandlerDebugStep.stepRunToLine',
    'HandlerDebugStep.stepJumpToLine',
    'HandlerDebugMaintain.getMemorySizes',
    'HandlerDebugMaintain.createMemorySnapshot',
    // abapGit.
    'HandlerAbapGitGet.repos',
    'HandlerAbapGitGet.checks',
    'HandlerAbapGitGet.file',
    'HandlerAbapGitGet.modified_objects',
    'HandlerAbapGitGet.error_log',
    'HandlerAbapGit.pull',
    'HandlerAbapGit.switch_branch',
    'HandlerAbapGit.unlink',
    'HandlerAbapGit.branch_info',
    // Scripts.
    'WriteScript',
  ],
  supportOnly: [
    'HandlerDebugMaintain.setVariableValue',
    'HandlerDebugSession.terminateDebuggee',
  ],

  // An activation answers a run id where SAP runs it as a group.
  runs: [{ starts: 'HandlerActivate', readBy: 'HandlerGet' }],
};
