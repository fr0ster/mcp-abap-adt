/**
 * The tool hints on compact (spec §7): the same object-class groups as on
 * core, each listing the `Handler*` tools with that group's values. One
 * compact tool serves every object type through its `object_type`, so an
 * entry may restrict one dispatch field of its tool to the group's values
 * (`HandlerRead` in `program-include` lists `PROGRAM`, `INCLUDE`, …); its
 * other fields are listed whole. A hint shows only the values the tool's
 * registered schema still offers, and an entry with none left counts as
 * absent. Every tool of every compact set, and every value of a field an
 * entry restricts, is in some group (`coverage.test.ts`).
 */
import type { ToolGroup } from './groups.js';
import type { DispatchField } from './render.js';

/** One tool of a group; with `field`, only `values` of that dispatch field. */
export type GroupTool =
  | { readonly tool: string }
  | {
      readonly tool: string;
      readonly field: DispatchField;
      readonly values: readonly string[];
      /** Dispatch fields the entry does not list: none of its values takes them. */
      readonly omit?: readonly DispatchField[];
    };

/** The tools whose `object_type` picks the object, in the order of the work. */
const OBJECT_TOOLS = ['HandlerRead', 'HandlerWrite'] as const;

/** Each of `tools`, restricted to `types`. */
function objectTools(
  types: readonly string[],
  tools: readonly string[] = OBJECT_TOOLS,
): GroupTool[] {
  return tools.map((tool) => ({ tool, field: 'object_type', values: types }));
}

/** `HandlerSearch` restricted to `actions`. */
function search(actions: readonly string[]): GroupTool {
  return { tool: 'HandlerSearch', field: 'action', values: actions };
}

/** `HandlerTest` restricted to `actions`. */
function test(actions: readonly string[]): GroupTool {
  return { tool: 'HandlerTest', field: 'action', values: actions };
}

/**
 * `HandlerRun` restricted to `actions`, the test runs: only `run` takes an
 * `object_type`, so these list none.
 */
function runs(actions: readonly ('unit_run' | 'atc_run')[]): GroupTool {
  return {
    tool: 'HandlerRun',
    field: 'action',
    values: actions,
    omit: ['object_type'],
  };
}

/** The syntax check, the ABAP Unit and ATC runs' reads. */
const CHECKS = test([
  'syntax',
  'unit_status',
  'unit_result',
  'atc_status',
  'atc_findings',
  'atc_results',
  'atc_result',
]);

/** The ABAP Unit run and the ATC run. */
const TEST_RUNS = runs(['unit_run', 'atc_run']);

/** The checks and the test runs, with their reads. */
const CHECKS_AND_TESTS = [CHECKS, TEST_RUNS] as const;

/** The syntax check alone, for the types with no unit tests of their own. */
const SYNTAX = test(['syntax']);

/** The enhancement objects read by their own name; a host's bindings are its type's part `enhancements`. */
const ENHANCEMENTS = objectTools(
  ['ENHANCEMENT_IMPLEMENTATION', 'ENHANCEMENT_SPOT'],
  ['HandlerRead'],
);

export const COMPACT_GROUP_TOOLS: Readonly<
  Record<ToolGroup, readonly GroupTool[]>
> = {
  'class-interface': [
    ...objectTools([
      'CLASS',
      'INTERFACE',
      'LOCAL_DEFINITIONS',
      'LOCAL_TYPES',
      'LOCAL_MACROS',
      'LOCAL_TEST_CLASS',
      'UNIT_TEST',
      'CLASS_TEXT_ELEMENTS',
    ]),
    ...ENHANCEMENTS,
    ...CHECKS_AND_TESTS,
  ],
  'program-include': [
    ...objectTools(['PROGRAM', 'INCLUDE', 'PROGRAM_TEXT_ELEMENTS']),
    ...objectTools(['PROGRAM_VARIANT', 'TRANSACTION'], ['HandlerRead']),
    ...ENHANCEMENTS,
    ...CHECKS_AND_TESTS,
  ],
  function: [
    ...objectTools([
      'FUNCTION_GROUP',
      'FUNCTION_MODULE',
      'FUNCTION_INCLUDE',
      'FUNCTION_GROUP_TEXT_ELEMENTS',
    ]),
    ...CHECKS_AND_TESTS,
  ],
  cds: [
    ...objectTools(
      ['DDL', 'METADATA_EXTENSION', 'CDS_UNIT_TEST'],
      OBJECT_TOOLS,
    ),
    test(['syntax', 'cds_status', 'cds_result']),
    runs(['unit_run']),
    { tool: 'HandlerGetData' },
  ],
  ddic: [
    search(['structures', 'type_info']),
    ...objectTools(
      [
        'DOMAIN',
        'DATA_ELEMENT',
        'STRUCTURE',
        'TABLE',
        'TABLE_SETTINGS',
        'TABLE_TYPE',
        'TYPE_GROUP',
        'MESSAGE_CLASS',
        'MESSAGE_CLASS_MESSAGE',
      ],
      OBJECT_TOOLS,
    ),
    SYNTAX,
    { tool: 'HandlerGetData' },
  ],
  texts: [
    ...objectTools(
      ['FORM', 'STYLE', 'STANDARD_TEXT', 'LONG_TEXT'],
      ['HandlerRead'],
    ),
    // An Adobe form: read and written whole, a part at a time.
    ...objectTools(['ADOBE_FORM'], ['HandlerRead', 'HandlerWrite']),
  ],
  rap: [
    ...objectTools(
      [
        'BEHAVIOR_DEFINITION',
        'BEHAVIOR_IMPLEMENTATION',
        'SERVICE_DEFINITION',
        'SERVICE_BINDING',
      ],
      OBJECT_TOOLS,
    ),
    SYNTAX,
  ],
  package: [
    ...objectTools(['PACKAGE'], OBJECT_TOOLS),
    SYNTAX,
    search(['package_tree', 'object_list', 'browse']),
    { tool: 'HandlerAbapGit' },
  ],
  transport: [
    search(['transports']),
    ...objectTools(['TRANSPORT'], ['HandlerRead']),
    { tool: 'HandlerTransport' },
  ],
  search: [
    // Read through their versions alone.
    ...objectTools(['TRANSFORMATION', 'ACCESS_CONTROL'], ['HandlerRead']),
    search([
      'search_object',
      'search_source',
      'where_used',
      'keyword_documentation',
      'inactive_objects',
      'adt_types',
      'describe',
    ]),
  ],
  debugger: [{ tool: 'HandlerDebug' }],
  'runtime-trace': [
    { tool: 'HandlerRun' },
    { tool: 'HandlerFeed' },
    ...objectTools(['APPLICATION_LOG', 'RUNTIME_PROFILE'], ['HandlerRead']),
  ],
  'scripts-resources': [
    { tool: 'HandlerScript' },
    { tool: 'WriteScript' },
    { tool: 'ListResources' },
    { tool: 'ReadResource' },
    { tool: 'WriteResource' },
    { tool: 'DiscardResource' },
    { tool: 'HandlerBatch' },
    { tool: 'HandlerSession' },
    { tool: 'HandlerHelp' },
    { tool: 'FindScript' },
  ],
};
