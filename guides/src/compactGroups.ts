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
      /** The object types it lists, where its `object_type` is not the restricted field: the group's. */
      readonly types?: readonly string[];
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

/**
 * `HandlerTest` restricted to `actions`, its `object_type` (the syntax
 * check's) to the group's `types` (T24): a hint lists only the types of
 * its own objects.
 */
function test(actions: readonly string[], types: readonly string[]): GroupTool {
  return { tool: 'HandlerTest', field: 'action', values: actions, types };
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

/** The syntax check of `types`, the ABAP Unit and ATC runs' reads. */
function checks(types: readonly string[]): GroupTool {
  return test(
    [
      'syntax',
      'unit_status',
      'unit_result',
      'atc_status',
      'atc_findings',
      'atc_results',
      'atc_result',
      'atc_customizing',
      'atc_variants',
      'atc_checks',
    ],
    types,
  );
}

/** The ABAP Unit run and the ATC run. */
const TEST_RUNS = runs(['unit_run', 'atc_run']);

/** The checks of `types`, the test runs with their reads, and the check variant an ATC run takes. */
function checksAndTests(types: readonly string[]): readonly GroupTool[] {
  return [
    checks(types),
    TEST_RUNS,
    ...objectTools(['CHECK_VARIANT'], ['HandlerRead']),
  ];
}

/** The syntax check alone of `types`, for the types with no unit tests of their own. */
function syntax(types: readonly string[]): GroupTool {
  return test(['syntax'], types);
}

/** The class and interface objects. */
const CLASS_TYPES = [
  'CLASS',
  'INTERFACE',
  'LOCAL_DEFINITIONS',
  'LOCAL_TYPES',
  'LOCAL_MACROS',
  'LOCAL_TEST_CLASS',
  'UNIT_TEST',
  'CLASS_TEXT_ELEMENTS',
];
const PROGRAM_TYPES = ['PROGRAM', 'INCLUDE', 'PROGRAM_TEXT_ELEMENTS'];
const FUNCTION_TYPES = [
  'FUNCTION_GROUP',
  'FUNCTION_MODULE',
  'FUNCTION_INCLUDE',
  'FUNCTION_GROUP_TEXT_ELEMENTS',
];
const CDS_TYPES = ['DDL', 'METADATA_EXTENSION', 'CDS_UNIT_TEST'];
const DDIC_TYPES = [
  'DOMAIN',
  'DATA_ELEMENT',
  'STRUCTURE',
  'TABLE',
  'TABLE_SETTINGS',
  'TABLE_TYPE',
  'TYPE_GROUP',
  'MESSAGE_CLASS',
  'MESSAGE_CLASS_MESSAGE',
];
const RAP_TYPES = [
  'BEHAVIOR_DEFINITION',
  'BEHAVIOR_IMPLEMENTATION',
  'SERVICE_DEFINITION',
  'SERVICE_BINDING',
];

/** The enhancement objects read by their own name; a host's bindings are its type's part `enhancements`. */
const ENHANCEMENTS = objectTools(
  ['ENHANCEMENT_IMPLEMENTATION', 'ENHANCEMENT_SPOT'],
  ['HandlerRead'],
);

export const COMPACT_GROUP_TOOLS: Readonly<
  Record<ToolGroup, readonly GroupTool[]>
> = {
  'class-interface': [
    ...objectTools(CLASS_TYPES),
    ...ENHANCEMENTS,
    ...checksAndTests(CLASS_TYPES),
  ],
  'program-include': [
    ...objectTools(PROGRAM_TYPES),
    ...objectTools(['PROGRAM_VARIANT', 'TRANSACTION'], ['HandlerRead']),
    ...ENHANCEMENTS,
    ...checksAndTests(PROGRAM_TYPES),
  ],
  function: [...objectTools(FUNCTION_TYPES), ...checksAndTests(FUNCTION_TYPES)],
  cds: [
    ...objectTools(CDS_TYPES, OBJECT_TOOLS),
    test(['syntax', 'cds_status', 'cds_result'], CDS_TYPES),
    runs(['unit_run']),
    { tool: 'HandlerGetData' },
  ],
  ddic: [
    search(['structures', 'type_info']),
    ...objectTools(DDIC_TYPES, OBJECT_TOOLS),
    syntax(DDIC_TYPES),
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
  rap: [...objectTools(RAP_TYPES, OBJECT_TOOLS), syntax(RAP_TYPES)],
  package: [
    ...objectTools(['PACKAGE'], OBJECT_TOOLS),
    syntax(['PACKAGE']),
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
    { tool: 'HandlerResource' },
    { tool: 'HandlerBatch' },
    { tool: 'HandlerSession' },
    { tool: 'HandlerHelp' },
  ],
};
