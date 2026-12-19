/**
 * `@mcp-abap-adt/lib/tool-set` — what a server serves, as an input of its
 * launcher.
 *
 * core's and http's `main({ toolSet, program, version })` take a
 * `ToolSet` and nothing else of the tools: everything a launcher does —
 * options, credentials, cancellation, failures, shutdown — is its transport's,
 * the same for any set.
 *
 * **Two independent filters** (the owner's decision, 2026-12-19). The set,
 * `--set ro|rw` ({@link ToolSets}; `ro` when not given), is whether
 * development objects may be changed (writing code is `rw`, running it is
 * `ro`): it bounds the model, its scripts and its background runs, and never
 * changes while the server runs. The profile, `--profile` (`tiny`
 * when not given; `full`, or a task), is what the model sees within the set;
 * a script reaches the whole set under any profile. `mcp-abap-adt`, `-http`,
 * `-compact` and `-compact-http` take both; a launcher handed one `ToolSet`
 * serves that set alone, under `full` — or under `tiny`, for a set that
 * carries the model ceiling — and takes neither.
 *
 * The data tools (`GetSqlQuery`, `GetTableContents`, compact
 * `HandlerGetData`) are served only when the binary is started with
 * `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`), off by
 * default (SAP API Policy FAQ v1.3, Q33; the customer decides), handed to
 * `groups` as {@link ServedTools}. There are four sets, one per kind of
 * binary, each served on stdio and Streamable HTTP:
 *
 * | Set | Binaries | Tools |
 * |---|---|---|
 * | {@link fullToolSet} | `mcp-abap-adt`, `-http` with `--set rw` | readonly (with system and search), high, debug, background runs, the debugger batch; on stdio the leftover-session list and logoff; on Streamable HTTP `SessionOpen`, `SessionClose` |
 * | {@link fullReadOnlyToolSet} | `mcp-abap-adt`, `-http` with `--set ro`; `mcp-abap-adt-ro`, `-http-ro` | readonly (with system and search), the debugger and its batch, the class, program and unit-test runs, background runs; on stdio the leftover-session list and logoff; on Streamable HTTP `SessionOpen`, `SessionClose` |
 * | `compactToolSetOf` | `mcp-abap-adt-compact`, `-compact-http` with `--set rw` | the compact readonly and modify halves, the compact debugger, background runs, `HandlerBatch`, `HandlerDebugBatch`; on stdio the leftover-session list and logoff; on Streamable HTTP `HandlerSession` |
 * | `compactReadOnlyToolSetOf` | `mcp-abap-adt-compact`, `-compact-http` with `--set ro`; `mcp-abap-adt-compact-ro`, `-compact-http-ro` | the compact readonly half, the compact debugger, the unit-test, class and program runs, background runs, `HandlerBatch`, `HandlerDebugBatch`; on stdio the leftover-session list and logoff; on Streamable HTTP `HandlerSession` |
 *
 * **The tiny sets** ({@link tinyToolSet}, {@link tinyReadOnlyToolSet} on
 * stdio; {@link tinyHttpToolSet}, {@link tinyHttpReadOnlyToolSet} on
 * Streamable HTTP) are core's and core-ro's sets under a fixed
 * model ceiling (`modelCeiling`): the model sees only the script-run and
 * resource tools — and on Streamable HTTP the long session — whatever allow
 * and deny say; scripts reach the set under allow / deny.
 *
 * **The leftover-session tools are stdio's**: the
 * runtime session files exist for stdio, where the process serves one user.
 * An http server holds many sessions of different users: it writes no
 * session file, and none of its binaries lists a leftover-session tool — the
 * transport a set is served on is the one dimension beside the kind.
 *
 * **The long-session tools are Streamable HTTP's**: its instances last one
 * request each unless they hold state, and the model keeps one — with its SAP
 * connection — by opening a long session. stdio keeps its instance between
 * calls, and none of its binaries lists a session tool. Every kind
 * serves it, the `-ro` ones included.
 *
 * Both sets run code and debug; what makes the difference is changing
 * development objects, which only `rw` does (the owner, 2026-12-19). Each
 * serves the background runs of its long reads and of its run tools. No set
 * serves a resume of a leftover session: a stdio process is born on the one leftover
 * of its destination at its start. There is
 * no `--exposition`: each set refuses it (and its YAML key) as a removed
 * parameter, naming the binary its words asked for.
 */

import type { AbapGitRestrictionSignal } from './abapGit/admission.js';
import './instance.js';
import type { IAccessChecks } from './access/accessChecks';
import type { AccessRestrictions } from './access/accessLists';
import { COMPACT_READ_ONLY_TOOL_NAMES } from './access/compactReadOnlyTools';
import {
  type DeniedActions,
  namesText,
  type ToolActionPolicy,
} from './access/deniedActions';
import { accessChecksFor } from './access/packageTreeAccessChecks';
import type {
  SwitchedProfile,
  ToolProfileSwitch,
} from './access/profileSwitch';
import { accessStartLine } from './access/startLine';
import {
  SCRIPT_MODEL_CEILING,
  SCRIPT_MODEL_CEILING_HTTP,
  type ToolAccessOptions,
  type ToolProfile,
  toolAccess,
} from './access/toolAccess';
import { type ProfileGrants, toolProfileOf } from './access/toolProfile';
import { CompactAbapGitHandlersGroup } from './compact/abapGit/group';
import { CompactBackgroundRunHandlersGroup } from './compact/backgroundRuns/group';
import { CompactBatchHandlersGroup } from './compact/batch/group';
import {
  CompactDebugBatchHandlersGroup,
  CompactDebugHandlersGroup,
} from './compact/debug/group';
import {
  type CompactEntryBuilder,
  CompactHandlersGroup,
} from './compact/group';
import { CompactLongSessionHandlersGroup } from './compact/longSession/group';
import { CompactScriptRunHandlersGroup } from './compact/scriptRuns/group';
import {
  CompactLeftoverSessionHandlersGroup,
  CompactLeftoverSessionListHandlersGroup,
} from './compact/session/group';
import type { RemovedParameter } from './config/authParameters';
import {
  BINARIES,
  type BinaryKind,
  binaryOf,
  expositionRemoved,
  type ServedTransport,
  type TinyKind,
} from './config/binaries';
import type { ToolSetName } from './config/toolSetName';
import { AbapGitHandlersGroup } from './handlers/groups/AbapGitHandlersGroup.js';
import { BackgroundRunHandlersGroup } from './handlers/groups/BackgroundRunHandlersGroup.js';
import { DataHandlersGroup } from './handlers/groups/DataHandlersGroup.js';
import { DebugBatchHandlersGroup } from './handlers/groups/DebugBatchHandlersGroup.js';
import { DebugHandlersGroup } from './handlers/groups/DebugHandlersGroup.js';
import { EnvelopeHandlersGroup } from './handlers/groups/EnvelopeHandlersGroup.js';
import {
  LeftoverSessionHandlersGroup,
  LeftoverSessionListHandlersGroup,
} from './handlers/groups/LeftoverSessionHandlersGroup.js';
import { LongSessionHandlersGroup } from './handlers/groups/LongSessionHandlersGroup.js';
import { ReadOnlyHandlersGroup } from './handlers/groups/ReadOnlyHandlersGroup.js';
import { RuntimeRunHandlersGroup } from './handlers/groups/RuntimeRunHandlersGroup.js';
import { ScriptRunHandlersGroup } from './handlers/groups/ScriptRunHandlersGroup.js';
import { SearchHandlersGroup } from './handlers/groups/SearchHandlersGroup.js';
import { SystemHandlersGroup } from './handlers/groups/SystemHandlersGroup.js';
import { UnitTestRunHandlersGroup } from './handlers/groups/UnitTestRunHandlersGroup.js';
import {
  type HandlerContext,
  type HandlerEntry,
  type IHandlerGroup,
  schemaOn,
} from './handlers/interfaces';
import { CompositeHandlersRegistry } from './handlers/registry/CompositeHandlersRegistry';
import {
  expositionGroups,
  noConnectionContext,
} from './handlers/registry/expositionRegistry';
import { ResourceHandlersGroup } from './resources/group';
import { GUIDE_TOOL_NAMES } from './resources/guideTools';
import {
  type ProviderView,
  providerViewOf,
  type ViewTool,
  viewToolOf,
} from './resources/providerView';
import { scriptEligible } from './scriptRuns/eligibility.js';
import {
  accessBaseOf,
  isScriptRunTool,
  SCRIPT_RUN_TOOL_NAMES,
  startsScriptRun,
} from './scriptRuns/tools.js';
import {
  STATE_HANDLE_ARGUMENT_WORDS,
  withStateHandle,
} from './state/stateHandleArgument';
import { statedCodeRuns, statedSystemKind } from './systemKind';

export type { AccessRestrictions } from './access/accessLists';
export type { ToolProfileSwitch } from './access/profileSwitch';
export { USE_PROFILE } from './access/profileSwitch';
export {
  BINARIES,
  type Binary,
  type BinaryInventory,
  type BinaryKind,
  binaryOf,
  expositionGoneWords,
  LOW_SET_GONE,
  type ServedTransport,
  type TinyKind,
  type ToolSetKind,
} from './config/binaries';
export type { ToolSetName } from './config/toolSetName';
export {
  type ProfileGrants,
  type ToolAccessOptions,
  type ToolProfile,
  toolProfileOf,
};

/**
 * The tools a binary serves: fixed by the binary, but for the data tools,
 * which `--enable-data-tools` adds ({@link ServedTools}).
 */
export interface ToolSet {
  /** Which kind of binary serves this set. */
  readonly kind: BinaryKind;
  /**
   * The model's tools by name, whatever allow, deny and script-only say: no
   * list adds or removes one of them (`ToolAccessOptions.modelCeiling`). The
   * launcher hands it to the server, and refuses a script-only list at its
   * start. The tiny sets carry one; no other set does.
   */
  readonly modelCeiling?: ReadonlySet<string> | undefined;
  /**
   * The set this one is the profile `tiny` of (the tiny sets): the same
   * groups with no ceiling. A launcher starts under `tiny` and lets the
   * model switch within it.
   */
  readonly base?: ToolSet | undefined;
  /**
   * Whether the set serves the background-run tools. The launcher hands the
   * server instance a background-run store only then; without one, a run
   * tool's `background: true` is refused (`background_runs_unavailable`).
   */
  readonly backgroundRuns: boolean;
  /**
   * Whether the set's groups carry the script-run tools (`RunScript`,
   * `StopScript`, `GetScriptRun`; compact `HandlerScript*`). A server
   * instance lists them only when it was given an owner of script runs
   * (`scriptRunOwner`).
   */
  readonly scriptRuns: boolean;
  /** The TOOLS section of the `--help` of a binary serving `transport`. */
  toolsHelp(transport: ServedTransport): string;
  /**
   * The removed `--exposition` (and YAML `exposition`) of a binary serving
   * `transport`: any value stops the start, naming the binary to use instead.
   */
  expositionRemoved(transport: ServedTransport): RemovedParameter;
  /**
   * The groups of a binary serving `transport`, built against `context`, in
   * registration order: the leftover-session group on stdio only, the data
   * tools only when `served.dataTools` is `true`.
   */
  groups(
    context: HandlerContext,
    transport: ServedTransport,
    served: ServedTools,
  ): IHandlerGroup[];
}

/**
 * The two sets of a family (core's, compact's), `--set` choosing one: what
 * a launcher that takes `--set` and `--profile` is handed in place of one
 * {@link ToolSet}.
 */
export interface ToolSets {
  readonly ro: ToolSet;
  readonly rw: ToolSet;
  /** The TOOLS section of the `--help` of a binary serving `transport`. */
  toolsHelp(transport: ServedTransport): string;
  /** The removed `--exposition`, as {@link ToolSet.expositionRemoved}. */
  expositionRemoved(transport: ServedTransport): RemovedParameter;
}

/** Whether `served` is a family whose set and profile the start chooses. */
export function isToolSets(served: ToolSet | ToolSets): served is ToolSets {
  return 'rw' in served;
}

/** The set `set` is: what it may change on the system. */
export function toolSetNameOf(set: ToolSet): ToolSetName {
  switch (set.kind) {
    case 'core-ro':
    case 'compact-ro':
    case 'tiny-ro':
      return 'ro';
    case 'core':
    case 'compact':
    case 'tiny':
      return 'rw';
  }
}

/**
 * What a binary's configuration adds to its set: the data tools —
 * `GetSqlQuery` and `GetTableContents`, compact `HandlerGetData` — only when
 * `dataTools` is `true` (`--enable-data-tools`, `MCP_ENABLE_DATA_TOOLS`,
 * `enable-data-tools`; off by default). Required wherever a set is built, so
 * every caller states it.
 */
export interface ServedTools {
  readonly dataTools: boolean;
}

/**
 * The registry a launcher serving `transport` serves: `toolSet`'s groups
 * against a context with no connection yet, with what `served` adds, the
 * `denied` actions applied (`toolAccess(…).forModel`, as `withoutDenied`;
 * none by default). With a script-only list or a model ceiling
 * (`options`; its ceiling absent, the set's own `modelCeiling`), it carries the script
 * view beside the model's; without, none.
 * A group added to it later (`addHandlerGroup`) is taken through the same
 * decision, in each view.
 */
export function registryOf(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  denied: DeniedActions = [],
  policy?: ToolActionPolicy,
  options?: ToolAccessOptions,
): CompositeHandlersRegistry {
  const accessOptions = accessOptionsOf(toolSet, options);
  const access = toolAccess(denied, policy, accessOptions);
  const groups = toolSet.groups(noConnectionContext(), transport, served);
  const filter = (groups: IHandlerGroup[]) => access.forModel(groups);
  const filterScript = (groups: IHandlerGroup[]) => access.forScripts(groups);
  return new CompositeHandlersRegistry(filter(groups), true, filter, {
    forModel: filter,
    // The decision's own predicate beside its filters: a server's provider
    // view answers per value from it.
    may: (caller, tool, value) => access.may(caller, tool, value),
    ceiling: accessOptions?.modelCeiling !== undefined,
    // The set's declared family: the compact kinds serve the compact
    // names, every other kind (tiny included) the core ones.
    setKind:
      toolSet.kind === 'compact' || toolSet.kind === 'compact-ro'
        ? 'compact'
        : 'core',
    script: access.hasScriptView()
      ? {
          groups: filterScript(groups),
          filterImplicitGroups: filterScript,
          forScripts: filterScript,
        }
      : undefined,
  });
}

/**
 * The access options a set is served under: an explicit ceiling replaces the
 * set's own, and an option with none (`{}`, `{ modelCeiling: undefined }`)
 * never erases it, so every caller of a ceiling-carrying set — launcher or
 * embedder — gets it.
 */
function accessOptionsOf(
  toolSet: ToolSet,
  options: ToolAccessOptions | undefined,
): ToolAccessOptions | undefined {
  const modelCeiling = options?.modelCeiling ?? toolSet.modelCeiling;
  return modelCeiling === undefined ? options : { ...options, modelCeiling };
}

/** What a Streamable HTTP binary of a set serves beside its stdio binary. */
export interface StreamableHttpSurface {
  /** Which kind of binary serves the set. */
  readonly kind: BinaryKind;
  /** The set's binaries on each transport. */
  readonly binaries: {
    readonly stdio: string;
    readonly http: string;
  };
  /**
   * The tools only Streamable HTTP serves (the long session), in
   * registration order, each as the HTTP server registers it: its schema with
   * the declared `state_handle` (`withStateHandle`).
   */
  readonly sessionTools: ReadonlyArray<HandlerEntry['toolDefinition']>;
  /** The tools the stdio binary serves and the Streamable HTTP one does not. */
  readonly stdioOnly: readonly string[];
  /** The description of the `state_handle` every HTTP tool declares. */
  readonly stateHandleWords: string;
}

/**
 * The entries the model is offered of `toolSet` on `transport`: its groups,
 * under its model ceiling when it carries one.
 */
const modelEntries = (
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
): HandlerEntry[] =>
  toolAccess([], {}, { modelCeiling: toolSet.modelCeiling })
    .forModel(toolSet.groups(noConnectionContext(), transport, served))
    .flatMap((group) => group.getHandlers());

/**
 * The Streamable HTTP surface of `toolSet`, from the registration its server
 * uses: the set's groups on `http` against its groups on `stdio`, each under
 * the set's model ceiling, and the `state_handle` declaration the server adds
 * to every tool. What the tool pages render as their Streamable HTTP section.
 */
export function streamableHttpSurface(
  toolSet: ToolSet,
  served: ServedTools,
): StreamableHttpSurface {
  const stdio = new Set(
    modelEntries(toolSet, 'stdio', served).map(
      (entry) => entry.toolDefinition.name,
    ),
  );
  const http = modelEntries(toolSet, 'http', served);
  const httpNames = new Set(http.map((entry) => entry.toolDefinition.name));
  return {
    kind: toolSet.kind,
    binaries: {
      stdio: BINARIES.stdio[toolSet.kind].bin,
      http: BINARIES.http[toolSet.kind].bin,
    },
    sessionTools: http
      .filter((entry) => !stdio.has(entry.toolDefinition.name))
      .map((entry) => ({
        ...entry.toolDefinition,
        inputSchema: withStateHandle(entry.toolDefinition.inputSchema),
      })),
    stdioOnly: [...stdio].filter((name) => !httpNames.has(name)),
    stateHandleWords: STATE_HANDLE_ARGUMENT_WORDS,
  };
}

/** The runtime session files, and so the leftover-session tools, are stdio's. */
const servesLeftoverSessions = (transport: ServedTransport): boolean =>
  transport === 'stdio';

/**
 * The long session is Streamable HTTP's: its instances last one request each
 * unless they hold state, and the model keeps one by opening a long session.
 * stdio keeps its instance between calls.
 */
const servesLongSession = (transport: ServedTransport): boolean =>
  transport === 'http';

/** The help line of the long session, on Streamable HTTP only. */
const longSessionLine = (
  transport: ServedTransport,
  line: string,
): readonly string[] => (servesLongSession(transport) ? [line] : []);

/** The help line of the leftover sessions, on stdio only. */
const leftoverLine = (
  transport: ServedTransport,
  line: string,
): readonly string[] => (servesLeftoverSessions(transport) ? [line] : []);

/**
 * `npm i -g <pkg>`, then `<bin>`: how a help names another binary of
 * `transport`.
 */
const install = (transport: ServedTransport, kind: BinaryKind): string => {
  const { bin, pkg } = binaryOf(transport, kind);
  return `npm i -g ${pkg}, then ${bin}`;
};

/** The TOOLS section: what this binary serves, and where the rest is. */
function toolsSection(
  transport: ServedTransport,
  kind: BinaryKind,
  served: readonly string[],
  elsewhere: ReadonlyArray<readonly [string, BinaryKind]>,
): string {
  const { bin } = binaryOf(transport, kind);
  return `
TOOLS:
  ${bin} serves one fixed tool set; the binary chooses it
  (--exposition is gone in 19.0.0, and passing it stops the start), and one
  flag adds the data tools:
${served.map((line) => `    - ${line}`).join('\n')}

${elsewhere.map(([what, other]) => `  ${what}: ${install(transport, other)}`).join('\n')}

  For details: docs/user-guide/HANDLERS_MANAGEMENT.md
`;
}

/**
 * The data-tools line of a set's TOOLS help: what they are and the flag that
 * serves them; the DATA TOOLS section gives the reason.
 */
const dataToolsLine = (tools: string): string =>
  `the data tools, ${tools}: off by default; served only with --enable-data-tools (see DATA TOOLS: SAP API Policy FAQ Q33)`;
const DATA_LINE = dataToolsLine('GetSqlQuery and GetTableContents');
const COMPACT_DATA_LINE = dataToolsLine('HandlerGetData');

/**
 * The TOOLS section of a binary that takes `--set` and `--profile`: each
 * set's tools, and what the profile shows the model of them.
 */
function toolSetsSection(
  transport: ServedTransport,
  kind: BinaryKind,
  ro: readonly string[],
  rw: readonly string[],
  elsewhere: readonly [string, BinaryKind],
): string {
  const { bin } = binaryOf(transport, kind);
  const listed = (lines: readonly string[]) =>
    lines.map((line) => `    - ${line}`).join('\n');
  const [what, other] = elsewhere;
  return `
TOOLS:
  ${bin} serves one set of tools, chosen by --set, and shows the model
  what --profile names of it; scripts reach the whole set under any profile.

  --set=ro (the default) reads, debugs and runs code, and changes no
  development object (what a program writes is the program's, under the SAP
  user's authorizations):
${listed(ro)}

  --set=rw also creates, changes, activates, deletes and transports
  development objects:
${listed(rw)}

  --profile=tiny (the default): script runs, guides, resources, and UseProfile
  to switch. --profile=full: every tool of the set. A task, such as
  support/debug: the tools its guide page needs.

  ${what}: ${install(transport, other)}

  For details: docs/user-guide/HANDLERS_MANAGEMENT.md
`;
}

const READONLY_LINE =
  'readonly: Get*, List*, ReadTransport* (read operations), with search and system';
const COMPACT_BATCH_LINE =
  "batch mode: HandlerBatch (action 'begin', 'end', 'answers') — independent calls recorded, sent together in envelopes, answered by number";
const LONG_SESSION_LINE =
  'the long session: SessionOpen, SessionClose — the server instance and its SAP connection kept for the calls that carry its state_handle, until its close logs it off';
const COMPACT_LONG_SESSION_LINE =
  "the long session: HandlerSession (action 'open', 'close') — the server instance and its SAP connection kept for the calls that carry its state_handle, until its close logs it off";
const DEBUG_LINE =
  'debug: the debugger tools; a breakpoint or a listener catches every request of the connected SAP user';
const DEBUG_BATCH_LINE =
  'the debugger batch: DebugBatchBegin, DebugBatchEnd — calls at the stopped ABAP debuggee or the AMDP break recorded, sent together in one envelope, answered by number';
const SCRIPT_RUNS_LINE =
  'script runs: RunScript, StopScript, GetScriptRun — a JavaScript program calling the tools of this binary, started, stopped and read by its handle';
const COMPACT_SCRIPT_RUNS_LINE =
  'script runs: HandlerScriptRun, HandlerScriptStop, HandlerScriptGet — a JavaScript program calling the tools of this binary, started, stopped and read by its handle';
const COMPACT_DEBUG_BATCH_LINE =
  "the debugger batch: HandlerDebugBatch (action 'begin', 'end', 'answers') — calls at the stopped ABAP debuggee or the AMDP break recorded, sent together in one envelope, answered by number";

const RUNS_LINE =
  'runs: RuntimeRunClass, RuntimeRunProgram, RuntimeCreateProfilerTraceParameters, RunUnitTest, RunCdsUnitTest, RunProgramUnitTest, RunFunctionGroupUnitTest, RunFunctionModuleUnitTest, RunAbapUnit';

/** What core's `rw` set serves on `transport`, a line a group. */
const coreLines = (transport: ServedTransport): readonly string[] => [
  READONLY_LINE,
  'high: Create*, Update*, Delete*, Activate* (each a whole workflow via ADT)',
  DEBUG_LINE,
  DEBUG_BATCH_LINE,
  ...leftoverLine(
    transport,
    'the leftover SAP sessions of an ended process: list, log off',
  ),
  'background runs of the long reads, RuntimeRunClass and RuntimeRunProgram: read, list, cancel or discard',
  SCRIPT_RUNS_LINE,
  DATA_LINE,
  ...longSessionLine(transport, LONG_SESSION_LINE),
];

/** What core's `ro` set serves on `transport`. */
const coreReadOnlyLines = (transport: ServedTransport): readonly string[] => [
  READONLY_LINE,
  RUNS_LINE,
  DEBUG_LINE,
  DEBUG_BATCH_LINE,
  ...leftoverLine(
    transport,
    'the leftover SAP sessions of an ended process: list, log off',
  ),
  'background runs of the long reads, RuntimeRunClass and RuntimeRunProgram: read, list, cancel or discard',
  SCRIPT_RUNS_LINE,
  DATA_LINE,
  ...longSessionLine(transport, LONG_SESSION_LINE),
];

/**
 * The object-oriented tool set of `mcp-abap-adt` and `mcp-abap-adt-http`
 * with `--set rw`: readonly (with system and search), high, debug and the
 * background runs; on stdio the leftover-session list and logoff.
 */
export const fullToolSet: ToolSet = {
  kind: 'core',
  backgroundRuns: true,
  scriptRuns: true,
  toolsHelp: (transport) =>
    toolsSection(transport, 'core', coreLines(transport), [
      ['The readonly tools alone', 'core-ro'],
      ['The compact tools (one per operation; the low set is gone)', 'compact'],
    ]),
  expositionRemoved: (transport) => expositionRemoved('core', transport),
  // The writing groups first, so their names feed the readonly dedup; the
  // background-run tools beside the run tools; every leftover-session tool
  // on stdio.
  groups: (context, transport, served) => [
    ...expositionGroups(
      ['readonly', 'high', 'debug', ...(served.dataTools ? ['data'] : [])],
      context,
    ).filter(
      (group) =>
        servesLeftoverSessions(transport) ||
        !(group instanceof LeftoverSessionHandlersGroup),
    ),
    // The debugger batch beside the debugger; batch mode is the compact
    // sets' (HandlerBatch).
    new DebugBatchHandlersGroup(context),
    // The read envelopes (#392): reads recorded by envelope_handle, sent together.
    new EnvelopeHandlersGroup(context),
    // abapGit, always listed; served where the system's discovery lists it, decided at call time.
    new AbapGitHandlersGroup(context),
    // The script runs, listed where the host gave an owner of them.
    new ScriptRunHandlersGroup(context),
    // The long session, on Streamable HTTP alone.
    ...(servesLongSession(transport)
      ? [new LongSessionHandlersGroup(context)]
      : []),
  ],
};

/** The tools of `groups`, by name. */
const namesIn = (groups: readonly IHandlerGroup[]): ReadonlySet<string> =>
  new Set(
    groups.flatMap((group) =>
      group.getHandlers().map((entry) => entry.toolDefinition.name),
    ),
  );

/**
 * The reads of core's `ro` set, with the script-run and session tools that
 * go with them: none runs code of its own or changes anything on the system.
 * `taken`: names another group of the set serves.
 */
function coreReadGroups(
  context: HandlerContext,
  transport: ServedTransport,
  served: ServedTools,
  taken: ReadonlySet<string> = new Set(),
): IHandlerGroup[] {
  return [
    new ReadOnlyHandlersGroup(context, taken),
    new SystemHandlersGroup(context),
    // The data tools, opt-in.
    ...(served.dataTools ? [new DataHandlersGroup(context)] : []),
    new SearchHandlersGroup(context),
    // abapGit's reads, always listed; served where the system's discovery lists it, decided at call time.
    new AbapGitHandlersGroup(context, 'reads'),
    // The background runs of the long reads and of the run tools.
    new BackgroundRunHandlersGroup(context),
    // The read envelopes (#392): reads recorded by envelope_handle, sent together.
    new EnvelopeHandlersGroup(context),
    // The script runs: their programs reach this set, its runs included, so
    // no run of one is tagged a read.
    new ScriptRunHandlersGroup(context),
    ...(servesLongSession(transport)
      ? [new LongSessionHandlersGroup(context)]
      : []),
  ];
}

/**
 * The object-oriented tool set of `mcp-abap-adt` and `mcp-abap-adt-http`
 * with `--set ro`, and of `mcp-abap-adt-ro` and `mcp-abap-adt-http-ro`: the
 * reads (with system and search), the debugger, the class, program and
 * unit-test runs, profiling, and the background runs; on stdio the
 * leftover-session list and logoff. Nothing in it creates, changes, activates, deletes
 * or transports a development object (the owner's decision, 2026-12-19). What
 * a program it runs writes is the program's, and a logoff only tells SAP to end
 * a session: SAP frees its locks.
 */
export const fullReadOnlyToolSet: ToolSet = {
  kind: 'core-ro',
  backgroundRuns: true,
  scriptRuns: true,
  toolsHelp: (transport) =>
    toolsSection(transport, 'core-ro', coreReadOnlyLines(transport), [
      ['The tools that change development objects', 'core'],
      ['The compact tools that change no development object', 'compact-ro'],
    ]),
  expositionRemoved: (transport) => expositionRemoved('core', transport),
  groups: (context, transport, served) => {
    const debug = new DebugHandlersGroup(context);
    return [
      // The memory snapshot reads are the debugger group's here.
      ...coreReadGroups(context, transport, served, namesIn([debug])),
      // The list, and the logoff: SAP ends the session and frees its locks.
      ...(servesLeftoverSessions(transport)
        ? [new LeftoverSessionHandlersGroup(context)]
        : []),
      // What runs code and changes no development object.
      new RuntimeRunHandlersGroup(context),
      new UnitTestRunHandlersGroup(context),
      debug,
      new DebugBatchHandlersGroup(context),
    ];
  },
};

/** Core's two sets: what `mcp-abap-adt` and `mcp-abap-adt-http` serve. */
export const coreToolSets: ToolSets = {
  ro: fullReadOnlyToolSet,
  rw: fullToolSet,
  toolsHelp: (transport) =>
    toolSetsSection(
      transport,
      'core',
      coreReadOnlyLines(transport),
      coreLines(transport),
      ['The compact tools (one per operation; the low set is gone)', 'compact'],
    ),
  expositionRemoved: (transport) => expositionRemoved('core', transport),
};

/**
 * The ceiling's tools the model of a tiny binary is served on `transport`, in
 * the ceiling's order: those `base`'s groups serve under it, and the
 * resource tools, which the launcher attaches beside the set.
 */
function tinyModelTools(
  base: ToolSet,
  ceiling: ReadonlySet<string>,
  transport: ServedTransport,
): readonly string[] {
  const served = new Set(
    [
      ...toolAccess([], {}, { modelCeiling: ceiling }).forModel(
        base.groups(noConnectionContext(), transport, { dataTools: false }),
      ),
      new ResourceHandlersGroup(noConnectionContext()),
    ].flatMap((group) =>
      group.getHandlers().map((entry) => entry.toolDefinition.name),
    ),
  );
  return [...ceiling].filter((name) => served.has(name));
}

/**
 * The TOOLS lines of a tiny binary: the model's tools (the ceiling's tools
 * the set serves, by kind: the script runs, the resources, and what the
 * ceiling adds beyond {@link SCRIPT_MODEL_CEILING} — the long session), and
 * what its scripts reach (`reach`, the set's tools).
 */
function tinyLines(
  base: ToolSet,
  ceiling: ReadonlySet<string>,
  transport: ServedTransport,
  reach: string,
): readonly string[] {
  const model = tinyModelTools(base, ceiling, transport);
  const runs = new Set(SCRIPT_RUN_TOOL_NAMES);
  const named = (keep: (name: string) => boolean) =>
    model.filter(keep).join(', ');
  const session = named((name) => !SCRIPT_MODEL_CEILING.has(name));
  return [
    `the model's tools, fixed: the script runs (${named((name) => runs.has(name))}) and the resources (${named((name) => SCRIPT_MODEL_CEILING.has(name) && !runs.has(name))})${session === '' ? '' : `, and the long session (${session})`}; no allow or deny list adds or removes one`,
    `scripts reach ${reach} under --deny-actions / --allow-actions / --default-action, as everywhere`,
    DATA_LINE,
  ];
}

/**
 * A tiny set: `base`'s groups, served to the model under `ceiling` alone
 * (the model's tools fixed, whatever the lists say), its scripts reaching
 * `base`'s tools under allow / deny.
 */
function tinySetOf(
  base: ToolSet,
  kind: TinyKind,
  ceiling: ReadonlySet<string>,
  reach: string,
  elsewhere: ReadonlyArray<readonly [string, BinaryKind]>,
): ToolSet {
  return {
    kind,
    backgroundRuns: base.backgroundRuns,
    scriptRuns: base.scriptRuns,
    modelCeiling: ceiling,
    base,
    toolsHelp: (transport) =>
      toolsSection(
        transport,
        kind,
        tinyLines(base, ceiling, transport, reach),
        elsewhere,
      ),
    expositionRemoved: base.expositionRemoved,
    groups: base.groups,
  };
}

const TINY_REACH =
  'the script-eligible tools of mcp-abap-adt: readonly (with system and search), high and the debugger — not the background-run tools';
const TINY_RO_REACH =
  'the script-eligible tools of mcp-abap-adt-ro: readonly (with system and search) and the debugger, not the background-run tools; the debugger and the class, program and unit-test runs; nothing that changes a development object';
const TINY_ELSEWHERE: ReadonlyArray<readonly [string, BinaryKind]> = [
  ['Every tool of the set to the model', 'core'],
  ['The tiny binary that changes no development object', 'tiny-ro'],
];
const TINY_RO_ELSEWHERE: ReadonlyArray<readonly [string, BinaryKind]> = [
  ['Every readonly tool to the model', 'core-ro'],
  ['The tiny binary whose scripts also change development objects', 'tiny'],
];

/**
 * `mcp-abap-adt-tiny`'s set: {@link fullToolSet} under
 * `SCRIPT_MODEL_CEILING` — the model sees the script-run and resource tools
 * alone; scripts reach the core set.
 */
export const tinyToolSet: ToolSet = tinySetOf(
  fullToolSet,
  'tiny',
  SCRIPT_MODEL_CEILING,
  TINY_REACH,
  TINY_ELSEWHERE,
);

/**
 * `mcp-abap-adt-tiny-ro`'s set: {@link fullReadOnlyToolSet} under
 * `SCRIPT_MODEL_CEILING`; its scripts reach only the read-only set.
 */
export const tinyReadOnlyToolSet: ToolSet = tinySetOf(
  fullReadOnlyToolSet,
  'tiny-ro',
  SCRIPT_MODEL_CEILING,
  TINY_RO_REACH,
  TINY_RO_ELSEWHERE,
);

/**
 * `mcp-abap-adt-tiny-http`'s set: {@link fullToolSet} under
 * `SCRIPT_MODEL_CEILING_HTTP` — the script-run and resource tools and the
 * long session.
 */
export const tinyHttpToolSet: ToolSet = tinySetOf(
  fullToolSet,
  'tiny',
  SCRIPT_MODEL_CEILING_HTTP,
  TINY_REACH,
  TINY_ELSEWHERE,
);

/**
 * `mcp-abap-adt-tiny-http-ro`'s set: {@link fullReadOnlyToolSet} under
 * `SCRIPT_MODEL_CEILING_HTTP`.
 */
export const tinyHttpReadOnlyToolSet: ToolSet = tinySetOf(
  fullReadOnlyToolSet,
  'tiny-ro',
  SCRIPT_MODEL_CEILING_HTTP,
  TINY_RO_REACH,
  TINY_RO_ELSEWHERE,
);

/** The two halves of the compact facade, as their packages build them. */
export interface CompactHalves {
  /** `compactReadOnlyEntries` of `@mcp-abap-adt/compact-readonly-entries`. */
  readonly readOnly: CompactEntryBuilder;
  /**
   * `compactDataEntries` of `@mcp-abap-adt/compact-readonly-entries`: the
   * data tool, served only when `served.dataTools` is `true`.
   */
  readonly data: CompactEntryBuilder;
  /** `compactModifyEntries` of `@mcp-abap-adt/compact-modify`. */
  readonly modify: CompactEntryBuilder;
  /**
   * `compactRunEntries` of `@mcp-abap-adt/compact-modify`: its tools that run
   * code and change no development object, which the set `ro` serves.
   */
  readonly run: CompactEntryBuilder;
}

/**
 * What the compact set `ro` is built of. Without `run` it serves the reads
 * and the debugger alone.
 */
export type CompactReadOnlyHalf = Pick<CompactHalves, 'readOnly' | 'data'> &
  Partial<Pick<CompactHalves, 'run'>>;

const COMPACT_DEBUG_LINE =
  'the compact debugger, one request per call: HandlerDebugBreakpoints, ...Session, ...Step, ...Maintain; the breakpoints catch every request of the connected SAP user';

/** What compact's `rw` set serves on `transport`, a line a group. */
const compactLines = (transport: ServedTransport): readonly string[] => [
  'the compact tools, one per operation with the object in object_type: HandlerGet, HandlerCreate, HandlerUpdate, HandlerDelete, HandlerActivate, HandlerLock, ...',
  COMPACT_DEBUG_LINE,
  COMPACT_DEBUG_BATCH_LINE,
  ...leftoverLine(
    transport,
    'the leftover SAP sessions of an ended process: list, log off',
  ),
  'background runs of the long reads and HandlerProfileRun: read, list, cancel or discard',
  COMPACT_SCRIPT_RUNS_LINE,
  COMPACT_BATCH_LINE,
  COMPACT_DATA_LINE,
  ...longSessionLine(transport, COMPACT_LONG_SESSION_LINE),
];

/** What compact's `ro` set serves on `transport`. */
const compactReadOnlyLines = (
  transport: ServedTransport,
): readonly string[] => [
  'the compact reads, one per operation with the object in object_type: HandlerGet, HandlerValidate, HandlerCheckRun, ..., and HandlerSystem, the system-wide reads by action; no create, update, delete, activate, lock or unlock',
  'the runs: HandlerUnitTestRun, HandlerProfileSchedule, HandlerProfileRun',
  COMPACT_DEBUG_LINE,
  COMPACT_DEBUG_BATCH_LINE,
  ...leftoverLine(
    transport,
    'the leftover SAP sessions of an ended process: list, log off',
  ),
  'background runs of the long reads and HandlerProfileRun: read, list, cancel or discard',
  COMPACT_SCRIPT_RUNS_LINE,
  COMPACT_BATCH_LINE,
  COMPACT_DATA_LINE,
  ...longSessionLine(transport, COMPACT_LONG_SESSION_LINE),
];

/**
 * The compact tool set of `mcp-abap-adt-compact` and `-compact-http` with
 * `--set rw`, composed of the two halves' entry builders: both halves in
 * one group, the four debugger tools, the background-run tools beside the
 * run tool and, on stdio, every leftover-session tool — and no search, so the list is
 * short by construction.
 *
 * Every group is a real `BaseHandlerGroup`, never an object literal wrapping
 * the entries: the launcher sets the per-request context on the group that
 * owns an entry, and only a group reads `this.context` when the handler runs.
 * A literal closing over the startup context is the defect review caught on
 * PR #240 — a server running every call against the connection it had before
 * it connected.
 */
export function compactToolSetOf(halves: Omit<CompactHalves, 'run'>): ToolSet {
  return {
    kind: 'compact',
    backgroundRuns: true,
    scriptRuns: true,
    toolsHelp: (transport) =>
      toolsSection(transport, 'compact', compactLines(transport), [
        ['The compact tools that change no development object', 'compact-ro'],
        ['The object-oriented tools (readonly, high, debug)', 'core'],
      ]),
    expositionRemoved: (transport) => expositionRemoved('compact', transport),
    groups: (context, transport, served) => [
      new CompactHandlersGroup(context, [
        halves.readOnly,
        // The data tool, opt-in.
        ...(served.dataTools ? [halves.data] : []),
        halves.modify,
      ]),
      new CompactDebugHandlersGroup(context),
      new CompactDebugBatchHandlersGroup(context),
      // abapGit, always listed; served where the system's discovery lists it, decided at call time.
      new CompactAbapGitHandlersGroup(context),
      // Beside the run tool (HandlerProfileRun): its background runs, read,
      // listed and discarded.
      new CompactBackgroundRunHandlersGroup(context),
      // The script runs, listed where the host gave an owner of them.
      new CompactScriptRunHandlersGroup(context),
      ...(servesLeftoverSessions(transport)
        ? [new CompactLeftoverSessionHandlersGroup(context)]
        : []),
      new CompactBatchHandlersGroup(context),
      ...(servesLongSession(transport)
        ? [new CompactLongSessionHandlersGroup(context)]
        : []),
    ],
  };
}

/** The reads of compact's `ro` set, as {@link coreReadGroups}. */
function compactReadGroups(
  half: CompactReadOnlyHalf,
  context: HandlerContext,
  transport: ServedTransport,
  served: ServedTools,
): IHandlerGroup[] {
  return [
    new CompactHandlersGroup(
      context,
      // The data tool, opt-in.
      [half.readOnly, ...(served.dataTools ? [half.data] : [])],
      'CompactReadOnlyHandlers',
    ),
    // abapGit's reads, always listed; served where the system's discovery lists it, decided at call time.
    new CompactAbapGitHandlersGroup(context, 'reads'),
    // The background runs of the long reads and of HandlerProfileRun.
    new CompactBackgroundRunHandlersGroup(context),
    new CompactScriptRunHandlersGroup(context),
    new CompactBatchHandlersGroup(context),
    ...(servesLongSession(transport)
      ? [new CompactLongSessionHandlersGroup(context)]
      : []),
  ];
}

/**
 * The read-only compact tool set of `mcp-abap-adt-compact-ro` and
 * `-compact-http-ro`: the reads
 * (`compactReadOnlyEntries` of `@mcp-abap-adt/compact-readonly-entries`); on
 * stdio the leftover-session list and logoff; the background runs of its long reads;
 * the compact debugger and the runs (`compactRunEntries`). None of it changes
 * a development object.
 */
export function compactReadOnlyToolSetOf(half: CompactReadOnlyHalf): ToolSet {
  return {
    kind: 'compact-ro',
    backgroundRuns: true,
    scriptRuns: true,
    toolsHelp: (transport) =>
      toolsSection(transport, 'compact-ro', compactReadOnlyLines(transport), [
        ['All compact tools', 'compact'],
        ['The object-oriented readonly tools', 'core-ro'],
      ]),
    expositionRemoved: (transport) => expositionRemoved('compact', transport),
    groups: (context, transport, served) => [
      ...compactReadGroups(half, context, transport, served),
      ...(servesLeftoverSessions(transport)
        ? [new CompactLeftoverSessionHandlersGroup(context)]
        : []),
      // What runs code and changes no development object.
      ...(half.run === undefined
        ? []
        : [
            new CompactHandlersGroup(context, [half.run], 'CompactRunHandlers'),
          ]),
      new CompactDebugHandlersGroup(context),
      new CompactDebugBatchHandlersGroup(context),
    ],
  };
}

/**
 * Compact's two sets of the halves' entry builders: what
 * `mcp-abap-adt-compact` and `mcp-abap-adt-compact-http` serve.
 */
export function compactToolSetsOf(halves: CompactHalves): ToolSets {
  return {
    ro: compactReadOnlyToolSetOf(halves),
    rw: compactToolSetOf(halves),
    toolsHelp: (transport) =>
      toolSetsSection(
        transport,
        'compact',
        compactReadOnlyLines(transport),
        compactLines(transport),
        ['The object-oriented tools (one per object and operation)', 'core'],
      ),
    expositionRemoved: (transport) => expositionRemoved('compact', transport),
  };
}

export type { CompactEntryBuilder } from './compact/group';

/**
 * The read tools: the reads of the `ro` sets, core's and compact's, on every
 * transport, the data tools included, but none of what those sets run or
 * debug — running code is in `ro` and is no read: the tools
 * whose package and request arguments are not checked (spec §3.3). The
 * compact read-only half comes from a constant (`COMPACT_READ_ONLY_TOOL_NAMES`):
 * lib does not import the package that builds it.
 */
export function readOnlyToolNames(): ReadonlySet<string> {
  const served: ServedTools = { dataTools: true };
  const context = noConnectionContext();
  const compactReads: CompactReadOnlyHalf = {
    readOnly: () => [],
    data: () => [],
  };
  return new Set([
    ...COMPACT_READ_ONLY_TOOL_NAMES,
    // The list alone: a logoff ends a session, so it is no read.
    ...namesIn([
      new LeftoverSessionListHandlersGroup(context),
      new CompactLeftoverSessionListHandlersGroup(context),
    ]),
    ...(['stdio', 'http'] as const).flatMap((transport) => [
      ...namesIn(coreReadGroups(context, transport, served)),
      ...namesIn(compactReadGroups(compactReads, context, transport, served)),
    ]),
  ]);
}

/** What a launcher serves under the restrictions its start read. */
export interface RestrictedStart {
  /** `registryOf` with the denied actions applied. */
  readonly registry: CompositeHandlersRegistry;
  /** The strategy for the call-time lists; `undefined` when none is configured. */
  readonly accessChecks: IAccessChecks | undefined;
  /** The start line (`accessStartLine`), written once per process. */
  readonly startLine: string;
  /**
   * Which lists are configured, for the abapGit admission (spec §4.3): the
   * lists themselves stay here.
   */
  readonly abapGitRestrictions: AbapGitRestrictionSignal;
}

/**
 * How many tools `groups` serve, by name: what the model sees of a ceiling,
 * named on the start line (the ceiling's names that this set serves, not the
 * ceiling's size).
 */
function servedToolCount(groups: readonly IHandlerGroup[]): number {
  return new Set(
    groups.flatMap((group) =>
      group.getHandlers().map((entry) => entry.toolDefinition.name),
    ),
  ).size;
}

/**
 * The registry, the strategy and the start line of a launcher serving
 * `toolSet` on `transport` under `restrictions` (none: as without them).
 * `resourceTools`: the launcher serves the resource tools beside the set
 * (it holds a resource store, which the server attaches outside the set's
 * groups), so an entry naming one of them matches something here; likewise
 * `guideTools`, the guide tools it adds from its providers.
 * `explicit`: the model ceiling, handed to `registryOf` and named on the
 * start line; its ceiling absent, the set's own `modelCeiling`.
 */
export function restrictedStart(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  restrictions: AccessRestrictions = { deniedActions: [], lists: {} },
  resourceTools = false,
  explicit?: ToolAccessOptions,
  guideTools = false,
): RestrictedStart {
  const options = accessOptionsOf(toolSet, explicit);
  const access = toolAccess(restrictions.deniedActions, restrictions, options);
  const groups = [
    ...toolSet.groups(noConnectionContext(), transport, served),
    ...(resourceTools
      ? [new ResourceHandlersGroup(noConnectionContext())]
      : []),
  ];
  const tree =
    restrictions.lists.allowedPackages?.some(
      (entry) => entry.kind === 'subtree',
    ) === true;
  const nothing = access.unmatched(groups);
  const unmatched = guideTools
    ? {
        denied: withoutGuideTools(nothing.denied, restrictions.deniedActions),
        scriptOnly: withoutGuideTools(
          nothing.scriptOnly,
          restrictions.scriptOnlyActions ?? [],
        ),
      }
    : nothing;
  return {
    registry: registryOf(
      toolSet,
      transport,
      served,
      restrictions.deniedActions,
      restrictions,
      options,
    ),
    accessChecks: accessChecksFor(restrictions.lists),
    startLine: accessStartLine(restrictions, unmatched, tree, {
      closedForEveryone: access.closedForEveryone(groups),
      ceiling:
        options?.modelCeiling === undefined
          ? undefined
          : servedToolCount(access.forModel(groups)),
    }),
    abapGitRestrictions: {
      packages: (restrictions.lists.allowedPackages?.length ?? 0) > 0,
      requests: (restrictions.lists.allowedRequests?.length ?? 0) > 0,
    },
  };
}

/** The entries of `texts` (of `list`) that name no guide tool either. */
function withoutGuideTools(
  texts: readonly string[],
  list: DeniedActions,
): readonly string[] {
  const guides = new Set(
    list
      .filter(
        (entry) =>
          entry.value === undefined &&
          GUIDE_TOOL_NAMES.some((name) =>
            namesText(entry.tool, entry.toolIsPrefix, name),
          ),
      )
      .map((entry) => entry.text),
  );
  return texts.filter((text) => !guides.has(text));
}

/**
 * The tools `options`' ceiling keeps for the model although the lists name
 * them — a deny or a script-only entry, exact or by a prefix — and would
 * close them without the ceiling; by name, sorted. What a launcher says
 * once at a start under `tiny`.
 */
export function keptAgainstLists(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  beside: ServedBeside,
  options: ToolAccessOptions,
  restrictions: AccessRestrictions,
): readonly string[] {
  const kept = toolAccess([], {}, options);
  const listed = toolAccess(restrictions.deniedActions, restrictions);
  const entries = [
    ...restrictions.deniedActions,
    ...(restrictions.scriptOnlyActions ?? []),
  ];
  const named = (name: string) =>
    entries.some((entry) => namesText(entry.tool, entry.toolIsPrefix, name));
  const names = new Set([
    ...[
      ...toolSet.groups(noConnectionContext(), transport, served),
      ...(beside.resourceTools
        ? [new ResourceHandlersGroup(noConnectionContext())]
        : []),
    ].flatMap((group) =>
      group.getHandlers().map((entry) => entry.toolDefinition.name),
    ),
    ...(beside.guideTools ? GUIDE_TOOL_NAMES : []),
  ]);
  return [...names]
    .filter((name) => beside.scriptRuns || !isScriptRunTool(name))
    .filter((name) => kept.may('model', name) && !listed.may('model', name))
    .filter((name) => named(name) || named(accessBaseOf(name) ?? name))
    .sort();
}

/** What a host serves beside a set that a provider view reads: the owner's bounds and the stated system. */
export interface SetViewHost {
  /** The launcher serves the resource tools beside the set (it holds a resource store). */
  readonly resourceTools: boolean;
  /** Whether script runs are served (the launcher has an owner of them). */
  readonly scriptRuns: boolean;
  /** One script run's session keys (`ScriptRunOwner.parallelCalls`), where served. */
  readonly sessionKeys: number | undefined;
  /** How deep a script runs scripts (`ScriptRunOwner.scriptNestingDepth`), where served. */
  readonly nestingDepth: number | undefined;
  /** The stated system type (`onprem`, `cloud`, `legacy`); `undefined` where none is stated. */
  readonly systemType: string | undefined;
}

/**
 * The provider view of `toolSet` on `transport` before any restriction or
 * profile: what the set serves the model (under its own model ceiling) and
 * a script (`scriptEligible`, where script runs are served), each tool
 * with its schema on the stated system kind, and the host's run bounds.
 * What a launcher derives the shipped tool profiles from (the guides'
 * `shippedProfiles`) before it builds its registry; the guide tools, which
 * a server adds from its providers, are not in it.
 */
export function setProviderView(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  host: SetViewHost,
): ProviderView {
  const options = accessOptionsOf(toolSet, undefined);
  const access = toolAccess([], {}, options);
  const systemKind = statedSystemKind(host.systemType);
  const groups = [
    ...toolSet.groups(noConnectionContext(), transport, served),
    ...(host.resourceTools
      ? [new ResourceHandlersGroup(noConnectionContext())]
      : []),
  ];
  const asViewTool = (entry: HandlerEntry): ViewTool =>
    viewToolOf(
      entry.toolDefinition.name,
      entry.toolDefinition.description,
      schemaOn(entry.toolDefinition, systemKind),
      {},
    );
  const entriesOf = (view: readonly IHandlerGroup[]) =>
    view.flatMap((group) => group.getHandlers());
  const model = entriesOf(access.forModel(groups));
  const script = host.scriptRuns
    ? entriesOf(
        access.hasScriptView()
          ? access.forScripts(groups)
          : access.forModel(groups),
      ).filter((entry) => scriptEligible(entry))
    : [];
  const runs = [...model, ...script].some((entry) =>
    startsScriptRun(entry.toolDefinition.name),
  );
  return providerViewOf({
    setKind:
      toolSet.kind === 'compact' || toolSet.kind === 'compact-ro'
        ? 'compact'
        : 'core',
    registered: {
      model: model.map(asViewTool),
      script: script.map(asViewTool),
    },
    may: (caller, tool, value) => access.may(caller, tool, value),
    ceiling: options?.modelCeiling !== undefined,
    sessionKeys: runs ? host.sessionKeys : undefined,
    nestingDepth: runs ? host.nestingDepth : undefined,
    systemKind,
    codeRuns: statedCodeRuns(host.systemType),
  });
}

/** What a host serves the model beside the set's own groups. */
export interface ServedBeside {
  readonly resourceTools: boolean;
  readonly guideTools: boolean;
  /** Whether script runs are served: without an owner of them no run tool is listed. */
  readonly scriptRuns: boolean;
}

/**
 * The tools of `toolSet` on `transport`, by name (the resource tools with
 * `resourceTools`, the guide tools with `guideTools`, the script runs only
 * with `scriptRuns`) the model is served under `profile` and `restrictions`.
 * None without restrictions is a profile empty by itself, which a launcher
 * refuses at its start. A script's view is the launch's, never the
 * profile's (owner, 2026-12-16): it counts nothing here.
 */
export function profileTools(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  beside: ServedBeside,
  profile: ToolAccessOptions,
  restrictions: AccessRestrictions = { deniedActions: [], lists: {} },
): ReadonlySet<string> {
  const access = toolAccess(
    restrictions.deniedActions,
    restrictions,
    accessOptionsOf(toolSet, profile),
  );
  const groups = [
    ...toolSet.groups(noConnectionContext(), transport, served),
    ...(beside.resourceTools
      ? [new ResourceHandlersGroup(noConnectionContext())]
      : []),
  ];
  const guides = beside.guideTools
    ? GUIDE_TOOL_NAMES.filter((name) => access.may('model', name))
    : [];
  return new Set([
    ...access
      .forModel(groups)
      .flatMap((group) => group.getHandlers())
      .map((entry) => entry.toolDefinition.name)
      .filter((name) => beside.scriptRuns || !isScriptRunTool(name)),
    ...guides,
  ]);
}

/**
 * How a start or a switch serves the profile `tiny` on `transport`: the model
 * is shown the script runs, the resource and guide tools and, on Streamable
 * HTTP, the long session.
 */
export function tinyProfileOptions(
  transport: ServedTransport,
): ToolAccessOptions {
  return {
    modelCeiling: servesLongSession(transport)
      ? SCRIPT_MODEL_CEILING_HTTP
      : SCRIPT_MODEL_CEILING,
  };
}

/**
 * `UseProfile`'s switch for a launcher serving `toolSet` on `transport`
 * under `restrictions`; `start` (the start's profile, by name) is only where
 * the model starts (owner, 2026-12-16): the bound is what the set serves
 * the model under the restrictions alone (a `-ro` set kept), never the start
 * profile, so a model started small switches up to any profile the
 * restrictions allow. The set is `toolSet` whatever the profile: no switch
 * changes it. A profile of `profiles` — each the options a start with it is
 * served under — is offered where the restrictions leave it a tool
 * (`profileTools`; `tiny` keeps its own whatever they say); the start's
 * own is always offered, so the model can switch back. Its groups and access
 * decision are those of a start with it under the same restrictions, so a
 * switch never reaches past them. `pages`: each profile's page's prompts
 * (`undefined`: all the providers offer) and one-line purpose.
 */
export function profileSwitchOf(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  beside: ServedBeside,
  restrictions: AccessRestrictions,
  start: string | undefined,
  profiles: ReadonlyMap<string, ToolAccessOptions>,
  pages: {
    readonly prompts: (name: string) => ReadonlySet<string> | undefined;
    readonly purpose: (name: string) => string | undefined;
  },
): ToolProfileSwitch {
  const offered = new Map<string, SwitchedProfile>();
  for (const [name, options] of profiles) {
    const registry = registryOf(
      toolSet,
      transport,
      served,
      restrictions.deniedActions,
      restrictions,
      options,
    );
    const tools = profileTools(
      toolSet,
      transport,
      served,
      beside,
      options,
      restrictions,
    );
    if (tools.size === 0 && name !== start) continue;
    offered.set(name, {
      groups: registry.getHandlerGroups(),
      filterImplicit: (implicit) =>
        registry.filterImplicitGroups?.(implicit) ?? implicit,
      may: registry.accessMay(),
      ceiling: registry.hasModelCeiling(),
      prompts: pages.prompts(name),
    });
  }
  return {
    names: [...offered.keys()],
    initial: start,
    profile: (name) => offered.get(name),
    purpose: (name) => (offered.has(name) ? pages.purpose(name) : undefined),
  };
}
