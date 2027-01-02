/**
 * The tool hints' advice (owner, 2026-12-13; its method 2026-12-16): one
 * line per tool, only where there is something the tool's schema and
 * description do not say — what it answers and how large that is next to
 * the source, its pitfalls. A line gives no order of calls and promises no
 * cheapest read: which tool a step takes is its use case's (owner,
 * 2026-12-16). Never a description sentence: the model has those from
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
 *   values; compact `HandlerRun` `run` runs plainly without `profiler_id`;
 * - `RuntimeListFeeds` and `HandlerFeed` serve dumps, system messages
 *   and SAP Gateway errors; the compact activation takes a list.
 *
 * - the granular reads list a class's methods — its own and its
 *   local and test classes', by class — and a program's
 *   events and forms by name with their include and lines, no source, and
 *   read one unit by name (a local class's method with `local_class`), its
 *   range in the include's numbering; an interface method's declaration is
 *   read from the interface.
 *
 * A line names other tools only through `names`: it is shown only where
 * every one of them is served (and, with `property`, where the tool's
 * schema has that argument); a library script only through `scripts`: it
 * is shown only where the library beside the guides serves each. A key
 * `<group>:<tool>` holds advice for one group only and wins over the
 * tool's own where it is shown; where it is not, the tool's own is.
 */

import { ELEMENT_TYPES } from '@mcp-abap-adt/lib/embeddable';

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
  /**
   * Values of other fields than the dispatch fields the line names
   * (`HandlerRead`'s `read` and `list`): shown only where the
   * schema's enum of each field lists each of its values.
   */
  readonly fieldValues?: readonly {
    readonly field: string;
    readonly values: readonly string[];
  }[];
  /** The line shown where this one is not. */
  readonly otherwise?: Advice;
}

const WHOLE_UPDATE: Advice = {
  text: 'Replaces the whole source: for a change to one method or range, `UpdateSourcePart` sends only the diff.',
  names: ['UpdateSourcePart'],
};

/** The whole read, with no word of the outline and elements parts. */
const WHOLE_ALONE: Advice = {
  text: 'Answers an object’s whole source, or its document where it has no source, as large as it; `start_line` and `end_line` answer those lines of a source alone, part `size` its size alone.',
};

/** The parts `outline` and `elements`, named where the schema lists both. */
const OUTLINE_PARTS = { field: 'part', values: ['outline', 'elements'] };

const WHOLE_BESIDE_PARTIAL: Advice = {
  text: `${WHOLE_ALONE.text.slice(0, -1)}; parts \`outline\` and \`elements\` answer a source’s structure or chosen parts.`,
  fieldValues: [OUTLINE_PARTS],
  otherwise: WHOLE_ALONE,
};

const PART_ENHANCEMENTS = [{ field: 'part', values: ['enhancements'] }];

/** What part `enhancements` of a class leaves out; where its code is read, named where served. */
const BINDINGS_ALONE: Advice = {
  text: 'Part `enhancements` lists the source code plugins at a class’s enhancement points; a class enhancement (pre-, post- and overwrite methods, added methods) is not among them.',
  fieldValues: PART_ENHANCEMENTS,
};
const CLASS_BINDINGS: Advice = {
  text: 'Part `enhancements` lists the source code plugins at a class’s enhancement points; a class enhancement (pre-, post- and overwrite methods, added methods) is not among them: its code is read by `mcp-abap://library/workaround/read-class-enhancement.js`, by the enhancement’s name or by the class.',
  fieldValues: PART_ENHANCEMENTS,
  scripts: ['workaround/read-class-enhancement'],
  otherwise: BINDINGS_ALONE,
};

/** The outline and elements parts: the outline's views and the element reads, on every group that lists them. */
const PARTIAL: Advice = {
  text: `Parts \`outline\` and \`elements\` answer an object’s structure or chosen parts, several in one call: \`outline_view\` \`kinds\` the counts of its elements by type and include, small whatever the object’s size; \`outline_view\` \`index\` the elements’ names and addresses, growing with their number; \`outline_view\` \`parts\` the elements with their interfaces and short refs — for a large program, even narrowed by element type, a large share of its source; part \`elements\` reads each element as large as its own source, by its address — its type and name, a form \`${ELEMENT_TYPES.programForm}\` — with no structure read first. A function module has no outline: its source or a range of it.`,
  property: 'outline_view',
};

/** What a class's partial reads need served: the parts, the enhancements part, the method list and unit reads. */
const CLASS_PARTIAL_VALUES = [
  OUTLINE_PARTS,
  ...PART_ENHANCEMENTS,
  { field: 'list', values: ['METHODS'] },
  {
    field: 'read',
    values: ['CLASS_DEFINITION', 'METHOD_DEFINITION', 'METHOD_BODY'],
  },
];

const ASYNC_TEST_RUN: Advice = {
  text: 'Without waiting it answers the run’s id at once; read the result by that id (`GetUnitTestResult`).',
  names: ['GetUnitTestResult'],
};

export const TOOL_ADVICE: Readonly<Record<string, Advice>> = {
  // Core: reading source.
  GetClass: {
    text: 'Answers the whole class source, its local parts excluded: as large as that source; `start_line` and `end_line` answer those lines alone, part `size` its size alone.',
    property: 'start_line',
  },
  GetInterface: {
    text: 'Answers the whole interface source: as large as it; `start_line` and `end_line` answer those lines alone, part `size` its size alone.',
    property: 'start_line',
  },
  GetProgram: {
    text: 'Answers the program’s own source, as large as it; each of its includes is read with `GetInclude` by the include’s name; `start_line` and `end_line` answer those lines alone, part `size` its size alone.',
    names: ['GetInclude'],
    property: 'start_line',
  },
  GetInclude: {
    text: 'Answers the whole include source: as large as it; `start_line` and `end_line` answer those lines alone, part `size` its size alone.',
    property: 'start_line',
  },
  GetFunctionModule: {
    text: 'Answers the whole module with its signature, as large as its source; the group’s global data is in the group’s includes; `start_line` and `end_line` answer those lines alone, part `size` its size alone.',
    property: 'start_line',
  },
  GetFunctionInclude: {
    text: 'Answers the whole function include source: as large as it; `start_line` and `end_line` answer those lines alone, part `size` its size alone.',
    property: 'start_line',
  },
  GetObjectOutline: {
    text: 'Answers an object’s structure, by view: `kinds` the counts of its elements by type and include, small whatever the object’s size; the default outline the elements it defines, growing with their number; `parts` the chosen elements with their interfaces, short refs and the addresses `GetSourcePart` reads — for a large program, even narrowed by element type, a large share of its source. A class’s own methods and a program’s events and forms are also listed by name with their lines alone, a line each, no source. A view answers terse at every `detail`; `medium` on the default outline answers it whole. A program’s includes are its elements of type `PROG/I` (`element_types`); each is then read alone.',
    names: ['GetSourcePart'],
    property: 'view',
  },
  GetSourcePart: {
    text: 'Answers the named parts alone, each as large as its own source. A form, method or module is read by its name — the address is its type and name — with no structure read first; name every part a step needs in one call. A local class’s method is addressed with its class as `scope`.',
  },
  // Core: the granular reads.
  ListClassMethods: {
    text: 'Answers the methods by class — the class’s own, then each local and test class with its includes — by name with the lines of their declaration and implementation, no source: a line per method. An interface’s method the class implements (`IF~M`) has its implementation line alone: its declaration is in the interface.',
  },
  GetClassDefinition: {
    text: 'Answers the definition part alone, no method implementation: as large as that part; `start_line` and `end_line` answer those lines alone.',
    property: 'start_line',
  },
  GetMethodSignature: {
    text: 'Answers one method’s declaration alone: a few lines; a local or test class’s method with `local_class`, the class the method list names. An interface’s method the class implements (`IF~M`, a global interface) is declared in the interface, and its declaration is read there; use the `IF~M` name the list gives (an alias reads nothing). A local interface’s method is declared in the class’s local definitions: read that include’s lines.',
  },
  GetMethodBody: {
    text: 'Answers one method, METHOD to ENDMETHOD: as large as it; a local or test class’s method with `local_class`, the class the method list names; `start_line` and `end_line`, counted from the METHOD statement as a short dump counts them, answer those lines alone.',
    property: 'start_line',
  },
  GetProgramMain: {
    text: 'Answers the main source alone, its includes read on their own: as large as it; `start_line` and `end_line` answer those lines alone.',
    property: 'start_line',
  },
  ListProgramEvents: {
    text: 'Answers the event blocks by name with their include and first and last line, no source: small, a line per block; a name repeated in one include carries its occurrence.',
  },
  ListProgramForms: {
    text: 'Answers the forms by name with their include and first and last line, no source: small, a line per form.',
  },
  GetEventBody: {
    text: 'Answers one event block alone: as large as it; a name the list shows in several includes is read with its include, a repeated one with its occurrence; `start_line` and `end_line`, in the include’s lines, answer those lines alone.',
    property: 'start_line',
  },
  GetFormBody: {
    text: 'Answers one form alone: as large as it; `start_line` and `end_line`, in the include’s lines, answer those lines alone.',
    property: 'start_line',
  },
  GetFunctionModuleSignature: {
    text: 'Answers the module’s FUNCTION statement with its parameters alone, no body: small.',
  },
  GetFunctionModuleBody: {
    text: 'Answers one module’s source, its signature included: as large as it; `start_line` and `end_line`, in the include’s lines, answer those lines alone.',
    property: 'start_line',
  },
  GetMainPrograms: {
    text: 'Answers an include’s main programs by name: small. An include is checked in the context of a main program.',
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
    text: 'One level unless asked for subpackages: smaller than the whole tree (`GetPackageTree`).',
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
    text: 'Finds object names. Use the lists or outline to locate a unit and read it by name. Use `SearchSource` when you do not know where the text appears.',
    names: ['SearchSource'],
  },
  SearchSource: {
    text: 'Read the lists and outline to find units and their lines, then read the unit you need by name. A text in objects you know — a program with all its includes, a function group, a class: name them, one call, each hit named by its include and line. Search packages when you do not know which object, include or unit holds the text. It reads every source of the packages it is given, seconds per package and longer for a wide mask such as `/FTI/*`: where-used, an object’s outline or a read of a known object come first. The search includes subpackages by default. Narrow the search to the relevant packages, never a whole application area: a wide mask (`Z*`) lists every package it matches before the first source is read, whatever `max_hits` says. Use `object_filter` as a glob over object names. A class is searched in its source and its local includes, a function group in its modules and includes, and — found in a package — a program in its main source alone: its includes are objects of their own there, reached by a mask of the name they share with the program (`ZREPORT*`), by each include’s name, or by naming the program. Hits name the module or include and its line. A snippet is the matched line, carried to the period of its statement where the statement goes on past it. A source that could not be read is named first, as not read.',
  },
  GetWhereUsed: {
    text: 'Lists static uses. For a name held in a variable, use `SearchSource` to look for the name in the object’s own packages. A function module is named by its name alone or as `GROUP|MODULE`. A widely used object has hundreds of users and SAP pages nothing: the terse answer opens with the counts by type — narrow with `enable_only_types` or `disable_types` (SAP’s own scope) before a medium or full read.',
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
    names: ['CreateClass'],
    otherwise: { text: 'Only a class implementing `if_oo_adt_classrun`.' },
  },
  RuntimeRunProgram: {
    text: 'Takes no selection values: a report that needs them runs through a helper class (the helper-class workaround).',
    names: ['CreateClass'],
    otherwise: { text: 'Takes no selection values.' },
  },
  RuntimeAnalyzeProfilerTrace: {
    text: 'Answers a ranked view of a trace: small next to the raw trace data (`RuntimeGetProfilerTraceData`), which grows with the run.',
    names: ['RuntimeGetProfilerTraceData'],
  },
  RuntimeListFeeds: {
    text: 'Serves short dumps, system messages and SAP Gateway errors: filter by user and time to keep the page small. A dump row names its runtime error, terminated program and user. The Gateway errors feed serves only its newest errors: give `from` to read further back, from the error log tables where the table lists allow them (`# route sql`); else the answer says first it is partial. `RuntimeGetDumpById` view `formatted` answers the summary and the list of sections unless `sections` names some.',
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
  WriteScript: {
    text: 'Save the working code the user chooses to keep. Its URI identifies the script to reuse, and saving improved code gives that copy a new URI for the next run.',
  },
  WriteResource: {
    text: 'Pass a large result by its resource URI. Use `kind: "script"` for code the user chooses to keep and improve for later runs.',
  },

  // Compact.
  // The whole read beside its outline and elements parts: only where those
  // serve the group's objects (sources), never on cds, ddic or rap. The
  // class enhancement's script is named only where the library serves it;
  // the partial reads' words are said either way.
  'class-interface:HandlerRead': {
    text: `${WHOLE_BESIDE_PARTIAL.text} ${CLASS_BINDINGS.text} ${PARTIAL.text} \`list\` \`METHODS\` answers the methods by class — the class’s own, then each local and test class with its includes — by name with the lines of their definition and implementation, no source: a line per method; an interface’s method the class implements (\`IF~M\`) has its implementation line alone, and \`METHOD_DEFINITION\` reads its declaration from the interface. \`read\` answers one unit alone, as large as it: \`CLASS_DEFINITION\` the definition part; with \`unit_name\`, \`METHOD_DEFINITION\` a method’s declaration, \`METHOD_BODY\` its implementation, a range of it in the include’s lines the list gives; a local or test class’s method with \`local_class\`.`,
    property: 'outline_view',
    fieldValues: CLASS_PARTIAL_VALUES,
    scripts: ['workaround/read-class-enhancement'],
    otherwise: {
      text: `${WHOLE_BESIDE_PARTIAL.text} ${BINDINGS_ALONE.text} ${PARTIAL.text} \`list\` \`METHODS\` answers the methods by class — the class’s own, then each local and test class with its includes — by name with the lines of their definition and implementation, no source: a line per method; an interface’s method the class implements (\`IF~M\`) has its implementation line alone, and \`METHOD_DEFINITION\` reads its declaration from the interface. \`read\` answers one unit alone, as large as it: \`CLASS_DEFINITION\` the definition part; with \`unit_name\`, \`METHOD_DEFINITION\` a method’s declaration, \`METHOD_BODY\` its implementation, a range of it in the include’s lines the list gives; a local or test class’s method with \`local_class\`.`,
      property: 'outline_view',
      fieldValues: CLASS_PARTIAL_VALUES,
      // The class's own partial values cut, the outline still served (an
      // interface's): the tool's own partial words stay.
      otherwise: {
        text: `${WHOLE_BESIDE_PARTIAL.text} ${BINDINGS_ALONE.text} ${PARTIAL.text}`,
        property: 'outline_view',
        fieldValues: [OUTLINE_PARTS, ...PART_ENHANCEMENTS],
        otherwise: { ...WHOLE_ALONE, otherwise: CLASS_BINDINGS },
      },
    },
  },
  'program-include:HandlerRead': {
    text: `${WHOLE_BESIDE_PARTIAL.text} A \`PROGRAM\` read answers the program’s own source; each of its includes is read as \`INCLUDE\` by the include’s name. ${PARTIAL.text} \`list\` \`EVENTS\` or \`FORMS\` answers a program’s event blocks or forms by name with their include and first and last line, no source: small. \`read\` answers one unit alone, as large as it: \`MAIN_PROGRAM\` the main source, its includes read on their own; with \`unit_name\`, \`EVENT_BODY\` an event block — with \`program_include\` for a name the list shows in several includes, \`occurrence\` for one repeated in an include —, \`FORM_BODY\` a form; a range of it in the include’s lines the list gives. A program’s includes are its outline’s elements of type \`PROG/I\` (\`element_types\`); each is then read alone.`,
    values: ['PROGRAM', 'INCLUDE'],
    property: 'outline_view',
    fieldValues: [
      OUTLINE_PARTS,
      { field: 'list', values: ['EVENTS', 'FORMS'] },
      { field: 'read', values: ['MAIN_PROGRAM', 'EVENT_BODY', 'FORM_BODY'] },
    ],
    otherwise: {
      text: `${WHOLE_ALONE.text} A \`PROGRAM\` read answers the program’s own source; each of its includes is read as \`INCLUDE\` by the include’s name.`,
      values: ['PROGRAM', 'INCLUDE'],
    },
  },
  'function:HandlerRead': {
    text: `${WHOLE_BESIDE_PARTIAL.text} ${PARTIAL.text} \`read\` \`FUNCTION_MODULE_SIGNATURE\` answers a module’s FUNCTION statement with its parameters alone, no body: small; \`FUNCTION_MODULE_BODY\` its source, its signature included, as large as it, a range of it in the include’s lines; on a \`FUNCTION_GROUP\` the module is named by \`unit_name\`.`,
    property: 'outline_view',
    fieldValues: [
      OUTLINE_PARTS,
      {
        field: 'read',
        values: ['FUNCTION_MODULE_SIGNATURE', 'FUNCTION_MODULE_BODY'],
      },
    ],
    otherwise: WHOLE_BESIDE_PARTIAL,
  },
  HandlerWrite: {
    text: 'An update replaces the whole source: for a change to one method or range, `part` `edits` sends only the changed part. Unlock also after a failed update: a held lock blocks the object for others until the session ends. Give related objects to one activation: they are activated together, in the order their dependencies need.',
  },
  'search:HandlerRead': {
    text: 'List the versions first (part `versions`). Use the version numbers from the list to read or compare versions (parts `version_source`, `version_diff`).',
    fieldValues: [
      { field: 'part', values: ['versions', 'version_source', 'version_diff'] },
    ],
  },
  HandlerGetData: {
    text: 'With `sql_query`, select only the columns and rows you need: it returns less than a whole-row read.',
    property: 'sql_query',
  },
  HandlerTest: {
    text: 'A unit-test run started without waiting answers its id at once: read its status (unit_status), then its result (unit_result).',
    values: ['unit_status', 'unit_result'],
  },
  HandlerRun: {
    text: '`run` runs plainly without `profiler_id`; a class must implement `if_oo_adt_classrun`. `unit_run` without waiting answers the run’s id at once.',
    values: ['run', 'unit_run'],
    otherwise: {
      text: '`unit_run` without waiting answers the run’s id at once.',
      values: ['unit_run'],
    },
  },
  HandlerFeed: {
    text: 'Serves short dumps, system messages and SAP Gateway errors: filter by user, object and time to keep the page small. A dump row names its runtime error, terminated program and user. The Gateway errors feed serves only its newest errors: give `from` to read further back, from the error log tables where the table lists allow them (`# route sql`); else the answer says first it is partial. `view` reads one dump or Gateway error by the link of its list entry; `dump_view` `formatted` answers the summary and the list of sections unless `dump_sections` names some.',
  },
  HandlerBatch: {
    text: 'Records many small calls to send together: fewer round trips than one call each.',
    values: ['begin', 'end'],
  },
  HandlerResource: {
    text: 'Give `list` `query` words to find a resource or a library catalog instead of listing everything. Pass a large result by its resource URI; `write` with `kind: "script"` saves the working code the user chooses to keep: its URI identifies the script to reuse, and saving improved code gives that copy a new URI for the next run.',
    values: ['list', 'write'],
  },
  'search:HandlerSearch': {
    text: 'Read the lists and outline to find units and their lines, then read the unit you need by name. Search the source when you do not know which object, include or unit holds the text. It reads every source of the packages it is given, seconds per package and longer for a wide mask such as `/FTI/*`: where-used, an object’s outline or a read of a known object come first. `search_source` includes subpackages by default. Its `object_filter` is a glob over the objects’ names in scope. A class is searched in its source and its local includes, a function group in its modules and includes, and a program in its main source alone. A program’s includes are objects of their own. Reach them by a mask of the name they share with the program (`ZREPORT*`) or by each include’s name. Hits name the module or include and its line. A snippet is one matched line. `where_used` lists static uses. For a name held in a variable, use `search_source` if you cannot locate the unit from its structure. A function module is named by its name alone in `object_name`, its group, when known, in `parent_name`. A widely used object can have hundreds of users. SAP returns them in one list. The terse answer opens with counts by type. Narrow SAP’s scope with `enable_only_types` or `disable_types` before a medium or full read.',
    values: ['where_used', 'search_source'],
    property: 'enable_only_types',
  },
  'transport:HandlerSearch': {
    text: 'Find an open request of your task with `transports` before you create one.',
    values: ['transports'],
  },
};
