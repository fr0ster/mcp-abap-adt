/**
 * The tool hints' advice (owner, 2026-12-13): one line per tool, only where
 * there is something the tool's schema and description do not say — what
 * it is for, when another tool serves better, how to save tokens, its
 * pitfalls. Never a description sentence: the model has those from
 * `tools/list`. Each fact is the handler code's:
 *
 * - the `Get<Type>` source reads answer the whole current source;
 *   `GetObjectOutline` serves classes, interfaces, programs, includes and
 *   function groups (`OUTLINE_TYPES`) and `GetSourcePart` reads the parts
 *   it names, several per call; `UpdateSourcePart` sends unified diffs;
 * - `GetPackageContents` reads one level unless asked for subpackages,
 *   `GetPackageTree` every level with its objects; `SearchSource` recurses
 *   into subpackages by default (`include_subpackages`);
 * - the run tools of the tests answer a run's id when not waiting; a class
 *   run needs `if_oo_adt_classrun`; a report run takes no selection
 *   values; compact `HandlerProfileRun` runs plainly without `profiler_id`;
 * - `RuntimeListFeeds` and `HandlerDumpList` serve dumps, system messages
 *   and SAP Gateway errors; the compact activation takes a list.
 *
 * A line names other tools only through `names`: it is shown only where
 * every one of them is served (and, with `property`, where the tool's
 * schema has that argument); a library script only through `scripts`: it
 * is shown only where the library beside the guides serves each. A key
 * `<group>:<tool>` holds advice for one group only and wins over the
 * tool's own.
 */

/** One advice line. */
export interface Advice {
  readonly text: string;
  /** The tools the line names: it is shown only where each is served. */
  readonly names?: readonly string[];
  /** An argument the tool's schema must have for the line to be shown. */
  readonly property?: string;
  /** Dispatch values the line names: shown only where the schema offers each. */
  readonly values?: readonly string[];
  /** Library scripts the line names, `<group>/<name>`: shown only where the library serves each. */
  readonly scripts?: readonly string[];
}

const OUTLINE_FIRST = (whole: string): Advice => ({
  text: `Reads the whole ${whole}. To save tokens, read its outline (\`GetObjectOutline\`) and then only the parts you need (\`GetSourcePart\`).`,
  names: ['GetObjectOutline', 'GetSourcePart'],
});

const WHOLE_UPDATE: Advice = {
  text: 'Replaces the whole source: for a change to one method or range, `UpdateSourcePart` sends only the diff.',
  names: ['UpdateSourcePart'],
};

const ASYNC_TEST_RUN: Advice = {
  text: 'Without waiting it answers the run’s id at once; read the result by that id (`GetUnitTestResult`).',
  names: ['GetUnitTestResult'],
};

export const TOOL_ADVICE: Readonly<Record<string, Advice>> = {
  // Core: reading source.
  GetClass: OUTLINE_FIRST('class source, its local parts excluded'),
  GetInterface: OUTLINE_FIRST('interface'),
  GetProgram: OUTLINE_FIRST('program source, its includes excluded'),
  GetInclude: OUTLINE_FIRST('include'),
  GetFunctionModule: {
    text: 'Reads the whole module with its signature; for a function group, read its outline (`GetObjectOutline`) and then only the modules you need (`GetSourcePart`).',
    names: ['GetObjectOutline', 'GetSourcePart'],
  },
  GetObjectOutline: {
    text: 'The cheapest first read of a class, interface, program, include or function group: start with view `kinds` (counts by type and include) or the default outline, then list only the types you need with view `parts` and `element_types`, `element_name` or `parent`, and read those parts (`GetSourcePart`). A view answers terse at every `detail`; `medium` on the default outline answers it whole.',
    names: ['GetSourcePart'],
    property: 'view',
  },
  GetSourcePart: {
    text: 'Name every part a step needs in one call instead of one read per part.',
  },
  GetIncludesList: {
    text: 'Read it before the includes, to read only the ones that matter.',
  },
  GetMainPrograms: {
    text: 'An include is checked in the context of a main program: find the one that matters here first.',
  },
  // Core: changing source.
  UpdateClass: WHOLE_UPDATE,
  UpdateInterface: WHOLE_UPDATE,
  UpdateProgram: WHOLE_UPDATE,
  UpdateInclude: WHOLE_UPDATE,
  UpdateFunctionModule: WHOLE_UPDATE,
  UpdateSourcePart: {
    text: 'Prefer it for a small change: it sends only the diff, not the whole source.',
  },
  ActivateObjects: {
    text: 'Activate related objects in one call: the group activation finds the order their dependencies need.',
  },
  GetInactiveObjects: {
    text: 'Read it when an activation fails on a dependency: it shows what still waits for activation.',
  },
  // Core: packages and search.
  GetPackageContents: {
    text: 'One level unless asked for subpackages: cheaper than the whole tree (`GetPackageTree`).',
    names: ['GetPackageTree'],
  },
  GetPackageTree: {
    text: 'Every level with its objects: large for a big package; for one level use `GetPackageContents`.',
    names: ['GetPackageContents'],
  },
  GetObjectsList: {
    text: 'Goes down to every nested include and subcomponent: large; for a package’s objects use `GetPackageContents`.',
    names: ['GetPackageContents'],
  },
  DescribeByList: {
    text: 'Use it for many objects at once instead of one read per object.',
  },
  SearchObject: {
    text: 'Finds names only; to find text inside the code use `SearchSource`.',
    names: ['SearchSource'],
  },
  SearchSource: {
    text: 'Goes into subpackages unless told not to; narrow it by packages and an object filter to keep the answer small.',
  },
  GetWhereUsed: {
    text: 'Static uses only: a name a program holds in a variable is not found; search the source for it (`SearchSource`). A function module is named by its name alone or as `GROUP|MODULE`. A widely used object has hundreds of users and SAP pages nothing: the terse answer opens with the counts by type — narrow with `enable_only_types` or `disable_types` (SAP’s own scope) before a medium or full read.',
    names: ['SearchSource'],
    property: 'enable_only_types',
  },
  GetEnhancements: {
    text: 'Lists the source code plugins at an object’s enhancement points; a class enhancement (pre-, post- and overwrite methods, added methods) is not among them: its code is read by `mcp-abap://library/workaround/read-class-enhancement.js`, by the enhancement’s name or by the class.',
    scripts: ['workaround/read-class-enhancement'],
  },
  GetTypeInfo: {
    text: 'Use it when you do not know whether a name is a data element, domain, structure or table type: it looks in all four.',
  },
  // Core: data.
  GetTableContents: {
    text: 'Whole rows up to a count; for chosen columns, conditions or joins `GetSqlQuery` returns less.',
    names: ['GetSqlQuery'],
  },
  GetSqlQuery: {
    text: 'Select only the columns and rows you need: it saves tokens over a whole-row read.',
  },
  // Core: tests, runs, traces, dumps.
  RunUnitTest: ASYNC_TEST_RUN,
  RunProgramUnitTest: ASYNC_TEST_RUN,
  RunFunctionGroupUnitTest: ASYNC_TEST_RUN,
  RunFunctionModuleUnitTest: ASYNC_TEST_RUN,
  RunAbapUnit: {
    text: 'Runs the tests of a whole package in one call, where one run per object would take many.',
  },
  RuntimeRunClass: {
    text: 'Only a class implementing `if_oo_adt_classrun`; other code runs through a helper class (the helper-class workaround).',
  },
  RuntimeRunProgram: {
    text: 'Takes no selection values: a report that needs them runs through a helper class (the helper-class workaround).',
  },
  RuntimeAnalyzeProfilerTrace: {
    text: 'Read the ranked view first; the raw trace data (`RuntimeGetProfilerTraceData`) is larger.',
    names: ['RuntimeGetProfilerTraceData'],
  },
  RuntimeListFeeds: {
    text: 'Serves short dumps, system messages and SAP Gateway errors: filter by user and time to keep the page small.',
  },
  // Core: transports.
  ListTransports: {
    text: 'Find an open request of your task here before you create one.',
  },
  // Both: resources and envelopes.
  CreateReadEnvelope: {
    text: 'Records many small reads to send together: fewer round trips than one call each.',
  },
  ListResources: {
    text: 'Give `query` words to find a resource or a library catalog instead of listing everything.',
  },
  WriteResource: {
    text: 'Write a large result here and pass its URI on, instead of returning it to the conversation.',
  },

  // Compact.
  HandlerGet: {
    text: 'Reads a whole source: for a class, interface, program, include or function group, read its structure with `HandlerGetPartial` first and then only the parts you need.',
    names: ['HandlerGetPartial'],
  },
  HandlerGetPartial: {
    text: 'The cheapest first read: the structure, then only the methods or parts you need, several in one call.',
  },
  HandlerUpdate: {
    text: 'Replaces the whole source: for a change to one method or range, `HandlerUpdatePartial` sends less.',
    names: ['HandlerUpdatePartial'],
  },
  HandlerUpdatePartial: {
    text: 'Prefer it for a small change: it sends only the changed part.',
  },
  HandlerLock: {
    text: 'Unlock also after a failed update: a held lock blocks the object for others until the session ends.',
  },
  HandlerActivate: {
    text: 'Give related objects in one call: they are activated together, in the order their dependencies need.',
  },
  HandlerGetData: {
    text: 'With `sql_query`, select only the columns and rows you need: it returns less than a whole-row read.',
    property: 'sql_query',
  },
  HandlerUnitTestRun: {
    text: 'Without waiting it answers the run’s id at once; read its status, then its result (`HandlerUnitTestResult`).',
    names: ['HandlerUnitTestResult'],
  },
  HandlerProfileRun: {
    text: 'Runs plainly without `profiler_id`; a class must implement `if_oo_adt_classrun`.',
  },
  HandlerDumpList: {
    text: 'Serves short dumps, system messages and SAP Gateway errors: filter by user, object and time to keep the page small.',
  },
  HandlerBatch: {
    text: 'Records many small calls to send together: fewer round trips than one call each.',
  },
  'search:HandlerSystem': {
    text: '`where_used` lists static uses only: a name a program holds in a variable is found by `search_source`. A function module is named by its name alone or as `GROUP|MODULE`. A widely used object has hundreds of users and SAP pages nothing: the terse answer opens with the counts by type — narrow with `enable_only_types` or `disable_types` (SAP’s own scope) before a medium or full read.',
    values: ['where_used', 'search_source'],
    property: 'enable_only_types',
  },
  'transport:HandlerSystem': {
    text: 'Find an open request of your task with `transports` before you create one.',
    values: ['transports'],
  },
};
