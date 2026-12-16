/**
 * `@mcp-abap-adt/lib/tool-set` — what a server serves, as an input of its
 * launcher.
 *
 * core's and http's `main({ toolSet, program, version })` take a
 * `ToolSet` and nothing else of the tools: everything a launcher does —
 * options, credentials, cancellation, failures, shutdown — is its transport's,
 * the same for any set.
 *
 * **The binary fixes the tool set** (the owner's decision), with one
 * exception: the data tools (`GetSqlQuery`, `GetTableContents`, compact
 * `HandlerGetData`) are served only when the binary is started with
 * `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`), off by
 * default (SAP API Policy FAQ v1.3, Q33; the customer decides), handed to
 * `groups` as {@link ServedTools}. There are four sets, one per kind of
 * binary, each served on stdio and Streamable HTTP:
 *
 * | Set | Binaries | Tools |
 * |---|---|---|
 * | {@link fullToolSet} | `mcp-abap-adt`, `-http` | readonly (with system and search), high, debug, background runs, the debugger batch; on stdio the leftover-session list and logoff; on Streamable HTTP `SessionOpen`, `SessionClose` |
 * | {@link fullReadOnlyToolSet} | `mcp-abap-adt-ro`, `-http-ro` | readonly (with system and search), background runs of the long reads; on stdio the leftover-session list and logoff; on Streamable HTTP `SessionOpen`, `SessionClose` |
 * | `compactToolSetOf` | `mcp-abap-adt-compact`, `-compact-http` | the compact readonly and modify halves, the compact debugger, background runs, `HandlerBatch`, `HandlerDebugBatch`; on stdio the leftover-session list and logoff; on Streamable HTTP `HandlerSession` |
 * | `compactReadOnlyToolSetOf` | `mcp-abap-adt-compact-ro`, `-compact-http-ro` | the compact readonly half, background runs of the long reads, `HandlerBatch`; on stdio the leftover-session list and logoff; on Streamable HTTP `HandlerSession` |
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
 * serves it, the `-ro` ones included: it changes nothing in the system.
 *
 * No `-ro` set serves the debugger or a run of code; each serves the
 * background runs of its long reads (the owner, D24: every long tool only
 * reads), so its runs are reads alone. No set serves a
 * resume of a leftover session: a stdio process is born on the one leftover
 * of its destination at its start. There is
 * no `--exposition`: each set refuses it (and its YAML key) as a removed
 * parameter, naming the binary its words asked for.
 */

import type { AbapGitRestrictionSignal } from './abapGit/admission.js';
import './instance.js';
import type { IAccessChecks } from './access/accessChecks';
import type { AccessRestrictions } from './access/accessLists';
import { COMPACT_READ_ONLY_TOOL_NAMES } from './access/compactReadOnlyTools';
import type { DeniedActions, ToolActionPolicy } from './access/deniedActions';
import { NarrowedHandlerGroup } from './access/NarrowedHandlerGroup';
import { isNarrowedEntry } from './access/narrowedEntries';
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
import { BaseHandlerGroup } from './handlers/base/BaseHandlerGroup.js';
import { AbapGitHandlersGroup } from './handlers/groups/AbapGitHandlersGroup.js';
import { BackgroundRunHandlersGroup } from './handlers/groups/BackgroundRunHandlersGroup.js';
import { DataHandlersGroup } from './handlers/groups/DataHandlersGroup.js';
import { DebugBatchHandlersGroup } from './handlers/groups/DebugBatchHandlersGroup.js';
import { EnvelopeHandlersGroup } from './handlers/groups/EnvelopeHandlersGroup.js';
import {
  LeftoverSessionHandlersGroup,
  LeftoverSessionListHandlersGroup,
} from './handlers/groups/LeftoverSessionHandlersGroup.js';
import { LongSessionHandlersGroup } from './handlers/groups/LongSessionHandlersGroup.js';
import { ReadOnlyHandlersGroup } from './handlers/groups/ReadOnlyHandlersGroup.js';
import { ScriptRunHandlersGroup } from './handlers/groups/ScriptRunHandlersGroup.js';
import { SearchHandlersGroup } from './handlers/groups/SearchHandlersGroup.js';
import { SystemHandlersGroup } from './handlers/groups/SystemHandlersGroup.js';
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
import {
  type ProviderView,
  providerViewOf,
  type ViewTool,
  viewToolOf,
} from './resources/providerView';
import { scriptEligible } from './scriptRuns/eligibility.js';
import { SCRIPT_RUN_TOOL_NAMES, startsScriptRun } from './scriptRuns/tools.js';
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
export { type ProfileGrants, type ToolProfile, toolProfileOf };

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

/**
 * The object-oriented tool set of `mcp-abap-adt` and `mcp-abap-adt-http`:
 * readonly (with system and search), high, debug and the
 * background runs; on stdio the leftover-session list and logoff.
 */
export const fullToolSet: ToolSet = {
  kind: 'core',
  backgroundRuns: true,
  scriptRuns: true,
  toolsHelp: (transport) =>
    toolsSection(
      transport,
      'core',
      [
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
      ],
      [
        ['The readonly tools alone', 'core-ro'],
        [
          'The compact tools (one per operation; the low set is gone)',
          'compact',
        ],
      ],
    ),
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

/**
 * The read-only object-oriented tool set of `mcp-abap-adt-ro` and
 * `mcp-abap-adt-http-ro`: readonly (with system and search) and the background runs of its long reads; on stdio the
 * leftover-session list. Nothing in it changes the system (the owner's
 * decision): no high, no debugger, no run of a class or a program, no trace
 * schedule, no leftover-session logoff.
 */
export const fullReadOnlyToolSet: ToolSet = {
  kind: 'core-ro',
  backgroundRuns: true,
  scriptRuns: true,
  toolsHelp: (transport) =>
    toolsSection(
      transport,
      'core-ro',
      [
        READONLY_LINE,
        ...leftoverLine(
          transport,
          'the leftover SAP sessions of an ended process: list',
        ),
        'background runs of the long reads: read, list, cancel',
        SCRIPT_RUNS_LINE,
        DATA_LINE,
        ...longSessionLine(transport, LONG_SESSION_LINE),
      ],
      [
        [
          'The tools that change the system (write, run, debugger, a session logoff)',
          'core',
        ],
        ['The compact tools that change nothing', 'compact-ro'],
      ],
    ),
  expositionRemoved: (transport) => expositionRemoved('core', transport),
  groups: (context, transport, served) => [
    new ReadOnlyHandlersGroup(context),
    new SystemHandlersGroup(context),
    // The data tools, opt-in.
    ...(served.dataTools ? [new DataHandlersGroup(context)] : []),
    new SearchHandlersGroup(context),
    // abapGit's reads, always listed; served where the system's discovery lists it, decided at call time.
    new AbapGitHandlersGroup(context, 'reads'),
    // The background runs of the long reads: read, listed and cancelled.
    new BackgroundRunHandlersGroup(context),
    // The read envelopes (#392): reads recorded by envelope_handle, sent together.
    new EnvelopeHandlersGroup(context),
    // The script runs, read-only: their programs reach only this set's reads.
    new ScriptRunHandlersGroup(context, 'reads'),
    ...(servesLeftoverSessions(transport)
      ? [new LeftoverSessionListHandlersGroup(context)]
      : []),
    ...(servesLongSession(transport)
      ? [new LongSessionHandlersGroup(context)]
      : []),
  ],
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
  'the script-eligible tools of mcp-abap-adt-ro: readonly (with system and search), not the background-run tools; nothing that changes the system';
const TINY_ELSEWHERE: ReadonlyArray<readonly [string, BinaryKind]> = [
  ['Every tool of the set to the model', 'core'],
  ['The tiny binary that changes nothing', 'tiny-ro'],
];
const TINY_RO_ELSEWHERE: ReadonlyArray<readonly [string, BinaryKind]> = [
  ['Every readonly tool to the model', 'core-ro'],
  ['The tiny binary whose scripts also write and run', 'tiny'],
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
}

/** The read-only half of the compact facade, as its package builds it. */
export type CompactReadOnlyHalf = Pick<CompactHalves, 'readOnly' | 'data'>;

/**
 * The compact tool set of `mcp-abap-adt-compact` and `-compact-http`,
 * composed of the two halves' entry builders: both halves in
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
export function compactToolSetOf(halves: CompactHalves): ToolSet {
  return {
    kind: 'compact',
    backgroundRuns: true,
    scriptRuns: true,
    toolsHelp: (transport) =>
      toolsSection(
        transport,
        'compact',
        [
          'the compact tools, one per operation with the object in object_type: HandlerGet, HandlerCreate, HandlerUpdate, HandlerDelete, HandlerActivate, HandlerLock, ...',
          'the compact debugger, one request per call: HandlerDebugBreakpoints, ...Session, ...Step, ...Maintain; the breakpoints catch every request of the connected SAP user',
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
        ],
        [
          ['The compact tools that change nothing', 'compact-ro'],
          ['The object-oriented tools (readonly, high, debug)', 'core'],
        ],
      ),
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

/**
 * The read-only compact tool set of `mcp-abap-adt-compact-ro` and
 * `-compact-http-ro`: the half that changes nothing
 * (`compactReadOnlyEntries` of `@mcp-abap-adt/compact-readonly-entries`); on
 * stdio the leftover-session list; the background runs of its long reads.
 * No modify half, no debugger, no leftover-session logoff, no run of code.
 */
export function compactReadOnlyToolSetOf(half: CompactReadOnlyHalf): ToolSet {
  return {
    kind: 'compact-ro',
    backgroundRuns: true,
    scriptRuns: true,
    toolsHelp: (transport) =>
      toolsSection(
        transport,
        'compact-ro',
        [
          'the compact tools that change nothing, one per operation with the object in object_type: HandlerGet, HandlerValidate, HandlerCheckRun, ..., and HandlerSystem, the system-wide reads by action; no create, update, delete, activate, lock, unlock, unit-test run or profiler run',
          ...leftoverLine(
            transport,
            'the leftover SAP sessions of an ended process: list',
          ),
          'background runs of the long reads: read, list, cancel',
          COMPACT_SCRIPT_RUNS_LINE,
          COMPACT_BATCH_LINE,
          COMPACT_DATA_LINE,
          ...longSessionLine(transport, COMPACT_LONG_SESSION_LINE),
        ],
        [
          ['All compact tools, the debugger and the profiler run', 'compact'],
          ['The object-oriented readonly tools', 'core-ro'],
        ],
      ),
    expositionRemoved: (transport) => expositionRemoved('compact', transport),
    groups: (context, transport, served) => [
      new CompactHandlersGroup(
        context,
        // The data tool, opt-in.
        [half.readOnly, ...(served.dataTools ? [half.data] : [])],
        'CompactReadOnlyHandlers',
      ),
      // abapGit's reads, always listed; served where the system's discovery lists it, decided at call time.
      new CompactAbapGitHandlersGroup(context, 'reads'),
      // The background runs of the long reads: read, listed and cancelled.
      new CompactBackgroundRunHandlersGroup(context),
      // The script runs, read-only: their programs reach only this set's reads.
      new CompactScriptRunHandlersGroup(context, 'reads'),
      ...(servesLeftoverSessions(transport)
        ? [new CompactLeftoverSessionListHandlersGroup(context)]
        : []),
      new CompactBatchHandlersGroup(context),
      ...(servesLongSession(transport)
        ? [new CompactLongSessionHandlersGroup(context)]
        : []),
    ],
  };
}

export type { CompactEntryBuilder } from './compact/group';

/**
 * The tool names the `-ro` twins serve — the core-ro set's and the
 * compact-ro set's, on every transport, the data tools included: the tools
 * whose package and request arguments are not checked (spec §3.3). The
 * compact read-only half comes from a constant (`COMPACT_READ_ONLY_TOOL_NAMES`):
 * lib does not import the package that builds it.
 */
export function readOnlyToolNames(): ReadonlySet<string> {
  const served: ServedTools = { dataTools: true };
  const names = new Set<string>(COMPACT_READ_ONLY_TOOL_NAMES);
  const compactReadOnly = compactReadOnlyToolSetOf({
    readOnly: () => [],
    data: () => [],
  });
  for (const set of [fullReadOnlyToolSet, compactReadOnly]) {
    for (const transport of ['stdio', 'http'] as const) {
      for (const group of set.groups(
        noConnectionContext(),
        transport,
        served,
      )) {
        for (const entry of group.getHandlers()) {
          names.add(entry.toolDefinition.name);
        }
      }
    }
  }
  return names;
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
 * groups), so an entry naming one of them matches something here.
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
    startLine: accessStartLine(restrictions, access.unmatched(groups), tree, {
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

/**
 * How many tools of `toolSet` on `transport` (the resource tools with
 * `resourceTools`) the model or a script is served under `profile` alone,
 * within the set's model ceiling: `0` is a profile that leaves the set no
 * tool, which a launcher refuses at its start.
 */
export function profileToolCount(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  resourceTools: boolean,
  profile: ToolProfile,
): number {
  const access = toolAccess([], {}, accessOptionsOf(toolSet, { profile }));
  const groups = [
    ...toolSet.groups(noConnectionContext(), transport, served),
    ...(resourceTools
      ? [new ResourceHandlersGroup(noConnectionContext())]
      : []),
  ];
  return new Set(
    [...access.forModel(groups), ...access.forScripts(groups)].flatMap(
      (group) => group.getHandlers().map((entry) => entry.toolDefinition.name),
    ),
  ).size;
}

/**
 * `UseProfile`'s switch for a launcher serving `toolSet` on `transport`
 * under `restrictions` and `start` (the start's profile, if any): the
 * launch bound is what the start's registry serves the model — the set's
 * model tools under the restrictions and the start profile (the set's model
 * ceiling kept) —, and a switch never serves more (design §1). A profile of
 * `profiles` is offered only where the launch allows it whole: every model
 * tool it names under the restrictions is in the bound. Its groups are
 * those tools — narrowed as the profile narrows them, except a tool the
 * start already narrowed, which keeps the start's narrowing —, and its
 * access decision is the profile's within the bound's. `pages`: each
 * profile's page's prompts and one-line purpose.
 */
export function profileSwitchOf(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  restrictions: AccessRestrictions,
  start: ToolProfile | undefined,
  profiles: ReadonlyMap<string, ToolProfile>,
  pages: {
    readonly prompts: (name: string) => ReadonlySet<string>;
    readonly purpose: (name: string) => string | undefined;
  },
): ToolProfileSwitch {
  const bound = registryOf(
    toolSet,
    transport,
    served,
    restrictions.deniedActions,
    restrictions,
    start === undefined ? undefined : { profile: start },
  );
  const boundMay = bound.accessMay();
  const boundEntries = new Map<string, HandlerEntry>(
    bound
      .getHandlerGroups()
      .flatMap((group) => group.getHandlers())
      .map((entry) => [entry.toolDefinition.name, entry]),
  );
  const offered = new Map<string, SwitchedProfile>();
  for (const [name, profile] of profiles) {
    const registry = registryOf(
      toolSet,
      transport,
      served,
      restrictions.deniedActions,
      restrictions,
      { profile },
    );
    const named = registry.getHandlerGroups();
    const entries = named.flatMap((group) => group.getHandlers());
    // A profile reaching past the bound is not the launch's to offer.
    if (
      entries.length === 0 ||
      entries.some((entry) => !boundEntries.has(entry.toolDefinition.name))
    ) {
      continue;
    }
    // A tool the start narrowed keeps the start's narrowing.
    const groups = named.map((group) => {
      const own = group.getHandlers();
      const kept = own.map((entry) => {
        const held = boundEntries.get(entry.toolDefinition.name);
        return held !== undefined && isNarrowedEntry(held) ? held : entry;
      });
      return kept.every((entry, at) => entry === own[at]) ||
        !(group instanceof BaseHandlerGroup)
        ? group
        : new NarrowedHandlerGroup(group, kept);
    });
    const may = registry.accessMay();
    offered.set(name, {
      groups,
      filterImplicit: (implicit) =>
        registry.filterImplicitGroups?.(implicit) ?? implicit,
      may: (caller, tool, value) =>
        (boundMay?.(caller, tool, value) ?? true) &&
        (may?.(caller, tool, value) ?? true),
      prompts: pages.prompts(name),
    });
  }
  return {
    names: [...offered.keys()],
    initial: start?.name,
    profile: (name) => offered.get(name),
    purpose: (name) => (offered.has(name) ? pages.purpose(name) : undefined),
  };
}
