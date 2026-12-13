/**
 * The compact guides, one per operation (spec §3, owner 2026-12-13): one
 * compact tool serves every object type through its arguments, so a guide
 * follows the work, not the object. An entry may restrict a tool to some
 * values of its dispatch field (`HandlerSystem` in `search` serves only its
 * three search actions); a guide shows only the values the tool's
 * registered schema still offers, and an entry with none left counts as
 * absent. Every tool of every compact set, and every value of its dispatch
 * fields, is in some operation (`coverage.test.ts`).
 */
import type { GuideText } from './coreClasses.js';
import { changeText } from './texts/compact/change.js';
import { checkTestText } from './texts/compact/checkTest.js';
import { createDeleteText } from './texts/compact/createDelete.js';
import { debuggerText } from './texts/compact/debugger.js';
import { readText } from './texts/compact/read.js';
import { runtimeTraceText } from './texts/compact/runtimeTrace.js';
import { scriptsResourcesText } from './texts/compact/scriptsResources.js';
import { searchText } from './texts/compact/search.js';
import { transportText } from './texts/compact/transport.js';

/** One tool of an operation; with `values`, only those values of its dispatch field. */
export interface OperationTool {
  readonly tool: string;
  readonly values?: readonly string[];
}

export const COMPACT_OPERATIONS: Readonly<
  Record<string, readonly OperationTool[]>
> = {
  read: [
    { tool: 'HandlerGetPartial' },
    { tool: 'HandlerGet' },
    { tool: 'HandlerGetData' },
    {
      tool: 'HandlerSystem',
      values: ['package_tree', 'keyword_documentation'],
    },
  ],
  change: [
    { tool: 'HandlerLock' },
    { tool: 'HandlerUpdatePartial' },
    { tool: 'HandlerUpdate' },
    { tool: 'HandlerActivate' },
  ],
  'create-delete': [
    { tool: 'HandlerValidate' },
    { tool: 'HandlerServiceBindingListTypes' },
    { tool: 'HandlerServiceBindingValidate' },
    { tool: 'HandlerCreate' },
    { tool: 'HandlerDeletionCheck' },
    { tool: 'HandlerDelete' },
  ],
  'check-test': [
    { tool: 'HandlerCheckRun' },
    { tool: 'HandlerValidate' },
    { tool: 'HandlerUnitTestRun' },
    { tool: 'HandlerUnitTestStatus' },
    { tool: 'HandlerUnitTestResult' },
    { tool: 'HandlerCdsUnitTestStatus' },
    { tool: 'HandlerCdsUnitTestResult' },
    {
      tool: 'HandlerSystem',
      values: ['atc_findings', 'atc_results', 'atc_result'],
    },
  ],
  search: [
    {
      tool: 'HandlerSystem',
      values: ['search_object', 'search_source', 'where_used'],
    },
  ],
  transport: [
    { tool: 'HandlerSystem', values: ['transports'] },
    { tool: 'HandlerTransportCreate' },
    { tool: 'HandlerTransportMoveObjects' },
    { tool: 'HandlerTransportSortAndCompress' },
    { tool: 'HandlerAbapGitGet' },
    { tool: 'HandlerAbapGit' },
  ],
  debugger: [
    { tool: 'HandlerDebugBreakpoints' },
    { tool: 'HandlerDebugSession' },
    { tool: 'HandlerDebugStep' },
    { tool: 'HandlerDebugMaintain' },
    { tool: 'HandlerDebugBatch' },
  ],
  'runtime-trace': [
    { tool: 'HandlerProfileSchedule' },
    { tool: 'HandlerProfileRun' },
    { tool: 'HandlerProfileList' },
    { tool: 'HandlerProfileView' },
    { tool: 'HandlerDumpList' },
    { tool: 'HandlerDumpView' },
  ],
  'scripts-resources': [
    { tool: 'HandlerScriptRun' },
    { tool: 'HandlerScriptRuns' },
    { tool: 'HandlerScriptGet' },
    { tool: 'HandlerScriptStop' },
    { tool: 'WriteScript' },
    { tool: 'ListResources' },
    { tool: 'ReadResource' },
    { tool: 'WriteResource' },
    { tool: 'DiscardResource' },
    { tool: 'HandlerBackgroundRunGet' },
    { tool: 'HandlerBackgroundRunList' },
    { tool: 'HandlerBackgroundRunDiscard' },
    { tool: 'HandlerBatch' },
    { tool: 'HandlerSession' },
    { tool: 'HandlerLeftoverSessionList' },
    { tool: 'HandlerLeftoverSessionLogoff' },
  ],
};

/** What is particular to one object type in an operation. */
export interface Particular {
  /** An `object_type` value, as the compact schemas spell it. */
  readonly objectClass: string;
  readonly note: string;
}

/**
 * Per operation, what is particular to an object type: shown after the
 * list, a row only where a listed tool still offers its type.
 */
export const COMPACT_PARTICULARS: Readonly<
  Record<string, readonly Particular[]>
> = {
  read: [
    {
      objectClass: 'CLASS',
      note: 'Read its structure with the partial read first, then only the methods you need. Its local definitions, types, macros and test class are types of their own (`LOCAL_DEFINITIONS`, `LOCAL_TYPES`, `LOCAL_MACROS`, `LOCAL_TEST_CLASS`).',
    },
    {
      objectClass: 'PROGRAM',
      note: 'Read its structure first, then the parts you need; its includes are read as `INCLUDE`.',
    },
    {
      objectClass: 'FUNCTION_MODULE',
      note: 'Needs its function group; the source carries the signature.',
    },
    {
      objectClass: 'DDL',
      note: 'The source of a CDS view; its rows come from the data read, where the server serves it.',
    },
    {
      objectClass: 'PACKAGE',
      note: 'Part `contents` lists its objects; a whole tree with its subpackages is the package tree.',
    },
  ],
  change: [
    {
      objectClass: 'CLASS',
      note: 'One lock for the class: its local includes and test class are written under the class’s lock handle. Activate the class once, after the last write.',
    },
    {
      objectClass: 'INTERFACE',
      note: 'A changed method signature: activate the implementing classes together with the interface.',
    },
    {
      objectClass: 'PROGRAM',
      note: 'An include is locked and written as `INCLUDE`; activate it together with its program, in one activation.',
    },
    {
      objectClass: 'FUNCTION_MODULE',
      note: 'Lock and activate it by `object_name` `GROUP|MODULE`, its function group first; the update names it by `function_module_name` and `function_group_name`.',
    },
    {
      objectClass: 'DDL',
      note: 'Activate it together with the views and the behavior definition related to it, in one activation: the group activation finds the order.',
    },
    {
      objectClass: 'DOMAIN',
      note: 'Activate it together with the data elements, tables and structures that use it, in one activation: the group activation finds the order.',
    },
    {
      objectClass: 'TABLE',
      note: 'Expect a refusal when you change a table, above all one holding data: changing tables is often not permitted.',
    },
    {
      objectClass: 'BEHAVIOR_DEFINITION',
      note: 'Activate it together with its behavior implementation class.',
    },
  ],
  'create-delete': [
    {
      objectClass: 'CLASS',
      note: 'Validate the name first; a new class is then written and activated as in the change guide.',
    },
    {
      objectClass: 'FUNCTION_MODULE',
      note: 'Its function group must exist first.',
    },
    {
      objectClass: 'SERVICE_BINDING',
      note: 'Its service definition must be active; list the binding types and validate the binding first.',
    },
    {
      objectClass: 'PACKAGE',
      note: 'Deleted last, once it is empty; check the deletion first.',
    },
  ],
  'check-test': [
    {
      objectClass: 'CLASS',
      note: 'Its ABAP Unit tests are in its test class (`LOCAL_TEST_CLASS`).',
    },
    {
      objectClass: 'INCLUDE',
      note: 'Checked in the context of a main program: the same include can be fine in one report and show errors in another, so check it in the context of the report that matters.',
    },
  ],
};

export const COMPACT_OPERATION_TEXTS: Readonly<Record<string, GuideText>> = {
  read: {
    title: 'Reading objects',
    summary:
      'Read any object: whole, in parts, its metadata; table and view data.',
    text: readText,
  },
  change: {
    title: 'Changing objects',
    summary:
      'Change an object: lock, update (whole or in parts), activate, unlock.',
    text: changeText,
  },
  'create-delete': {
    title: 'Creating and deleting objects',
    summary: 'Validate a name, create an object; check a deletion, delete.',
    text: createDeleteText,
  },
  'check-test': {
    title: 'Checks and tests',
    summary: 'Syntax checks, ABAP Unit and CDS unit tests, ATC results.',
    text: checkTestText,
  },
  search: {
    title: 'Search and where-used',
    summary:
      'Find objects by name or source text, and where an object is used.',
    text: searchText,
  },
  transport: {
    title: 'Transports and abapGit',
    summary: 'Transport requests and tasks; abapGit repositories.',
    text: transportText,
  },
  debugger: {
    title: 'The debugger',
    summary:
      'The ABAP and AMDP debugger: breakpoints, listen, step, variables.',
    text: debuggerText,
  },
  'runtime-trace': {
    title: 'Runs, profiler traces and dumps',
    summary:
      'Run a class or report under the profiler; traces and short dumps.',
    text: runtimeTraceText,
  },
  'scripts-resources': {
    title: 'Scripts, resources and sessions',
    summary:
      'Script runs, resources, batch mode, background runs and sessions.',
    text: scriptsResourcesText,
  },
};
