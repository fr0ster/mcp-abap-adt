import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { tsxCommand } from '../../helpers/platform';
import { repositoryRoot } from '../../helpers/repoRoot';

/**
 * **The long tools on the approved list** (`tools/long-handlers.json`,
 * approved tool by tool): 19.0.0 gave them `timeout`; 24.0.0 (D24, the
 * owner) removes it and gives each `background` (default true) instead —
 * nothing else for it.
 */
const LONG_TOOLS = new Set(
  (
    JSON.parse(
      readFileSync(
        join(repositoryRoot(__dirname), 'tools', 'long-handlers.json'),
        'utf8',
      ),
    ) as Array<{ tool: string }>
  ).map((entry) => entry.tool),
);

/**
 * The tool surface is a contract with callers who never read this repository.
 *
 * `detail` is the one addition the adt-clients 19 migration may make; anything
 * else moving is a regression, and this is where it is caught.
 *
 * `scripts/list-tools.ts` answers a FLAT ARRAY of
 * `{ group, name, inputs, available_in }`, where `inputs` is a formatted
 * string — `"table_name*, max_rows"`, with `*` marking required and the
 * sentinel `"(none)"` for a tool that takes nothing — and `available_in` is
 * a sorted, comma-joined list of SAP environments, or the sentinel
 * `"(everywhere)"` for a tool that declares none. Not an object keyed by
 * group, and not a `params` array: a test written against either would fail
 * on an unchanged surface and the ratchet would be useless from the first
 * task onward.
 *
 * **`available_in` is checked here too, and was not always.** The parameter
 * comparison below only ever read `inputs` — a tool that gained or lost an
 * environment passed it silently, unless a `legacyExposure`/`legacyThrows`
 * ledger elsewhere happened to name that exact tool. Two earlier tasks
 * recorded the gap without closing it; this file is the ratchet, so this is
 * where it closes: a changed `available_in`, in either direction, fails the
 * same way an added or removed parameter does.
 */
describe('the MCP tool surface', () => {
  type Row = {
    group: string;
    name: string;
    inputs: string;
    available_in: string;
  };

  const read = (rows: Row[]) =>
    new Map(rows.map((r) => [`${r.group}/${r.name}`, r.inputs]));
  const availability = (rows: Row[]) =>
    new Map(rows.map((r) => [`${r.group}/${r.name}`, r.available_in]));
  const parameters = (inputs: string) =>
    inputs === '(none)' ? [] : inputs.split(', ');

  const frozen: Row[] = JSON.parse(
    readFileSync(
      join(
        repositoryRoot(__dirname),
        'tests',
        'fixtures',
        'tools',
        'surface.json',
      ),
      'utf8',
    ),
  );

  const current: Row[] = JSON.parse(
    execFileSync(
      ...tsxCommand([
        '--tsconfig',
        'tsconfig.test.json',
        'scripts/list-tools.ts',
      ]),
      {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      },
    ),
  );

  it('enumerates the whole surface, so the assertions below are not vacuous', () => {
    // A run that listed nothing would satisfy every comparison that follows.
    // 19.0.0: the 112 low tools left the surface, and their rows the
    // fixture — 264 remain; 21.0.0 adds RunAbapUnit, 265.
    assert.ok(frozen.length > 250);
    assert.equal(current.length, frozen.length);
  });

  // 24.0.0: GetSqlQuery (from system) and GetTableContents (from readonly)
  // moved to the data group, DataHandlersGroup, which a set serves only with
  // --enable-data-tools. Their rows changed group, nothing else.
  it('has the same tools in the same groups', () => {
    assert.deepStrictEqual(
      [...read(current).keys()].sort(),
      [...read(frozen).keys()].sort(),
    );
  });

  it('changes no parameter except by adding detail', () => {
    const now = read(current);
    for (const [tool, before] of read(frozen)) {
      const after = now.get(tool);
      if (after === before) continue;

      const had = parameters(before);
      const has = parameters(after ?? '(none)');

      // Nothing may leave, and what may arrive is `detail` — optional, so it
      // carries no `*` — or, on the two DDLX check tools, `version`.
      //
      // **Why that second exception exists.** The DDLX checkruns endpoint
      // does not fall back to the version that exists: an activated
      // extension answers `notProcessed` when asked for `inactive`, which is
      // what the shipped default asked for, so from these two tools an
      // activated extension could not be checked at all (#178, eseuve). A
      // parameter was the only way to say which one — measured on trial and
      // captured in `check-ddlx-active-version` /
      // `check-ddlx-inactive-version`.
      //
      // **Third exception: two compact runtime tools closed real coverage
      // gaps against the readonly surface.** `HandlerProfileView` (now `HandlerRead` of a `RUNTIME_PROFILE`) only ever returned the raw trace payload
      // (`handleRuntimeGetProfilerTraceData`) — the dedicated analysis
      // endpoint (`handleRuntimeAnalyzeProfilerTrace`, totals + top-ranked
      // entries) had no compact tool at all, so `mode` (raw|analyze, default
      // raw) and `top` (analyze's row limit) were added. `HandlerDumpList`
      // hardcoded `feed_type: 'dumps'` into `handleRuntimeListFeeds`, which
      // also serves `system_messages` and `gateway_errors` — two more feed
      // types compact could not reach — so `feed_type` (default 'dumps') was
      // added instead of new tool names.
      //
      // **Fourth exception: `CreateTransportTask` gained `task_type`.** A task
      // `newtask` creates is Unclassified, and on premise the first
      // `addobject` onto it is refused (`SCTS_ADT_MSG 009` / TK127, measured
      // on premise 2026-09-25) until `changetasktype` gives it a type. The tool
      // now types the task itself, `S` by default; the parameter is how a
      // caller asks for Repair (`R`) or leaves it Unclassified (`X`).
      //
      // **Sixth exception: six check tools gained `version`** — CheckDomain,
      // CheckDataElement, CheckBehaviorDefinition, CheckProgram,
      // CheckFunctionGroup and CheckInterface.
      // They could only ask about the inactive version, and an object that
      // is only active has none: SAP answered "Error while importing object
      // … from the database" for the shared domain and data element (an on-premise system,
      // 2026-09-25). Every other DDIC check already took a version.
      //
      // **Fifth exception: seven low-tier writes gained `transport_request`.**
      // They had none, so a caller's request number was dropped and the write
      // went out without `corrNr` — refused on premise with "Parameter corrNr
      // could not be found." (SADT_RESOURCE 017, on premise 2026-09-25). Every other
      // low-tier write already carried it.
      // **One relaxation, and it is a relaxation rather than a loss.**
      // `CheckPackage`/`CheckPackageLow` required `super_package` and never sent
      // it: the guard refused the call before any request, so a package with no
      // parent — `super_package: ""`, which is what a top-level package has —
      // could not be checked at all. Measured on a BTP trial 2026-09-28: the
      // suite's own `ZMCP_SHR_PKG` answered `isError: true` with nothing on the
      // wire while the other nine check tools passed. The parameter is still
      // accepted, so no caller's request becomes invalid; it only stopped being
      // mandatory. `super_package*` therefore leaves and `super_package`
      // arrives, which is this one pair and nothing else.
      const MAY_RELAX_REQUIRED: Record<string, string> = {
        'high/CheckPackage': 'super_package',
        'low/CheckPackageLow': 'super_package',
        // 26.6.0: without it the type is found by the implementation's name.
        'readonly/GetEnhancementImpl': 'enhancement_spot',
      };
      const relaxed = MAY_RELAX_REQUIRED[tool];
      // **19.0.0, several objects per call (spec §11, owner-approved).** A
      // tool that took one root object takes several, read in the same
      // envelopes: the list argument arrives beside the single one, exactly
      // one of them given (the handler checks it), so the single one stops
      // being required. Each pair below is that move and nothing else —
      // and, with terse answers (24.2.0, step 3), `detail` where the tool
      // gained it.
      const LIST_ARGUMENTS: Record<
        string,
        { relaxed: string[]; added: string[] }
      > = {
        'readonly/GetPackageContents': {
          relaxed: ['package_name'],
          added: ['detail', 'package_names'],
        },
        'system/GetPackageTree': {
          relaxed: ['package_name'],
          added: ['detail', 'package_names'],
        },
        'search/GetObjectsList': {
          relaxed: ['parent_name', 'parent_tech_name', 'parent_type'],
          added: ['detail', 'objects'],
        },
        'system/GetObjectInfo': {
          relaxed: ['parent_type', 'parent_name'],
          added: ['objects'],
        },
        'readonly/GetStructuresList': {
          relaxed: ['structure_name'],
          added: ['detail', 'structure_names'],
        },
        'readonly/GetEnhancements': {
          relaxed: ['object_name', 'object_type'],
          added: ['detail', 'objects'],
        },
        // 26.6.0, decided by the owner (2026-12-24): `kind`, the kind of
        // SAPscript text; FORM, STYLE and STANDARD_TEXT name their own text
        // object, so `object` is required only without one, or with
        // LONG_TEXT.
        'readonly/GetLongText': {
          relaxed: ['object'],
          added: ['kind'],
        },
        // `container` names whose text elements PROG/PX is (optional: required
        // with PROG/PX alone, the code it arrived with).
        // 24.2.1: `in_object`, the code lines of one using object's
        // usages (owner-approved): optional, nothing else changes.
        // 26.6.0: `object_identifiers`, the code lines of usages already
        // listed (owner-approved): optional, nothing else changes.
        'system/GetWhereUsed': {
          relaxed: ['object_name', 'object_type'],
          added: [
            'container',
            'detail',
            'in_object',
            'object_identifiers',
            'objects',
          ],
        },
        // 26.6.0 (2026-12-25): the objects to search beside the packages,
        // exactly one of them given, so packages stops being required.
        'search/SearchSource': {
          relaxed: ['packages'],
          added: ['objects'],
        },
      };
      const listed = LIST_ARGUMENTS[tool];
      const listRelaxed = (p: string) =>
        listed?.relaxed.some((name) => p === `${name}*` || p === name) === true;
      // **One tightening, decided by the user (2026-10-11).** The two ABAP
      // debugger starts require at least one breakpoint (`minItems: 1`), as the
      // compact start already did: a model may start a run and forget the
      // breakpoints, and a listener with none of its own catches nothing it
      // asked for. `breakpoints` leaves and `breakpoints*` arrives, which is this
      // one pair per tool and nothing else. It lands in the 18.0.0 major.
      //
      // **A second, decided by the owner for the next major (#329).**
      // `ValidateServiceBinding` requires `package_name`: the transport check
      // it runs names the binding's package, and every call without one was
      // refused (before, adt-clients failed on it with a TypeError). The
      // schema now says what the handler already required: `package_name`
      // leaves and `package_name*` arrives, this one pair and nothing else.
      // **A third, decided by the owner (24.0.0).** `CreateDomain` requires
      // `package_name`: SAP creates no domain without one, and the handler
      // refused every call without it while the schema said optional.
      const MAY_TIGHTEN_REQUIRED: Record<string, string> = {
        'debug/DebugStartListener': 'breakpoints',
        'debug/DebugTakeOverListener': 'breakpoints',
        'high/ValidateServiceBinding': 'package_name',
        'high/CreateDomain': 'package_name',
        // **A fourth, decided by the owner (#391).** The data tools' row
        // count is required: the model states it, the server picks none.
        'data/GetSqlQuery': 'row_number',
        'data/GetTableContents': 'max_rows',
        // and MemorySnapshotGet/Delta's `max_objects`: SAP requires a count
        // of the ranking, children and references views, and the server's
        // 50 went.
        'debug/MemorySnapshotGet': 'max_objects',
        'debug/MemorySnapshotDelta': 'max_objects',
        // The same two in the readonly group, where they are served too
        // (#408).
        'readonly/MemorySnapshotGet': 'max_objects',
        'readonly/MemorySnapshotDelta': 'max_objects',
      };
      const tightened = MAY_TIGHTEN_REQUIRED[tool];
      // **19.0.0, internal batches (spec §11).** A parallelism knob the
      // batched version makes meaningless is removed: `SearchSource`'s
      // `concurrency`, and nothing else.
      //
      // **24.0.0, decided by the owner (D2).** SAP ignores both on create
      // (measured on premise): `CreateClass`'s `abstract` and
      // `CreateProgram`'s `program_type` are removed, and nothing else.
      //
      // **24.0.0, decided by the owner (D9, #4).** No tool of the full set
      // issues a lock handle, and a handle the instance did not issue is
      // refused: `UpdateBehaviorDefinition`'s and `UpdateMetadataExtension`'s
      // `lock_handle` are removed — each locks, writes and unlocks itself.
      //
      // **24.0.0, decided by the owner (DO11).** No deadline of the server's
      // ends a scan: `SearchSource`'s `time_budget_ms` and `timeout` are
      // removed.
      //
      // **24.0.0, decided by the owner (DO15, DO20).** `SearchSource` answers
      // hits only and reads every target in one run: `emit_no_hits` and
      // `max_objects` are removed (and `start_at`, never in this fixture).
      const REMOVED: Record<string, string[]> = {
        'search/SearchSource': [
          'concurrency',
          'time_budget_ms',
          'timeout',
          'emit_no_hits',
          'max_objects',
        ],
        'high/CreateClass': ['abstract'],
        'high/CreateProgram': ['program_type'],
        'high/UpdateBehaviorDefinition': ['lock_handle'],
        'high/UpdateMetadataExtension': ['lock_handle'],
      };
      // **26.6.0, decided by the owner (2027-01-01).** A version is named by
      // its object and its number in the object's version list, not by the
      // address SAP gives it: the `content_uri` arguments go, `version_id`
      // ones come in their place, beside the arguments the type's version
      // list names its object by.
      const byAddress = had.filter((p) => p.startsWith('content_uri'));
      const listOf = tool
        .replace('VersionSource', 'Versions')
        .replace('VersionDiff', 'Versions');
      const byNumber =
        byAddress.length === 0
          ? []
          : [
              ...parameters(now.get(listOf) ?? '(none)').filter(
                (p) => p !== 'detail' && !had.includes(p),
              ),
              ...byAddress.map((p) => p.replace('content_uri', 'version_id')),
            ];
      const removed = [...(REMOVED[tool] ?? []), ...byAddress];
      assert.deepStrictEqual(
        {
          tool,
          lost: had.filter(
            (p) =>
              !has.includes(p) &&
              !removed.includes(p) &&
              p !== `${relaxed ?? '\u0000'}*` &&
              p !== tightened &&
              !(listRelaxed(p) && has.includes(p.replace(/\*$/, ''))) &&
              // 24.0.0 (D24, the owner): no long tool takes `timeout`.
              !(
                LONG_TOOLS.has(tool.slice(tool.indexOf('/') + 1)) &&
                p === 'timeout'
              ),
          ),
        },
        {
          tool,
          lost: [],
        },
      );
      const MAY_GAIN_VERSION = new Set([
        'high/CheckMetadataExtension',
        'low/CheckMetadataExtensionLow',
      ]);
      const EXTRA_ALLOWED_ADDITIONS: Record<string, string[]> = {
        // Background runs (19.0.0): the run tools take `background`, optional,
        // no default — without it a run waits as before.
        'runtime/RuntimeRunClass': ['background'],
        'runtime/RuntimeRunProgram': ['background'],
        // 26.6.0 (the owner, the bench's round 1): a trace view's window —
        // `name`, `limit`, `offset`, all optional; without them the whole
        // view, as before.
        'compact/HandlerProfileView': [
          'mode',
          'top',
          'name',
          'limit',
          'offset',
        ],
        'system/RuntimeGetProfilerTraceData': ['name', 'limit', 'offset'],
        // 26.6.0 (#497, the owner 2026-12-29): a range of a stored ATC
        // result's findings, `from` and `count`, both optional — without
        // them every finding, as before.
        'system/GetATCResult': ['count', 'from'],
        // 26.6.0 (the owner, the bench's round 1): several types in one
        // call, `object_types`, optional, beside `object_type`.
        'search/SearchObject': ['object_types'],
        'compact/HandlerDumpList': ['feed_type'],
        // #391 (the owner: no bound of the server's): the AMDP table read
        // asked SAP for 100 records whatever the caller wanted; `row_number`,
        // required, no default: SAP refuses a data preview without a
        // count, on premise and on the cloud (`400`, SY 530; measured 2026-11-30).
        'debug/AmdpDebugGetTable': ['row_number*'],
        // #391: the object types list asked SAP for 999 whatever the caller
        // wanted; `max_item_count`, optional, no default.
        'system/GetAdtTypes': ['max_item_count'],
        // Issue #261: the dumps feed filters on the attributes its descriptor
        // declares; the user filter was the only one reachable before.
        // 19.0.0, several feeds per call (spec §11): `feed_types` beside
        // `feed_type`, which was never required.
        'system/RuntimeListFeeds': [
          'detail',
          'runtime_error',
          'exception',
          'object_name',
          'package',
          'component',
          'feed_types',
          // 2026-12-25: ADT's Gateway error feed serves only its newest
          // errors; a window it does not reach is read from the log tables,
          // filtered by the service.
          'service',
        ],
        'high/CreateTransportTask': ['task_type'],
        // 24.0.0 (the owner, 2026-11-16): the request's own task is created
        // Unclassified (CL_CTS_ADT_RES_OBJ_RECORD), and the create types it,
        // `S` by default; `task_type` asks for `R` or leaves it `X`.
        'high/CreateTransport': ['task_type'],
        // 20.1.0 (#286): the unit-test start tools take `runner` (async |
        // sync, default async — without it a run is what it was); the
        // synchronous run of a function module addresses it under its group,
        // so that tool takes `function_group_name`, optional, which runner
        // sync requires. All four take `scope`, compact HandlerUnitTestRun's
        // shape, optional, sent to either runner (adt-clients' defaults
        // without it).
        'high/RunUnitTest': ['runner', 'scope'],
        'high/RunProgramUnitTest': ['runner', 'scope'],
        'high/RunFunctionGroupUnitTest': ['runner', 'scope'],
        'high/RunFunctionModuleUnitTest': [
          'function_group_name',
          'runner',
          'scope',
        ],
        // 19.1.0 (#300): reading each leaf's metadata for its description is
        // the caller's choice, `include_descriptions` (default false), as in
        // GetPackageContents and GetPackageTree.
        // The terse answers' follow-up: `detail` (default terse) beside it.
        'system/GetObjectInfo': ['detail', 'include_descriptions'],
        // 24.0.0 (DO23): SearchSource's answer level and its hit limit,
        // both optional — without them the answer is as before.
        // 26.6.0 (owner, 2027-01-02): more texts in one search, and the
        // source lines beside a match, all optional.
        'search/SearchSource': [
          'answer',
          'detail',
          'max_hits',
          'lines_after',
          'lines_before',
          'or_queries',
          'regex',
        ],
        // 24.2.0 (adt-strategies 0.28.0): the gateway error log reads an
        // error's detail by its OPID under the kind the list answers, both
        // optional — without them the tool lists, as before.
        'system/RuntimeGetGatewayErrorLog': [
          'detail',
          'opid',
          'detail_kind',
          // 2026-12-25: the log tables are read by service where ADT serves
          // only its newest errors.
          'service',
        ],
        // 2026-12-25: the formatted view answers its summary and sections;
        // `sections` names those to read, or `all`.
        'system/RuntimeGetDumpById': ['sections'],
        // 19.0.0: one Get<Type> per type; a type with a source reads one
        // part per call, `part` (source | metadata, default source), optional.
        'high/GetClass': ['part', 'start_line', 'end_line'],
        // 26.6.0: the metadata of an implementation, of either type.
        'readonly/GetEnhancementImpl': ['part'],
        'high/GetInterface': ['part', 'start_line', 'end_line'],
        'high/GetProgram': ['part', 'start_line', 'end_line'],
        'high/GetTable': ['part', 'start_line', 'end_line'],
        'high/GetStructure': ['part', 'start_line', 'end_line'],
        'high/GetDdl': ['part', 'start_line', 'end_line'],
        'high/GetServiceDefinition': ['part', 'start_line', 'end_line'],
        'high/GetServiceBinding': ['part'],
        'high/GetBehaviorDefinition': ['part', 'start_line', 'end_line'],
        'high/GetBehaviorImplementation': ['part', 'start_line', 'end_line'],
        'high/GetMetadataExtension': ['part', 'start_line', 'end_line'],
        'high/GetFunctionModule': ['part', 'start_line', 'end_line'],
        // 26.6.0: a function group has a source, its main program (the
        // function pool), read as GetProgram reads one.
        'readonly/GetFunctionGroup': ['part', 'start_line', 'end_line'],
        'high/GetFunctionGroup': ['part', 'start_line', 'end_line'],
        // The ninth deliberate move (below): GetInclude reads the include's
        // metadata too, `part` and `version` optional.
        'readonly/GetInclude': ['part', 'version', 'start_line', 'end_line'],
        // The ninth deliberate move too: GetTableType reads at the version
        // asked, `version` optional (active by default).
        'readonly/GetTableType': ['version'],
        'high/GetTableType': ['version'],
        'low/UpdateClassLow': ['transport_request'],
        'low/UpdateClassTestClassesLow': ['transport_request'],
        'low/UpdateDdlLow': ['transport_request'],
        'low/UpdateMetadataExtensionLow': ['transport_request'],
        'low/UpdateInterfaceLow': ['transport_request'],
        'low/UpdateStructureLow': ['transport_request'],
        'low/UpdateProgramLow': ['transport_request'],
        'high/CheckDomain': ['version'],
        'low/CheckDomainLow': ['version'],
        'high/CheckDataElement': ['version'],
        'low/CheckDataElementLow': ['version'],
        'high/CheckBehaviorDefinition': ['version'],
        'low/CheckBdefLow': ['version'],
        'high/CheckProgram': ['version'],
        'low/CheckProgramLow': ['version'],
        'high/CheckFunctionGroup': ['version'],
        'low/CheckFunctionGroupLow': ['version'],
        'high/CheckInterface': ['version'],
        'low/CheckInterfaceLow': ['version'],
        // The eighth of the same family, found while reviewing the other
        // seven: `core/package/update.ts` appends `&corrNr=` when a transport
        // is given and `IPackageConfig` declares `transportRequest`, but the
        // schema never offered one — so a transportable package could not be
        // updated through this tool at all.
        'low/UpdatePackageLow': ['transport_request'],
        // adt-clients 29 (fr0ster/mcp-abap-adt-clients#217): the two ABAP debugger
        // starts take whose requests are caught, the debugging mode and the
        // debugger settings. All three optional.
        'debug/DebugStartListener': [
          'request_user',
          'debugging_mode',
          'settings',
        ],
        'debug/DebugTakeOverListener': [
          'request_user',
          'debugging_mode',
          'settings',
        ],
        // 24.0.0 (plan Appendix B): the result read took them and its schema
        // dropped them; declared now, both optional.
        'readonly/GetUnitTestResult': ['format', 'with_navigation_uris'],
        'high/GetUnitTestResult': ['format', 'with_navigation_uris'],
        // 24.0.0 (static types): GetEnhancements read them and its schema
        // dropped them; declared now, each optional.
        'readonly/GetEnhancements': [
          'detailed',
          'include_nested',
          'max_includes',
          'program',
        ],
        // 24.0.0 (D5, the owner's DO1): the source reads take a line range,
        // `start_line` and `end_line`, each optional; the server cuts the
        // source its one GET answered (ADT serves no part of a source).
        'readonly/GetClass': ['start_line', 'end_line'],
        'readonly/GetInterface': ['start_line', 'end_line'],
        'readonly/GetProgram': ['start_line', 'end_line'],
        'readonly/GetTable': ['start_line', 'end_line'],
        'readonly/GetStructure': ['start_line', 'end_line'],
        'readonly/GetDdl': ['start_line', 'end_line'],
        'readonly/GetServiceDefinition': ['start_line', 'end_line'],
        'readonly/GetBehaviorDefinition': ['start_line', 'end_line'],
        'readonly/GetBehaviorImplementation': ['start_line', 'end_line'],
        'readonly/GetMetadataExtension': ['start_line', 'end_line'],
        'readonly/GetFunctionModule': ['start_line', 'end_line'],
        'readonly/GetFunctionInclude': ['start_line', 'end_line'],
        // 24.3.0 (#401, part "size" on every source read): a class's local
        // includes had no `part`; they take it now, source | size, optional,
        // default source — without it the read is as before.
        'high/GetLocalDefinitions': ['part', 'start_line', 'end_line'],
        'high/GetLocalTypes': ['part', 'start_line', 'end_line'],
        'high/GetLocalMacros': ['part', 'start_line', 'end_line'],
        'high/GetLocalTestClass': ['part', 'start_line', 'end_line'],
        'readonly/GetLocalDefinitions': ['part'],
        'readonly/GetLocalTypes': ['part'],
        'readonly/GetLocalMacros': ['part'],
        'readonly/GetLocalTestClass': ['part'],
        // 24.3.0 (#401): the outline's views, `view` (kinds | parts) and the
        // parts view's filters, each optional — without them the outline is
        // answered as before.
        // 24.3.0 (#401): HandlerGet's parts size, source_part and outline
        // take the targets, a range and the outline's view and filters,
        // each optional.
        'compact/HandlerGet': [
          'targets',
          'start_line',
          'end_line',
          'view',
          'element_types',
          'element_name',
          'parent',
        ],
        // 26.6.0: `source_of`, the elements' sources beside the parts view,
        // optional.
        'system/GetObjectOutline': [
          'view',
          'element_types',
          'element_name',
          'parent',
          'source_of',
        ],
        // 24.0.0 (D2): each lost one argument (`REMOVED`) and gained none.
        'high/CreateClass': [],
        'high/CreateProgram': [],
        // 24.0.0 (D9): each lost `lock_handle` (`REMOVED`) and gained none.
        'high/UpdateBehaviorDefinition': [],
        'high/UpdateMetadataExtension': [],
      };
      const isLong = LONG_TOOLS.has(tool.slice(tool.indexOf('/') + 1));
      const gainsTimeout = isLong && !had.includes('timeout');
      const added = has.filter(
        (p) =>
          !had.includes(p) &&
          p !== relaxed &&
          p !== `${tightened}*` &&
          !(listRelaxed(p) && had.includes(`${p}*`)) &&
          !(gainsTimeout && p === 'timeout') &&
          // 24.0.0 (D24, the owner): every long tool gains `background`
          // (default true) and loses `timeout`.
          !(isLong && p === 'background'),
      );
      // A long tool whose only change is its `timeout` (gained, or moved
      // first in the list) gained nothing else.
      if (isLong && added.length === 0) continue;
      assert.deepStrictEqual(
        { tool, added: [...added].sort() },
        {
          tool,
          added: [
            ...byNumber,
            ...(byNumber.length > 0
              ? []
              : listed !== undefined
                ? [...listed.added, ...(EXTRA_ALLOWED_ADDITIONS[tool] ?? [])]
                : MAY_GAIN_VERSION.has(tool)
                  ? ['version']
                  : relaxed !== undefined
                    ? (EXTRA_ALLOWED_ADDITIONS[tool] ?? [])
                    : (EXTRA_ALLOWED_ADDITIONS[tool] ??
                      (tightened !== undefined ? [] : ['detail']))),
          ].sort(),
        },
      );
    }
  });

  /**
   * The snapshot moved once, deliberately, and this is what it moved by.
   *
   * Every tool that declared `legacy` stopped: support for legacy systems
   * (BASIS < 7.50) is parked on `parked/legacy-support` until it can be tried
   * against a live one. Nothing in this repository ever was — the environment
   * was declared on 142 tools, and `available_in` naming an environment
   * nobody had verified is a claim rather than a fact.
   *
   * The refreeze was checked rather than trusted: `inputs` had to match the
   * old snapshot row for row, and each `available_in` had to equal the old
   * one with `legacy` removed and nothing else. A tool that had quietly
   * gained or lost anything else would have stopped the refreeze.
   */
  /**
   * The second deliberate move: three tools arrived.
   *
   * ATC was in `@mcp-abap-adt/adt-clients` 19 and exposed by nothing here —
   * `AdtRuntimeClient.getAtc()` with the variant, the worklist, the run, its
   * status and its findings, and no `src/handlers/atc` to reach them. The
   * refreeze was checked rather than trusted: every existing row had to match
   * the old snapshot exactly, in `inputs` and in `available_in`, and the only
   * difference allowed was these three names appearing. A tool that had
   * quietly gained or lost anything else would have stopped it.
   */
  /**
   * **The third deliberate move: `DebugSetSettings` arrived** with the debugger
   * on adt-clients 29 — the settings at the current stop. Every other row was
   * checked unchanged.
   */
  /**
   * **The fourth deliberate move: two tools left (19.0.0).** The deprecated
   * `RuntimeRunClassWithProfiling` and `RuntimeRunProgramWithProfiling` are
   * deleted, as the user decided with the long-tool list (2026-10-13):
   * `RuntimeRunClass` / `RuntimeRunProgram` with `profile=true` and the
   * profiler tools do what they did. Their rows left the snapshot; every
   * other row was checked unchanged.
   */
  /**
   * **The fifth deliberate move: `SearchSource` is available on cloud too
   * (19.0.0).** It scans what the package walk and the source reads answer,
   * and both answered on an SAP BTP ABAP trial (2026-10-21); its row's
   * `available_in` moved from `onprem` to `cloud, onprem`, every other row
   * was checked unchanged.
   */
  /**
   * **The sixth deliberate move: `RunAbapUnit` arrived (#329, high group,
   * beside the per-object run tools).** ABAP Unit by a run target, an object
   * of any type of the run registry or a package, through adt-clients'
   * generic runner. A test run can change data in the system, so no
   * read-only binary serves it. Every other row was checked unchanged.
   */
  /**
   * **The seventh deliberate move: the run tools left the system group
   * (#329).** `RuntimeRunClass`, `RuntimeRunProgram` and
   * `RuntimeCreateProfilerTraceParameters` change the system (the code a run
   * executes can change data; a trace parameter set is created), so they
   * moved to `RuntimeRunHandlersGroup` (`runtime`), which only the full
   * binaries serve. Their rows changed only `group`; every other row was
   * checked unchanged.
   */
  /**
   * **The eighth deliberate move: `wait` (#329).** The tools that start an
   * ABAP Unit run and wait for it — `RunUnitTest`, `RunCdsUnitTest`,
   * `RunProgramUnitTest`, `RunFunctionGroupUnitTest`,
   * `RunFunctionModuleUnitTest` and `RunAbapUnit` — take `wait`, optional,
   * default true: `false` answers the run id right after the start. Their
   * rows gained it in the snapshot; every other row was checked unchanged.
   */
  /**
   * **The ninth deliberate move: `CreateInclude`, `UpdateInclude`,
   * `UpdateIncludeMetadata`, `DeleteInclude`, `ActivateInclude`,
   * `GetTableType`, `CreateTableType`, `UpdateTableType`, `DeleteTableType`,
   * `ActivateTableType`, `CheckTableType` and `GetTableTypeVersions`
   * arrived** (the server writes program includes and table types). A table
   * type's version list only: SAP refuses its version source (403, measured on
   * premise and on ABAP cloud), so no source or diff tool came with it. The new full-set
   * tools of that work: the include tools on premise only, the table-type
   * tools on premise and cloud. `GetInclude` reads the include's metadata
   * too: its row gained `part` and `version` (both optional; without them
   * the source is read as before). `GetTableType` reads at a version: its
   * row gained `version` (optional, active by default). Every other row was
   * checked unchanged.
   *
   * **23.0.1: `GetMainPrograms` arrived** (on premise only): an include's main
   * programs, one read of `…/programs/includes/{name}/mainprograms`. Every
   * other row was checked unchanged.
   *
   * **23.1.0: `ListATCResults` and `GetATCResult` arrived** (on premise and
   * cloud): the stored ATC results, `GET …/atc/results` and one by its
   * Display ID. Every other row was checked unchanged.
   *
   * **A table's technical settings and the text elements arrived**
   * (`GetTableSettings`, `UpdateTableSettings`, `GetTextElements`,
   * `UpdateTextElements`, on premise and cloud): adt-clients 46.1.0's
   * `getTableSettings()` and `getTextElements()`. Every other row was checked
   * unchanged.
   *
   * **24.3.0: the reads of a class's local includes joined the readonly
   * group** (`GetLocalDefinitions`, `GetLocalTypes`, `GetLocalMacros`,
   * `GetLocalTestClass`): copies of the high-level tools, same name, schema
   * and handler, so a read-only binary reads them. So did every other read
   * core served outside it: the per-type checks (`Check<Type>`, 14),
   * `ListServiceBindingTypes`, `ValidateServiceBinding`, the per-type
   * version tools (`Get<Type>Versions`, `…VersionSource`, `…VersionDiff`,
   * 28) and the memory snapshot reads (`MemorySnapshotList`, `…Get`,
   * `…Delta`, copies of the debug tools). Every other row was checked
   * unchanged.
   *
   * **24.3.0: `GetSourcePart` arrived** (#401, system group beside
   * `GetObjectOutline`, on premise and cloud): one or several elements of an
   * ABAP object's source by the addresses or refs of the outline's parts
   * view, located by `@mcp-abap-adt/adt-code-analyzer`. Every other row was
   * checked unchanged.
   *
   * **24.3.0: the type group tools arrived** (`TYPE/DG`, adt-clients 49's
   * `getTypeGroup`): `GetTypeGroup` and its three version tools on premise
   * and cloud (in the readonly and the high groups), `CreateTypeGroup`,
   * `UpdateTypeGroup`, `DeleteTypeGroup` and `ActivateTypeGroup` on premise
   * only (ABAP cloud refuses a type group's create `403` EU/519, measured).
   * **24.3.0: `GetAbapKeywordDocumentation` arrived too** (system group, on
   * premise and cloud, a long read): the ABAP keyword documentation of the
   * system, through adt-clients 49's `getKeywordDocumentation()`. Every other
   * row was checked unchanged.
   *
   * **26.1.0: `UpdateSourcePart` arrived** (high group, on premise and
   * cloud — on the cloud its `object_type` offers no program kind): a
   * unified diff of a part `GetSourcePart` read, or of its whole include,
   * applied under the object's lock after its hash is compared. Every other
   * row was checked unchanged.
   */
  // 26.6.0: GetLongText arrived (SAPscript texts read from their tables
  // through the data preview, decoded here), first in the data group, then
  // in the readonly group (owner, 2026-12-24: no data tool); its row was
  // added to the fixture, nothing else moved.
  // 26.6.0: GetApplicationLog arrived (application logs read from BALHDR,
  // BALDAT and T100 through the data preview, the messages decoded here),
  // in the readonly group (no data tool, as GetLongText); its row was added
  // to the fixture, nothing else moved.
  // 26.6.0: GetProgramVariant arrived (program variants read from VARID,
  // VARIT and VARI through the data preview, the values decoded here), in
  // the readonly group (no data tool, as GetLongText); its row was added to
  // the fixture, nothing else moved.
  // 26.6.0: GetAdobeForm arrived (Adobe forms, SFPF/5F, on premise only:
  // the source, the metadata, the layout and the schema), in the readonly
  // group; its row was added to the fixture, nothing else moved.
  // 26.6.0: the Adobe form writes arrived (on premise only):
  // CreateAdobeForm, UpdateAdobeForm and DeleteAdobeForm (a data provider,
  // a layout, each checked against what SAP kept) and ActivateAdobeForm,
  // in the high group; their rows were added to the fixture, nothing else
  // moved.
  // 26.6.0: the ATC setup reads arrived (GetATCCustomizing,
  // ListCheckVariants, GetATCChecks and, on premise only, GetCheckVariant),
  // in the system group; their rows were added to the fixture, nothing else
  // moved.
  it('adds tools only deliberately', () => {
    const arrived = [...read(current).keys()].filter(
      (tool) => !read(frozen).has(tool),
    );
    assert.deepStrictEqual(arrived, []);
  });

  it('no tool declares legacy', () => {
    assert.deepStrictEqual(
      current.filter((r) => /legacy/.test(r.available_in)),
      [],
    );
  });

  /**
   * **24.2.0: `RuntimeGetGatewayErrorLog` is served on the cloud too.** The
   * gateway error feed answers there (adt-strategies 0.28.0 reads its cloud
   * ids, `{kind}/{opid}/{timestamp}`); the tool was on premise only.
   *
   * **24.3.0: `GetMainPrograms` and `GetEnhancementImpl` are served on the
   * cloud too.** interfaces-adt 34.2.0 lists `mainPrograms` on the cloud
   * `PROG/I` row (measured on ABAP cloud, 2026-11-29); the cloud answers a
   * source code plugin read `403` `SADT_RESOURCE 003`, which the tool answers
   * as SAP gave it (the owner's decision, 2026-11-29).
   */
  const WIDENED: Record<string, string> = {
    'system/RuntimeGetGatewayErrorLog': 'cloud, onprem',
    'readonly/GetMainPrograms': 'cloud, onprem',
    'readonly/GetEnhancementImpl': 'cloud, onprem',
  };
  it('changes no tool availability', () => {
    const now = availability(current);
    for (const [tool, before] of availability(frozen)) {
      assert.deepStrictEqual(
        { tool, available_in: now.get(tool) },
        {
          tool,
          available_in: WIDENED[tool] ?? before,
        },
      );
    }
  });
});
