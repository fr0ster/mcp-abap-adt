/**
 * The tool hints on compact (spec §7): the same object-class groups as on
 * core, each listing the `Handler*` tools with that group's values. One
 * compact tool serves every object type through its `object_type`, so an
 * entry may restrict one dispatch field of its tool to the group's values
 * (`HandlerGet` in `program-include` lists `PROGRAM`, `INCLUDE`, …); its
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
    };

/** The tools whose `object_type` picks the object, in the order of the work. */
const OBJECT_TOOLS = [
  'HandlerGetPartial',
  'HandlerGet',
  'HandlerValidate',
  'HandlerCreate',
  'HandlerLock',
  'HandlerUpdatePartial',
  'HandlerUpdate',
  'HandlerCheckRun',
  'HandlerActivate',
  'HandlerDeletionCheck',
  'HandlerDelete',
] as const;

/** The object tools without the partial read and update, which serve source code only. */
const WHOLE_TOOLS = OBJECT_TOOLS.filter(
  (tool) => tool !== 'HandlerGetPartial' && tool !== 'HandlerUpdatePartial',
);

/** Each of `tools`, restricted to `types`. */
function objectTools(
  types: readonly string[],
  tools: readonly string[] = OBJECT_TOOLS,
): GroupTool[] {
  return tools.map((tool) => ({ tool, field: 'object_type', values: types }));
}

/** `HandlerSystem` restricted to `actions`. */
function system(actions: readonly string[]): GroupTool {
  return { tool: 'HandlerSystem', field: 'action', values: actions };
}

function repository(values: readonly string[]): GroupTool {
  return { tool: 'HandlerRepository', field: 'action', values };
}

const UNIT_TESTS: readonly GroupTool[] = [
  { tool: 'HandlerUnitTestRun' },
  { tool: 'HandlerUnitTestStatus' },
  { tool: 'HandlerUnitTestResult' },
];

/** The enhancement objects read by their own name; a host's bindings are its type's part `enhancements`. */
const ENHANCEMENTS = objectTools(
  ['ENHANCEMENT_IMPLEMENTATION', 'ENHANCEMENT_SPOT'],
  ['HandlerGet'],
);

const ATC = system([
  'atc_run',
  'atc_status',
  'atc_findings',
  'atc_results',
  'atc_result',
]);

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
    ...UNIT_TESTS,
    ATC,
  ],
  'program-include': [
    ...objectTools(['PROGRAM', 'INCLUDE', 'PROGRAM_TEXT_ELEMENTS']),
    ...objectTools(['PROGRAM_VARIANT'], ['HandlerGet']),
    repository(['transaction', 'include_tree']),
    ...ENHANCEMENTS,
    ...UNIT_TESTS,
    ATC,
  ],
  function: [
    ...objectTools([
      'FUNCTION_GROUP',
      'FUNCTION_MODULE',
      'FUNCTION_INCLUDE',
      'FUNCTION_GROUP_TEXT_ELEMENTS',
    ]),
    ...UNIT_TESTS,
    ATC,
  ],
  cds: [
    ...objectTools(['DDL', 'METADATA_EXTENSION', 'CDS_UNIT_TEST'], WHOLE_TOOLS),
    { tool: 'HandlerUnitTestRun' },
    { tool: 'HandlerCdsUnitTestStatus' },
    { tool: 'HandlerCdsUnitTestResult' },
    { tool: 'HandlerGetData' },
  ],
  ddic: [
    repository(['structures', 'type_info']),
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
      WHOLE_TOOLS,
    ),
    { tool: 'HandlerGetData' },
  ],
  texts: [
    ...objectTools(
      ['FORM', 'STYLE', 'STANDARD_TEXT', 'LONG_TEXT'],
      ['HandlerGet'],
    ),
    // An Adobe form: read and written whole, a part at a time.
    ...objectTools(
      ['ADOBE_FORM'],
      [
        'HandlerGet',
        'HandlerValidate',
        'HandlerCreate',
        'HandlerLock',
        'HandlerUpdate',
        'HandlerActivate',
        'HandlerDelete',
      ],
    ),
  ],
  rap: [
    ...objectTools(
      [
        'BEHAVIOR_DEFINITION',
        'BEHAVIOR_IMPLEMENTATION',
        'SERVICE_DEFINITION',
        'SERVICE_BINDING',
      ],
      WHOLE_TOOLS,
    ),
    { tool: 'HandlerServiceBindingListTypes' },
    { tool: 'HandlerServiceBindingValidate' },
  ],
  package: [
    ...objectTools(['PACKAGE'], WHOLE_TOOLS),
    system(['package_tree']),
    repository(['object_list']),
    { tool: 'HandlerAbapGitGet' },
    { tool: 'HandlerAbapGit' },
  ],
  transport: [
    system(['transports']),
    ...objectTools(['TRANSPORT'], ['HandlerGet']),
    { tool: 'HandlerTransport' },
  ],
  search: [
    repository(['inactive_objects', 'adt_types', 'describe']),
    {
      tool: 'HandlerVersionHistory',
      field: 'action',
      values: ['list', 'source', 'diff'],
    },
    system([
      'search_object',
      'search_source',
      'where_used',
      'keyword_documentation',
    ]),
  ],
  debugger: [
    { tool: 'HandlerDebugBreakpoints' },
    { tool: 'HandlerDebugSession' },
    { tool: 'HandlerDebugStep' },
    { tool: 'HandlerDebugMaintain' },
    { tool: 'HandlerDebugBatch' },
  ],
  'runtime-trace': [
    { tool: 'HandlerProfileRun' },
    { tool: 'HandlerProfileSchedule' },
    { tool: 'HandlerProfileList' },
    { tool: 'HandlerProfileView' },
    { tool: 'HandlerFeed' },
    ...objectTools(['APPLICATION_LOG'], ['HandlerGet']),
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
    { tool: 'FindGuide' },
    { tool: 'ReadGuide' },
    { tool: 'FindTool' },
    { tool: 'FindScript' },
  ],
};
