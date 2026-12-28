/**
 * `@mcp-abap-adt/lib/tool-set` — what a server serves, as an input of its
 * launcher.
 *
 * core's and http's `main({ toolSet, program, version })` take a family's
 * {@link ToolSets} and nothing else of the tools: everything a launcher does —
 * options, credentials, cancellation, failures, shutdown — is its transport's,
 * the same for both sets.
 *
 * **Two independent filters** (the owner's decision, 2026-12-19). The set,
 * `--set ro|rw` ({@link ToolSets}; `ro` when not given), is whether
 * development objects may be changed (writing code is `rw`, running it is
 * `ro`): it bounds the model, its scripts and its background runs, and never
 * changes while the server runs. The profile, `--profile` (`tiny`
 * when not given; `full`, or a task), is what the model sees within the set;
 * a script reaches the whole set under any profile. `mcp-abap-adt`, `-http`,
 * `-compact` and `-compact-http` take both, and their launchers take a
 * family's two sets ({@link ToolSets}).
 *
 * The data tools (`GetSqlQuery`, `GetTableContents`, compact
 * `HandlerGetData`) are served only when the binary is started with
 * `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`), off by
 * default (SAP API Policy FAQ v1.3, Q33; the customer decides), handed to
 * `groups` as {@link ServedTools}. There are four sets, two per family,
 * each served on stdio and Streamable HTTP:
 *
 * | Set | Binaries | Tools |
 * |---|---|---|
 * | {@link fullToolSet} | `mcp-abap-adt`, `-http` with `--set rw` | readonly (with system and search), high, debug, background runs, the debugger batch; on stdio the leftover-session list and logoff; on Streamable HTTP `SessionOpen`, `SessionClose` |
 * | {@link fullReadOnlyToolSet} | `mcp-abap-adt`, `-http` with `--set ro` | readonly (with system and search), the debugger and its batch, the class, program and unit-test runs, background runs; on stdio the leftover-session list and logoff; on Streamable HTTP `SessionOpen`, `SessionClose` |
 * | `compactToolSetOf` | `mcp-abap-adt-compact`, `-compact-http` with `--set rw` | the compact readonly and modify halves, the compact debugger, background runs, `HandlerBatch`; `HandlerSession`: on stdio the leftover-session list and logoff, on Streamable HTTP the long session |
 * | `compactReadOnlyToolSetOf` | `mcp-abap-adt-compact`, `-compact-http` with `--set ro` | the compact readonly half, the compact debugger, the unit-test, class and program runs, background runs, `HandlerBatch`; `HandlerSession`: on stdio the leftover-session list and logoff, on Streamable HTTP the long session |
 *
 * **The profile `tiny`** (`--profile`, its default; {@link tinyProfileOptions})
 * shows the model only the script-run, guide and resource tools of a set — and
 * on Streamable HTTP the long session — whatever allow and deny say; scripts
 * reach the set under allow / deny.
 *
 * **The leftover-session tools are stdio's**: the
 * runtime session files exist for stdio, where the process serves one user.
 * An http server holds many sessions of different users: it writes no
 * session file, and none of its binaries lists a leftover-session tool — the
 * transport a set is served on is the one dimension beside it.
 *
 * **The long-session tools are Streamable HTTP's**: its instances last one
 * request each unless they hold state, and the model keeps one — with its SAP
 * connection — by opening a long session. stdio keeps its instance between
 * calls, and none of its binaries lists a session tool. Every set
 * serves it.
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
import { COMPACT_MODIFY_TOOL_NAMES } from './access/compactModifyTools';
import { COMPACT_READ_ONLY_TOOL_NAMES } from './access/compactReadOnlyTools';
import {
  type DeniedActions,
  namesText,
  type ToolActionPolicy,
} from './access/deniedActions';
import { NarrowedHandlerGroup } from './access/NarrowedHandlerGroup.js';
import { NARROWINGS } from './access/narrowing';
import { accessChecksFor } from './access/packageTreeAccessChecks';
import type { SwitchTarget, ToolProfileSwitch } from './access/profileSwitch';
import { CHOOSE_PROFILE, USE_PROFILE } from './access/profileSwitch';
import { accessStartLine } from './access/startLine';
import {
  SCRIPT_MODEL_CEILING,
  SCRIPT_MODEL_CEILING_HTTP,
  type ToolAccessOptions,
  type ToolProfile,
  toolAccess,
} from './access/toolAccess';
import { type ProfileGrants, toolProfileOf } from './access/toolProfile';
import {
  toolNamesOf,
  unmatchedAmong,
  unmatchedAsNamed,
} from './access/withoutDenied';
import type { ProjectionVariant } from './adtProjections';
import { ServerRefusal } from './auth/serverRefusal';
import { CompactAbapGitHandlersGroup } from './compact/abapGit/group';
import { CompactBatchHandlersGroup } from './compact/batch/group';
import { CompactDebugHandlersGroup } from './compact/debug/group';
import {
  type CompactEntryBuilder,
  CompactHandlersGroup,
} from './compact/group';
import { HANDLER_HELP, isHelpAction } from './compact/helpGroup';
import { COMPACT_STATE_HANDLE_WORDS } from './compact/ownFields';
import { resourceHandlersGroupOf } from './compact/resourceTools';
import {
  CompactScriptHandlersGroup,
  servedScriptActions,
} from './compact/scriptRuns/group';
import { HANDLER_SCRIPT } from './compact/scriptRuns/handleHandlerScript';
import { CompactSessionHandlersGroup } from './compact/session/group';
import {
  HANDLER_SESSION,
  SESSION_ACTIONS_ON,
} from './compact/session/handleHandlerSession';
import {
  HANDLER_WRITE,
  isWriteAction,
  isWriteRead,
} from './compact/write/definitions';
import type { RemovedParameter } from './config/authParameters';
import {
  BINARIES,
  type BinaryFamily,
  binaryOf,
  expositionRemoved,
  type ServedTransport,
  type ToolSetKind,
} from './config/binaries';
import { FULL_PROFILE, TINY_PROFILE } from './config/profiles';
import type { ToolSetName } from './config/toolSetName';
import {
  opensWithTag,
  partsOfDescription,
} from './description/toolDescription';
import { BaseHandlerGroup } from './handlers/base/BaseHandlerGroup.js';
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
  type SapEnvironment,
  schemaOn,
} from './handlers/interfaces';
import { CompositeHandlersRegistry } from './handlers/registry/CompositeHandlersRegistry';
import {
  expositionGroups,
  noConnectionContext,
} from './handlers/registry/expositionRegistry';
import { listedTool, statedEnvironment } from './listedTool';
import { OPERATION_PROMPT_NAMES } from './prompts/prompts';
import { FIND_SCRIPT, GUIDE_TOOL_NAMES } from './resources/guideTools';
import type { IResourceStore } from './resources/index';
import {
  faultyProfileWords,
  type PlacedProfile,
  type ProfileRules,
  type ProfileSource,
  storedOwn,
} from './resources/ownProfiles';
import type { PromptRules } from './resources/ownPrompts';
import {
  offersValue,
  type ProviderView,
  providerViewOf,
  type ViewTool,
  viewToolOf,
} from './resources/providerView';
import { scriptEligible } from './scriptRuns/eligibility.js';
import {
  TEMPORARY_LINK_TOOLS,
  TEMPORARY_OBJECT_TOOLS,
  temporaryObjectsServed,
} from './scriptRuns/temporaryObjects.js';
import {
  accessBaseOf,
  isScriptRunTool,
  servesScriptRun,
} from './scriptRuns/tools.js';
import { SHIPPED_PROFILE_NAMES, SHIPPED_PROMPT_NAMES } from './shippedNames';
import type { SessionKey } from './state/sessionKeys';
import {
  STATE_HANDLE_ARGUMENT_WORDS,
  withStateHandle,
} from './state/stateHandleArgument';
import { statedCodeRuns, statedSystemKind } from './systemKind';

export type { AccessRestrictions } from './access/accessLists';
/**
 * The allow grammar's parser.
 *
 * @internal For the repository's own packages: the build that checks the
 * declared compact profiles (`guides/src/makeProfiles.ts`).
 */
export { parseAllowedEntry } from './access/deniedActions';
export type { ToolProfileSwitch } from './access/profileSwitch';
export { isProfileSwitchCall, USE_PROFILE } from './access/profileSwitch';
export { profileOffers } from './access/toolProfile';
export {
  BINARIES,
  type Binary,
  type BinaryFamily,
  type BinaryInventory,
  binaryOf,
  expositionGoneWords,
  LOW_SET_GONE,
  type ServedTransport,
  type ToolSetKind,
} from './config/binaries';
export type { ToolSetName } from './config/toolSetName';
export type { ProfileRules } from './resources/ownProfiles';
export type { PromptRules } from './resources/ownPrompts';
export type { InstructionProfile } from './resources/providers';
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
  /** The family and the set: core's or compact's, `-ro` for the set `ro`. */
  readonly kind: ToolSetKind;
  /**
   * Whether the set serves the background-run tools. The launcher hands the
   * server instance a background-run store only then; without one, a run
   * tool's `background: true` is refused (`background_runs_unavailable`).
   */
  readonly backgroundRuns: boolean;
  /**
   * Whether the set's groups carry the script-run tools (`RunScript`,
   * `StopScript`, `GetScriptRun`; compact `HandlerScript`). A server
   * instance lists them only when it was given an owner of script runs
   * (`scriptRunOwner`).
   */
  readonly scriptRuns: boolean;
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
  /**
   * What `--allow-workaround` adds for scripts alone: the class
   * writing tools the set does not serve (`served.temporaryObjects`), the
   * abapGit link and unlink tools (`served.temporaryLinks`), each entry
   * marked `temporaryObject`, so a script's call of one is admitted only
   * under the temporary objects' rule. A set `ro`'s; absent on `rw`, which
   * serves them to everyone.
   */
  temporaryObjectGroups?(
    context: HandlerContext,
    transport: ServedTransport,
    served: ServedTools,
  ): IHandlerGroup[];
}

/**
 * `groups` narrowed to the entries named in `names`, each marked
 * `temporaryObject`: what the permission adds to a set `ro` for scripts.
 */
function temporaryObjectGroupsOf(
  groups: readonly IHandlerGroup[],
  names: readonly string[],
): IHandlerGroup[] {
  const named = new Set(names);
  return groups.flatMap((group) => {
    if (!(group instanceof BaseHandlerGroup)) return [];
    const entries = group
      .getHandlers()
      .filter((entry) => named.has(entry.toolDefinition.name))
      .map((entry) => ({ ...entry, temporaryObject: true as const }));
    return entries.length === 0
      ? []
      : [new NarrowedHandlerGroup(group, entries)];
  });
}

/**
 * The two sets of a family (core's, compact's), `--set` choosing one: what
 * a launcher is handed.
 */
export interface ToolSets {
  readonly ro: ToolSet;
  readonly rw: ToolSet;
  /** The TOOLS section of the `--help` of a binary serving `transport`. */
  toolsHelp(transport: ServedTransport): string;
  /**
   * The removed `--exposition` (and YAML `exposition`) of a binary serving
   * `transport`: any value stops the start, naming the binary and the
   * parameters to use instead.
   */
  expositionRemoved(transport: ServedTransport): RemovedParameter;
}

/** The family `set` is of. */
export const familyOf = (set: ToolSet): BinaryFamily =>
  set.kind === 'compact' || set.kind === 'compact-ro' ? 'compact' : 'core';

/** The set `set` is: what it may change on the system. */
export function toolSetNameOf(set: ToolSet): ToolSetName {
  return set.kind === 'core-ro' || set.kind === 'compact-ro' ? 'ro' : 'rw';
}

/**
 * Whether a script run on a server serving `set` is told it may write
 * (`mcp.writes`): the set `rw`, never `ro`.
 */
export function scriptWritesOf(set: ToolSet): boolean {
  return toolSetNameOf(set) === 'rw';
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
  /**
   * `--allow-workaround` as given (on top of any set and profile): the
   * library's workaround scripts are served (the provider view's
   * `workaround`). Absent: `false`.
   */
  readonly workaround?: boolean | undefined;
  /**
   * `--allow-workaround` (`MCP_ALLOW_WORKAROUND`,
   * `allow-workaround`; off by default, never on ABAP Cloud): a set
   * `ro` adds the class writing tools to the script view alone
   * ({@link ToolSet.temporaryObjectGroups}), each marked `temporaryObject`.
   * Absent: `false`.
   */
  readonly temporaryObjects?: boolean | undefined;
  /**
   * `--allow-workaround` on ABAP Cloud (`temporaryLinksServed`): a set `ro`
   * adds the abapGit link and unlink tools to the script view alone
   * ({@link ToolSet.temporaryObjectGroups}), each marked `temporaryObject`,
   * for the temporary links' rule. Absent: `false`.
   */
  readonly temporaryLinks?: boolean | undefined;
}

/**
 * The registry a launcher serving `transport` serves: `toolSet`'s groups
 * against a context with no connection yet, with what `served` adds, the
 * `denied` actions applied (`toolAccess(…).forModel`, as `withoutDenied`;
 * none by default). With a script-only list or a model ceiling
 * (`options`), it carries the script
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
  const access = toolAccess(denied, policy, options);
  const context = noConnectionContext();
  const groups = toolSet.groups(context, transport, served);
  // The permission's tools, for scripts alone: never in the model's view.
  const temporary =
    served.temporaryObjects === true || served.temporaryLinks === true
      ? (toolSet.temporaryObjectGroups?.(context, transport, served) ?? [])
      : [];
  const filter = (groups: IHandlerGroup[]) => access.forModel(groups);
  const filterScript = (groups: IHandlerGroup[]) => access.forScripts(groups);
  return new CompositeHandlersRegistry(filter(groups), true, filter, {
    forModel: filter,
    // The decision's own predicate beside its filters: a server's provider
    // view answers per value from it.
    may: (caller, tool, value) => access.may(caller, tool, value),
    ceiling: options?.modelCeiling !== undefined,
    // The set's declared family: the compact kinds serve the compact
    // names, the others the core ones.
    setKind: familyOf(toolSet),
    script:
      access.hasScriptView() || temporary.length > 0
        ? {
            groups: filterScript([...groups, ...temporary]),
            filterImplicitGroups: filterScript,
            forScripts: filterScript,
          }
        : undefined,
  });
}

/** What a Streamable HTTP binary of a set serves beside its stdio binary. */
export interface StreamableHttpSurface {
  /** Which kind of binary serves the set. */
  readonly kind: ToolSetKind;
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

/** The entries of `toolSet` on `transport`. */
const entriesServed = (
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
): HandlerEntry[] =>
  toolSet
    .groups(noConnectionContext(), transport, served)
    .flatMap((group) => group.getHandlers());

/**
 * The Streamable HTTP surface of `toolSet`, from the registration its server
 * uses: the set's groups on `http` against its groups on `stdio`, and the
 * `state_handle` declaration the server adds to every tool. What the tool pages render as their Streamable HTTP section.
 */
export function streamableHttpSurface(
  toolSet: ToolSet,
  served: ServedTools,
): StreamableHttpSurface {
  const stdioEntries = entriesServed(toolSet, 'stdio', served);
  const stdio = new Set(stdioEntries.map((entry) => entry.toolDefinition.name));
  const http = entriesServed(toolSet, 'http', served);
  const httpNames = new Set(http.map((entry) => entry.toolDefinition.name));
  // A tool both serve with other actions (compact's HandlerSession, spec
  // R6) counts by its actions: `Tool.action` each.
  const membersOn = (entries: readonly HandlerEntry[], name: string) =>
    entries.find((entry) => entry.toolDefinition.name === name)?.toolDefinition
      .members ?? [];
  const onlyIn = (
    entries: readonly HandlerEntry[],
    other: readonly HandlerEntry[],
    name: string,
  ): readonly string[] =>
    membersOn(entries, name).filter(
      (member) => !membersOn(other, name).includes(member),
    );
  return {
    kind: toolSet.kind,
    binaries: {
      stdio: BINARIES.stdio[familyOf(toolSet)].bin,
      http: BINARIES.http[familyOf(toolSet)].bin,
    },
    sessionTools: http
      .filter(
        (entry) =>
          !stdio.has(entry.toolDefinition.name) ||
          onlyIn(http, stdioEntries, entry.toolDefinition.name).length > 0,
      )
      .map((entry) => ({
        ...entry.toolDefinition,
        inputSchema: withStateHandle(
          entry.toolDefinition.inputSchema,
          stateHandleWordsOf(toolSet),
        ),
      })),
    stdioOnly: [...stdio].flatMap((name) =>
      httpNames.has(name)
        ? onlyIn(stdioEntries, http, name).map((member) => `${name}.${member}`)
        : [name],
    ),
    stateHandleWords: stateHandleWordsOf(toolSet),
  };
}

/** What the `state_handle` of `toolSet`'s HTTP tools says: its family's words. */
const stateHandleWordsOf = (toolSet: ToolSet): string =>
  familyOf(toolSet) === 'compact'
    ? COMPACT_STATE_HANDLE_WORDS
    : STATE_HANDLE_ARGUMENT_WORDS;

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

/** Compact's `HandlerSession` with the actions of `transport` (spec R6). */
const compactSessionGroup = (
  context: HandlerContext,
  transport: ServedTransport,
): CompactSessionHandlersGroup =>
  new CompactSessionHandlersGroup(context, SESSION_ACTIONS_ON[transport]);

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
const install = (transport: ServedTransport, kind: BinaryFamily): string => {
  const { bin, pkg } = binaryOf(transport, kind);
  return `npm i -g ${pkg}, then ${bin}`;
};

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
  kind: BinaryFamily,
  ro: readonly string[],
  rw: readonly string[],
  elsewhere: readonly [string, BinaryFamily],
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
  to switch. --profile=full: every tool of the set.
  --profile=analysis, development or support: the tools of that work.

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
  'script runs: HandlerScript (action run, stop, get, list) — JavaScript programs calling the tools of this binary, run, stopped and read by their handles; its run_get, run_list and run_discard read the background runs';
const COMPACT_DEBUG_BATCH_LINE =
  "the debugger batch: HandlerDebug (action 'batch_begin', 'batch_end', 'batch_answers') — calls at the stopped ABAP debuggee or the AMDP break recorded, sent together in one envelope, answered by number";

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
 * with `--set ro`: the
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
  temporaryObjectGroups: (context, transport, served) =>
    temporaryObjectGroupsOf(fullToolSet.groups(context, transport, served), [
      ...(served.temporaryObjects === true ? TEMPORARY_OBJECT_TOOLS.core : []),
      ...(served.temporaryLinks === true ? TEMPORARY_LINK_TOOLS.core : []),
    ]),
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
 * and the debugger alone; with `modify`, `--allow-workaround` adds
 * its class writing tools for scripts.
 */
export type CompactReadOnlyHalf = Pick<CompactHalves, 'readOnly' | 'data'> &
  Partial<Pick<CompactHalves, 'run' | 'modify'>>;

const COMPACT_DEBUG_LINE =
  'the compact debugger, one request per call: HandlerDebug, by action; the breakpoints catch every request of the connected SAP user';

/** What compact's `rw` set serves on `transport`, a line a group. */
const compactLines = (transport: ServedTransport): readonly string[] => [
  'the compact tools, by domain with the object in object_type: HandlerRead, HandlerWrite (create, update, delete, lock, activate, ...), ...',
  COMPACT_DEBUG_LINE,
  COMPACT_DEBUG_BATCH_LINE,
  ...leftoverLine(
    transport,
    "the leftover SAP sessions of an ended process: HandlerSession (action 'leftover_list', 'leftover_logoff') — listed and logged off",
  ),
  'background runs of the long reads and HandlerRun run: read, list, cancel or discard',
  COMPACT_SCRIPT_RUNS_LINE,
  COMPACT_BATCH_LINE,
  COMPACT_DATA_LINE,
  ...longSessionLine(transport, COMPACT_LONG_SESSION_LINE),
];

/** What compact's `ro` set serves on `transport`. */
const compactReadOnlyLines = (
  transport: ServedTransport,
): readonly string[] => [
  'the compact reads, with the object in object_type: HandlerRead, HandlerWrite (its reads: validate, delete_check, ...), ..., HandlerSearch, the searches and repository reads by action, and HandlerTest, the checks and the test results by action; no create, update, delete, activate, lock or unlock',
  'the runs: HandlerRun (a class or a report run, a profiler trace scheduled, ABAP Unit and ATC runs)',
  COMPACT_DEBUG_LINE,
  COMPACT_DEBUG_BATCH_LINE,
  ...leftoverLine(
    transport,
    "the leftover SAP sessions of an ended process: HandlerSession (action 'leftover_list', 'leftover_logoff') — listed and logged off",
  ),
  'background runs of the long reads and HandlerRun run: read, list, cancel or discard',
  COMPACT_SCRIPT_RUNS_LINE,
  COMPACT_BATCH_LINE,
  COMPACT_DATA_LINE,
  ...longSessionLine(transport, COMPACT_LONG_SESSION_LINE),
];

/**
 * The compact tool set of `mcp-abap-adt-compact` and `-compact-http` with
 * `--set rw`, composed of the two halves' entry builders: both halves in
 * one group, the debugger tool, the background-run tools beside the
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
    groups: (context, transport, served) => [
      new CompactHandlersGroup(context, [
        halves.readOnly,
        // The data tool, opt-in.
        ...(served.dataTools ? [halves.data] : []),
        halves.modify,
      ]),
      new CompactDebugHandlersGroup(context),
      // abapGit, always listed; served where the system's discovery lists it, decided at call time.
      new CompactAbapGitHandlersGroup(context),
      // HandlerScript: the script runs, served where the host gave an owner
      // of them, and the background runs of the run tools and long reads.
      new CompactScriptHandlersGroup(context),
      new CompactBatchHandlersGroup(context),
      // HandlerSession: the leftover sessions on stdio, the long session on
      // Streamable HTTP (spec R6).
      compactSessionGroup(context, transport),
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
      // The data tool, opt-in; the runs (HandlerRun) beside the reads.
      [
        half.readOnly,
        ...(served.dataTools ? [half.data] : []),
        ...(half.run === undefined ? [] : [half.run]),
      ],
      'CompactReadOnlyHandlers',
    ),
    // abapGit's reads, always listed; served where the system's discovery lists it, decided at call time.
    new CompactAbapGitHandlersGroup(context, 'reads'),
    // HandlerScript: the script runs, and the background runs of the long
    // reads and of HandlerRun run.
    new CompactScriptHandlersGroup(context),
    new CompactBatchHandlersGroup(context),
    // HandlerSession: the leftover sessions on stdio, the long session on
    // Streamable HTTP (spec R6).
    compactSessionGroup(context, transport),
  ];
}

/**
 * The compact tool set of `mcp-abap-adt-compact` and `-compact-http` with
 * `--set ro`: the reads
 * (`compactReadOnlyEntries` of `@mcp-abap-adt/compact-readonly-entries`); on
 * stdio the leftover-session list and logoff; the background runs of its long reads;
 * the compact debugger and the runs (`compactRunEntries`). None of it changes
 * a development object.
 */
export function compactReadOnlyToolSetOf(half: CompactReadOnlyHalf): ToolSet {
  const modify = half.modify;
  return {
    kind: 'compact-ro',
    backgroundRuns: true,
    scriptRuns: true,
    temporaryObjectGroups: (context, _transport, served) => [
      ...(modify === undefined || served.temporaryObjects !== true
        ? []
        : temporaryObjectGroupsOf(
            [
              // Both halves: HandlerWrite's writes joined to its reads,
              // so a script's map keeps the reads the set serves.
              new CompactHandlersGroup(
                context,
                [half.readOnly, modify],
                'CompactTemporaryObjectHandlers',
              ),
            ],
            TEMPORARY_OBJECT_TOOLS.compact,
          )),
      // Every action of HandlerAbapGit, its reads with them, as for HandlerWrite.
      ...(served.temporaryLinks === true
        ? temporaryObjectGroupsOf(
            [new CompactAbapGitHandlersGroup(context)],
            TEMPORARY_LINK_TOOLS.compact,
          )
        : []),
    ],
    groups: (context, transport, served) => [
      // The reads, and what runs code and changes no development object.
      ...compactReadGroups(half, context, transport, served),
      new CompactDebugHandlersGroup(context),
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
    // A tool both halves serve (HandlerTest's unit-test run beside its
    // reads, HandlerWrite's writes beside its reads) is no read as a whole:
    // its package and request arguments are checked.
    ...COMPACT_READ_ONLY_TOOL_NAMES.filter(
      (name) => !COMPACT_MODIFY_TOOL_NAMES.includes(name),
    ),
    // The list alone: a logoff ends a session, so it is no read.
    ...namesIn([new LeftoverSessionListHandlersGroup(context)]),
    ...(['stdio', 'http'] as const).flatMap((transport) => [
      ...namesIn(coreReadGroups(context, transport, served)),
      // Compact's HandlerSession never by its name (T24 M-a): the set is
      // keyed by name across transports, so http's open/close would carry
      // stdio's leftover_logoff with them; each call is judged by its
      // action (`readsByAction`).
      ...[
        ...namesIn(compactReadGroups(compactReads, context, transport, served)),
      ].filter((name) => name !== HANDLER_WRITE && name !== HANDLER_SESSION),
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
 * `guideTools`, the guide tools it adds from its providers, and
 * `profileSwitch`, `UseProfile`, which it serves beside every profile but
 * `full` unless a list takes it away.
 * `options`: what the model is shown of the set, handed to `registryOf`; its
 * ceiling is named on the start line. `systemType`: the stated one; an entry
 * only another system serves matches nothing here.
 */
export function restrictedStart(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  restrictions: AccessRestrictions = { deniedActions: [], lists: {} },
  resourceTools = false,
  options?: ToolAccessOptions,
  guideTools = false,
  systemType?: string | undefined,
  profileSwitch = false,
): RestrictedStart {
  const access = toolAccess(restrictions.deniedActions, restrictions, options);
  const groups = [
    ...toolSet.groups(noConnectionContext(), transport, served),
    ...(resourceTools
      ? [resourceHandlersGroupOf(familyOf(toolSet), noConnectionContext())]
      : []),
  ];
  const tree =
    restrictions.lists.allowedPackages?.some(
      (entry) => entry.kind === 'subtree',
    ) === true;
  const environment = statedEnvironment(systemType);
  const nothing = access.unmatched(groups, environment);
  // The tools the server adds itself, outside the set's groups, as it
  // serves them: the launchers serve the resource tools exactly where script
  // runs have an owner, so FindScript goes with them (compact's
  // HandlerScript find), the other guide tools with the guides.
  const compact = familyOf(toolSet) === 'compact';
  const added = [
    ...findersServed(
      {
        resourceTools,
        guideTools,
        scriptRuns: resourceTools,
      },
      familyOf(toolSet),
    ),
    // Compact's switch is HandlerHelp's use_profile, served with the
    // switch where the guides are not.
    ...(profileSwitch
      ? compact
        ? guideTools
          ? []
          : [HANDLER_HELP]
        : [USE_PROFILE]
      : []),
  ];
  const unmatched = {
    allowed: namingNoneOf(
      added,
      nothing.allowed,
      restrictions.allowedActions ?? [],
    ),
    denied: namingNoneOf(added, nothing.denied, restrictions.deniedActions),
    scriptOnly: namingNoneOf(
      added,
      nothing.scriptOnly,
      restrictions.scriptOnlyActions ?? [],
    ),
  };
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
      closedForEveryone: access.closedForEveryone(groups, environment),
      closedActions: access.closedActionsForEveryone(groups, environment),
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

/**
 * The guide tools served beside a set of `family`: FindScript with the
 * script runs, the others with the guides — on compact `HandlerHelp`, which
 * holds them, and `HandlerScript` `find` (spec §7), served with the script
 * runs.
 */
function findersServed(
  beside: ServedBeside,
  family: BinaryFamily,
): readonly string[] {
  const finders = family === 'compact' ? [HANDLER_HELP] : GUIDE_TOOL_NAMES;
  return finders.filter((name) =>
    name === FIND_SCRIPT ? beside.scriptRuns : beside.guideTools,
  );
}

/** The entries of `texts` (of `list`) that name none of `tools` either. */
function namingNoneOf(
  tools: readonly string[],
  texts: readonly string[],
  list: DeniedActions,
): readonly string[] {
  const naming = new Set(
    list
      .filter(
        (entry) =>
          // HandlerHelp's actions are values of a tool the server adds.
          (entry.value === undefined ||
            (entry.tool === HANDLER_HELP &&
              !entry.toolIsPrefix &&
              isHelpAction(entry.value))) &&
          tools.some((name) => namesText(entry.tool, entry.toolIsPrefix, name)),
      )
      .map((entry) => entry.text),
  );
  return texts.filter((text) => !naming.has(text));
}

/** What the two families (core and compact) know by name: the judge of an action list's entries. */
export interface FamilyNames {
  /** The family of this binary. */
  readonly family: BinaryFamily;
  /** The entries of `list` that name no tool, value or code of this binary's family. */
  unmatched(list: DeniedActions): readonly string[];
  /**
   * The entries of `list` that name none in either family: one list may
   * serve all four binaries. `formerNames`: whether the 23.x
   * `HandlerUnlock` is read as the action it became, as a released deny or
   * script-only list reads it.
   */
  unmatchedInBoth(
    list: DeniedActions,
    formerNames?: 'formerNames' | undefined,
  ): readonly string[];
}

/**
 * Everything a binary of the family `tools` is can serve under any start —
 * either set, both transports (or `transport` alone), the data tools on,
 * every system kind — and the tools a server adds beside its set
 * (resources, guides, `UseProfile`).
 */
function servableNames(
  tools: ToolSets,
  transport?: ServedTransport | undefined,
): readonly string[] {
  const compact = familyOf(tools.rw) === 'compact';
  const context = noConnectionContext();
  const transports: readonly ServedTransport[] =
    transport === undefined ? ['stdio', 'http'] : [transport];
  return [
    ...toolNamesOf([
      ...transports.flatMap((transport) =>
        [tools.ro, tools.rw].flatMap((set) =>
          set.groups(context, transport, { dataTools: true }),
        ),
      ),
      resourceHandlersGroupOf(familyOf(tools.rw), context),
    ]),
    ...(compact
      ? [
          ...new Set([
            ...COMPACT_READ_ONLY_TOOL_NAMES,
            ...COMPACT_MODIFY_TOOL_NAMES,
          ]),
        ]
      : []),
    // Compact's guides and switch are HandlerHelp's, its script search
    // HandlerScript's find (spec §7).
    ...(compact ? [HANDLER_HELP] : [...GUIDE_TOOL_NAMES, USE_PROFILE]),
  ];
}

/** A tool a binary of a family can serve, with its definition where the family builds one. */
export interface ServableTool {
  readonly name: string;
  /** Its definition's description; absent for a name the family holds as a constant alone. */
  readonly description?: string;
  /** Its definition's own read-only mark (`readOnlyHint: true`). */
  readonly readOnlyHint?: true;
  /** For a name with no definition: whether it is of the compact modify half. */
  readonly modifyHalf?: true;
  /** Its definition's systems (`available_in`), where it is not served on every one. */
  readonly availableIn?: readonly SapEnvironment[];
  /**
   * The members its definitions serve, those of every transport listed
   * (compact's HandlerSession serves its transport's actions); absent where
   * a definition states none.
   */
  readonly members?: readonly string[];
}

/**
 * Every tool `servableNames` names for the family `tools` is, each once, in
 * the order the sets list them, with its definition where one is built:
 * what the config file's action catalogue lists (`--init-conf`) — those a
 * binary of `transport` serves, where it is given, else those of either.
 */
export function servableTools(
  tools: ToolSets,
  transport?: ServedTransport | undefined,
): readonly ServableTool[] {
  const context = noConnectionContext();
  const transports: readonly ServedTransport[] =
    transport === undefined ? ['stdio', 'http'] : [transport];
  const groups = [
    ...transports.flatMap((transport) =>
      [tools.ro, tools.rw].flatMap((set) =>
        set.groups(context, transport, { dataTools: true }),
      ),
    ),
    resourceHandlersGroupOf(familyOf(tools.rw), context),
  ];
  const listed = new Map<string, ServableTool>();
  for (const group of groups) {
    for (const entry of group.getHandlers()) {
      const definition = entry.toolDefinition;
      const seen = listed.get(definition.name);
      if (seen !== undefined) {
        const more = definition.members;
        if (seen.members !== undefined && more !== undefined) {
          listed.set(definition.name, {
            ...seen,
            members: [
              ...seen.members,
              ...more.filter((member) => !seen.members?.includes(member)),
            ],
          });
        }
        continue;
      }
      listed.set(definition.name, {
        name: definition.name,
        description: definition.description,
        ...(definition.readOnlyHint === true
          ? { readOnlyHint: true as const }
          : {}),
        ...(definition.available_in === undefined
          ? {}
          : { availableIn: definition.available_in }),
        ...(definition.members === undefined
          ? {}
          : { members: definition.members }),
      });
    }
  }
  for (const name of servableNames(tools, transport)) {
    if (listed.has(name)) continue;
    listed.set(name, {
      name,
      ...(COMPACT_MODIFY_TOOL_NAMES.includes(name)
        ? { modifyHalf: true as const }
        : {}),
    });
  }
  return [...listed.values()];
}

/** One line of the config file's action catalogue: an entry an action list takes, and what it is. */
export interface CatalogueEntry {
  /** The entry as a list states it: `GetClass`, `HandlerWrite.delete.CLASS`. */
  readonly text: string;
  /** Whether its tool changes the ABAP system: a value takes its tool's mark. */
  readonly writes: boolean;
  /** What it is, in a few words: the tool's purpose sentence, or the value's tool and kind. */
  readonly words: string;
  /** A tool whose list entries may also name a value by its ADT code (HandlerWrite's activate). */
  readonly takesAdtCode?: true;
}

/** A description's purpose sentence: the assembled one, else its first sentence without its tag. */
function purposeOf(description: string): string {
  const purpose = partsOfDescription(description)?.purpose.text;
  if (purpose !== undefined) return purpose;
  let text = description;
  if (text.startsWith('[')) {
    const close = text.indexOf('] ');
    if (close !== -1) text = text.slice(close + 2);
  }
  const end = text.indexOf('. ');
  return end === -1 ? text : text.slice(0, end + 1);
}

/** A tool's systems as the catalogue says them: ` (cloud only)`, nothing where it is served on every one. */
function onlyOn(availableIn: readonly SapEnvironment[] | undefined): string {
  if (availableIn === undefined) return '';
  const every: readonly SapEnvironment[] = ['onprem', 'cloud', 'legacy'];
  if (every.every((system) => availableIn.includes(system))) return '';
  return ` (${availableIn.join(' and ')} only)`;
}

/** The values of a narrowed tool on both variants, each with the one it is on where it is on one alone. */
function valuesOnBoth(
  values: (variant: ProjectionVariant) => readonly string[],
): readonly { readonly value: string; readonly only?: ProjectionVariant }[] {
  const onprem = values('onprem');
  const cloud = values('cloud');
  return [
    ...onprem.map((value) =>
      cloud.includes(value) ? { value } : { value, only: 'onprem' as const },
    ),
    ...cloud
      .filter((value) => !onprem.includes(value))
      .map((value) => ({ value, only: 'cloud' as const })),
  ];
}

/**
 * The action catalogue of the family `tools` is (owner, 2026-12-22): every
 * tool it can serve (`servableTools`), in order, each followed by its values
 * and actions where an action list narrows it (`NARROWINGS`) — the names
 * the action-list check accepts for this family. A tool writes where its
 * definition is neither tagged `[read-only]` nor marked `readOnlyHint`; a
 * name with no definition writes where it is of the compact modify half.
 * HandlerWrite writes, its read actions (`isWriteRead`) aside.
 */
export function actionCatalogue(
  tools: ToolSets,
  transport?: ServedTransport | undefined,
): readonly CatalogueEntry[] {
  return servableTools(tools, transport).flatMap((tool) => {
    // HandlerWrite's halves are one tool: it writes, its reads aside (by
    // action, below), whichever half's definition is read.
    const writes =
      tool.name === HANDLER_WRITE ||
      (tool.description === undefined
        ? tool.modifyHalf === true
        : tool.readOnlyHint !== true &&
          !opensWithTag(tool.description, 'read-only'));
    const head: CatalogueEntry = {
      text: tool.name,
      writes,
      words: `${
        tool.description === undefined ? tool.name : purposeOf(tool.description)
      }${onlyOn(tool.availableIn)}`,
    };
    const narrowing = NARROWINGS.get(tool.name);
    if (narrowing === undefined) return [head];
    const byCode =
      narrowing.codes !== undefined || narrowing.codeOf !== undefined;
    // A tool whose values are its launch's (`servedBy`) lists those served.
    const served = narrowing.servedBy?.(tool);
    const offered = (value: string) =>
      served === undefined || served.includes(value);
    const values = valuesOnBoth((variant) =>
      narrowing.values(variant).filter(offered),
    ).map(
      ({ value, only }): CatalogueEntry => ({
        text: `${tool.name}.${value}`,
        writes,
        words: `${tool.name} for ${value}${only === undefined ? '' : ` (${only} only)`}`,
      }),
    );
    const actions = (narrowing.actions ?? [])
      .filter(
        (action) =>
          offered(action) &&
          !values.some((each) => each.text === `${tool.name}.${action}`),
      )
      .map(
        (action): CatalogueEntry => ({
          text: `${tool.name}.${action}`,
          writes:
            writes &&
            !(
              tool.name === HANDLER_WRITE &&
              isWriteAction(action) &&
              isWriteRead(action)
            ),
          words: `${tool.name}, action ${action}`,
        }),
      );
    return [
      byCode ? { ...head, takesAdtCode: true as const } : head,
      ...values,
      ...actions,
    ];
  });
}

/** The compact sets without the halves their packages build: for their names, which lib holds as constants. */
const compactNameSets = (): ToolSets =>
  compactToolSetsOf({
    readOnly: () => [],
    data: () => [],
    modify: () => [],
    run: () => [],
  });

/**
 * The core tools a server adds beside its set — the resource tools, the
 * guide tools, `FindScript` and `UseProfile` — which compact serves as
 * actions of its groups (HandlerResource, HandlerHelp, HandlerScript find).
 */
function coreNamesCompactReplaced(): readonly string[] {
  return [
    ...toolNamesOf([resourceHandlersGroupOf('core', noConnectionContext())]),
    ...GUIDE_TOOL_NAMES,
    USE_PROFILE,
  ];
}

/**
 * The names of the family `tools` is, and of both families. A tool only this
 * start leaves out is one of them. The compact halves' names come from
 * constants: lib does not import the packages that build them.
 */
export function familyNames(tools: ToolSets): FamilyNames {
  const own = servableNames(tools);
  const compact = familyOf(tools.rw) === 'compact';
  // On compact, the core tools it serves as group actions name nothing:
  // they were compact's own names before the regroup, and no alias reads
  // them (spec §7, G4), so a list naming one stops the start.
  const replaced = compact ? coreNamesCompactReplaced() : [];
  const both = [
    ...new Set([
      ...own,
      ...servableNames(coreToolSets).filter((name) => !replaced.includes(name)),
      ...servableNames(compactNameSets()),
    ]),
  ];
  return {
    family: familyOf(tools.rw),
    unmatched: (list) => unmatchedAsNamed(own, list),
    unmatchedInBoth: (list, formerNames) =>
      formerNames === undefined
        ? unmatchedAsNamed(both, list)
        : unmatchedAmong(both, list),
  };
}

/** The names shipped profiles have, on both families: no other profile may take one. */
export const SHIPPED_PROFILES: readonly string[] = [
  TINY_PROFILE,
  FULL_PROFILE,
  ...SHIPPED_PROFILE_NAMES,
];

/** What a host adds to what its servers judge own documents by; each is none when not given. */
export interface HostRules {
  /** The profiles the host configured itself, by name. */
  readonly configured?: readonly string[] | undefined;
  /** Whether a URI is a page of the shipped guides ({@link PromptRules}). */
  readonly isShippedGuide?: PromptRules['isShippedGuide'] | undefined;
}

/**
 * What a server of the family `tools` is judges an own profile and an own
 * prompt by. The family's names are gathered at the first judgement. The
 * names of the shipped profiles and prompts of both families are taken
 * whatever the host serves: a server of either family may read the store.
 */
export function profileRulesOf(
  tools: ToolSets,
  { configured = [], isShippedGuide = () => false }: HostRules = {},
): ProfileRules {
  let names: FamilyNames | undefined;
  return {
    family: familyOf(tools.rw),
    unmatched: (list) => {
      names ??= familyNames(tools);
      return names.unmatched(list);
    },
    taken: new Map([
      ...configured.map(
        (name) => [name, 'a profile of the config file'] as const,
      ),
      ...SHIPPED_PROFILES.map((name) => [name, 'a shipped profile'] as const),
    ]),
    prompts: {
      takenBy: (name) =>
        name === CHOOSE_PROFILE ||
        OPERATION_PROMPT_NAMES.includes(name) ||
        SHIPPED_PROMPT_NAMES.includes(name)
          ? 'a prompt of the server'
          : undefined,
      shipped: new Set([TINY_PROFILE, ...SHIPPED_PROFILE_NAMES]),
      configured: new Set(configured),
      isShippedGuide,
    },
  };
}

/** The rules of a server whose host gives none: its family's own. */
export function defaultProfileRules(family: BinaryFamily): ProfileRules {
  return profileRulesOf(
    family === 'compact' ? compactNameSets() : coreToolSets,
  );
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
        ? [resourceHandlersGroupOf(familyOf(toolSet), noConnectionContext())]
        : []),
    ].flatMap((group) =>
      group.getHandlers().map((entry) => entry.toolDefinition.name),
    ),
    ...findersServed(beside, familyOf(toolSet)),
  ]);
  return (
    [...names]
      // Compact's HandlerScript keeps its background actions without an owner
      // of script runs (every launcher keeps background runs).
      .filter(
        (name) =>
          beside.scriptRuns ||
          name === HANDLER_SCRIPT ||
          !isScriptRunTool(name),
      )
      .flatMap((name) => {
        if (!kept.may('model', name)) return [];
        if (!listed.may('model', name)) {
          return named(name) || named(accessBaseOf(name) ?? name) ? [name] : [];
        }
        // A value the lists close on a tool kept whole (compact's
        // HandlerHelp.find_guide): kept too, by its entry.
        return entries.flatMap((entry) =>
          entry.value !== undefined &&
          !entry.valueIsPrefix &&
          !entry.toolIsPrefix &&
          entry.tool === name &&
          kept.may('model', name, entry.value) &&
          !listed.may('model', name, entry.value)
            ? [`${name}.${entry.value}`]
            : [],
        );
      })
      .sort()
  );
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
 * The provider view of `toolSet` on `transport` under `restrictions` and
 * `profile`; with neither, before any restriction or profile: what the set
 * serves the model and a script (`scriptEligible`, where script runs are
 * served), each tool with its schema on the stated system kind, and the host's run bounds.
 * What a launcher derives the shipped tool profiles from (the guides'
 * `shippedProfiles`) before it builds its registry; the guide tools, which
 * a server adds from its providers, are not in it.
 */
export function setProviderView(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  host: SetViewHost,
  restrictions: AccessRestrictions = { deniedActions: [], lists: {} },
  profile?: ToolAccessOptions,
): ProviderView {
  const access = toolAccess(restrictions.deniedActions, restrictions, profile);
  const systemKind = statedSystemKind(host.systemType);
  const groups = [
    ...toolSet.groups(noConnectionContext(), transport, served),
    ...(host.resourceTools
      ? [resourceHandlersGroupOf(familyOf(toolSet), noConnectionContext())]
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
  const runs = [...model, ...script].some((entry) => {
    const tool = asViewTool(entry);
    return servesScriptRun(tool.name, (action) => offersValue(tool, action));
  });
  return providerViewOf({
    setKind: familyOf(toolSet),
    registered: {
      model: model.map(asViewTool),
      script: script.map(asViewTool),
    },
    may: (caller, tool, value) => access.may(caller, tool, value),
    ceiling: false,
    sessionKeys: runs ? host.sessionKeys : undefined,
    nestingDepth: runs ? host.nestingDepth : undefined,
    systemKind,
    codeRuns: statedCodeRuns(host.systemType),
    workaround: served.workaround === true,
    temporaryObjects: temporaryObjectsServed(
      served.temporaryObjects,
      host.systemType,
    ),
  });
}

/** What a host serves the model beside the set's own groups. */
export interface ServedBeside {
  readonly resourceTools: boolean;
  readonly guideTools: boolean;
  /** Whether script runs are served: without an owner of them no run tool is listed. */
  readonly scriptRuns: boolean;
  /** The stated system type: a tool it does not serve is not listed; not stated, none is left out. */
  readonly systemType?: string | undefined;
}

/**
 * The tools of `toolSet` on `transport`, by name (the resource tools with
 * `resourceTools`, the guide tools with `guideTools`, the script runs only
 * with `scriptRuns`, only what `systemType` serves) the model is served under
 * `profile` and `restrictions`.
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
  const access = toolAccess(restrictions.deniedActions, restrictions, profile);
  const groups = [
    ...toolSet.groups(noConnectionContext(), transport, served),
    ...(beside.resourceTools
      ? [resourceHandlersGroupOf(familyOf(toolSet), noConnectionContext())]
      : []),
  ];
  const environment = statedEnvironment(beside.systemType);
  const guides = findersServed(beside, familyOf(toolSet)).filter((name) =>
    access.may('model', name),
  );
  return new Set([
    ...access
      .forModel(groups)
      .flatMap((group) => group.getHandlers())
      // Compact's HandlerScript by the actions the owners serve: its
      // background ones always (every launcher keeps background runs).
      .flatMap((given) => {
        const entry = servedScriptActions(given, {
          scriptRuns: beside.scriptRuns,
          backgroundRuns: true,
        });
        return entry === undefined ? [] : [entry];
      })
      .filter((entry) => listedTool(entry.toolDefinition, environment).listed)
      .map((entry) => entry.toolDefinition.name)
      .filter(
        (name) =>
          beside.scriptRuns ||
          name === HANDLER_SCRIPT ||
          !isScriptRunTool(name),
      ),
    ...guides,
  ]);
}

/**
 * Whether a launch serving `toolSet` on `transport` offers `value` of the
 * tool `tool` under no profile (HandlerWrite's `lock`: the read-only half
 * serves the tool without it).
 */
export function launchOffers(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  beside: ServedBeside,
  tool: string,
  value: string,
  restrictions: AccessRestrictions = { deniedActions: [], lists: {} },
): boolean {
  const access = toolAccess(restrictions.deniedActions, restrictions, {});
  const systemKind = statedSystemKind(beside.systemType);
  return access
    .forModel(toolSet.groups(noConnectionContext(), transport, served))
    .flatMap((group) => group.getHandlers())
    .some(
      ({ toolDefinition }) =>
        toolDefinition.name === tool &&
        offersValue(
          viewToolOf(
            toolDefinition.name,
            toolDefinition.description,
            schemaOn(toolDefinition, systemKind),
            {},
          ),
          value,
        ),
    );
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

/** Why a profile with `entries` leaves no tool on a launch that serves `servedNames`. */
export function nothingServedWords(
  entries: ToolProfile['allowed'],
  servedNames: ReadonlySet<string>,
  servesLock: boolean,
): string {
  // A lock is listed only where its unlock is allowed too, so one named
  // alone serves nothing although its tool, and the lock, are here.
  const locksAlone = (entry: ToolProfile['allowed'][number]) =>
    entry.text === 'HandlerWrite.lock' &&
    servedNames.has(entry.tool) &&
    servesLock;
  const others = entries.filter(
    (entry) =>
      entry.text !== USE_PROFILE &&
      entry.text !== `${HANDLER_HELP}.use_profile` &&
      !locksAlone(entry),
  );
  const reasons = [
    ...(others.length === 0
      ? []
      : [
          `this launch does not serve ${others.map((entry) => entry.text).join(', ')}`,
        ]),
    ...(entries.some(locksAlone)
      ? ['HandlerWrite.lock is served only together with HandlerWrite.unlock']
      : []),
  ];
  return ['it leaves this tool set no tool', reasons.join('; ')]
    .filter((words) => words !== '')
    .join(': ');
}

/** The options a start or a switch serves the stored `profile` under. */
export function storedProfileOptions({
  profile: { name, purpose, allow },
}: PlacedProfile): ToolAccessOptions {
  return {
    profile: {
      ...toolProfileOf(name, { allow }, `tool profile ${name}`),
      ...(purpose === undefined ? {} : { purpose }),
    },
  };
}

/** What `options` show, as one string: equal for two that show the same. */
const shownBy = ({ profile }: ToolAccessOptions): string =>
  JSON.stringify(profile?.allowed.map((entry) => entry.text) ?? []);

/** The own profiles kept as resources, as a switch reads them. */
export interface StoredProfiles {
  readonly store: IResourceStore;
  /** What they are judged by at each switch. */
  readonly rules: ProfileRules;
}

/** `store` as a switch reads it: its own failure is the server's refusal, its reason never stated. */
function refusingSource(store: IResourceStore): ProfileSource {
  const asked = async <T>(read: () => Promise<T>): Promise<T> => {
    try {
      return await read();
    } catch {
      throw new ServerRefusal('resource_store_unavailable');
    }
  };
  return {
    list: (key) => asked(() => store.list(key)),
    read: (key, uri) => asked(() => store.read(key, uri)),
  };
}

/**
 * Whether a list takes the switch from the model: the deny list or the
 * script-only one. Core's `UseProfile` by its name or a prefix of it;
 * compact's `HandlerHelp` whole or its `use_profile` (a core name is no
 * compact one: G4, no alias). `*` alone names every tool and leaves it, as it
 * leaves the tools of `tiny`; an allow list never takes it.
 */
const switchDenied = (
  family: BinaryFamily,
  restrictions: AccessRestrictions,
): boolean =>
  [
    ...restrictions.deniedActions,
    ...(restrictions.scriptOnlyActions ?? []),
  ].some((entry) =>
    family === 'compact'
      ? entry.tool === HANDLER_HELP &&
        !entry.toolIsPrefix &&
        (entry.value === undefined || entry.value === 'use_profile')
      : entry.value === undefined &&
        entry.tool !== '' &&
        namesText(entry.tool, entry.toolIsPrefix, USE_PROFILE),
  );

/**
 * `UseProfile`'s switch for a launcher serving `toolSet` on `transport`
 * under `restrictions`; `start` (the start's profile and its options) is
 * only where the model starts (owner, 2026-12-16): the bound is what the set
 * serves the model under the restrictions alone (a `-ro` set kept), never
 * the start profile, so a model started small switches up to any profile the
 * restrictions allow. The set is `toolSet` whatever the profile: no switch
 * changes it. A profile of `profiles` — each the options a start with it is
 * served under — is offered where the restrictions leave it a tool
 * (`profileTools`; `tiny` keeps its own whatever they say); the start's
 * own is always offered, so the model can switch back. Its groups and access
 * decision are those of a start with it under the same restrictions, so a
 * switch never reaches past them. `listed`: each profile's prompts
 * (`undefined`: all the providers offer), and of a profile of `profiles` its
 * one-line purpose and whether the server ships it.
 *
 * `stored`: the own profiles kept as resources, read from the store at each
 * question (`storedOwn`), after the others: a faulty one, and one that has
 * no tool here, is not listed, and refused where it is named.
 *
 * `undefined` where the restrictions deny `UseProfile` itself, or leave it to
 * scripts, which never reach it: the start's profile then stays.
 */
export function profileSwitchOf(
  toolSet: ToolSet,
  transport: ServedTransport,
  served: ServedTools,
  beside: ServedBeside,
  restrictions: AccessRestrictions,
  start:
    | { readonly name: string; readonly options: ToolAccessOptions }
    | undefined,
  profiles: ReadonlyMap<string, ToolAccessOptions>,
  listed: {
    readonly prompts: (name: string) => ReadonlySet<string> | undefined;
    readonly purpose: (name: string) => string | undefined;
    readonly shipped: (name: string) => boolean;
  },
  stored?: StoredProfiles | undefined,
): ToolProfileSwitch | undefined {
  if (switchDenied(familyOf(toolSet), restrictions)) return undefined;
  const toolsOf = (options: ToolAccessOptions) =>
    profileTools(toolSet, transport, served, beside, options, restrictions);
  const targetOf = (
    name: string,
    options: ToolAccessOptions,
    purpose: string | undefined,
  ): SwitchTarget => {
    const registry = registryOf(
      toolSet,
      transport,
      served,
      restrictions.deniedActions,
      restrictions,
      options,
    );
    return {
      name,
      ...(purpose === undefined ? {} : { purpose }),
      shows: shownBy(options),
      profile: {
        groups: registry.getHandlerGroups(),
        filterImplicit: (implicit) =>
          registry.filterImplicitGroups?.(implicit) ?? implicit,
        may: registry.accessMay(),
        ceiling: registry.hasModelCeiling(),
        prompts: listed.prompts(name),
      },
    };
  };
  const fixed = new Map<string, SwitchTarget>();
  const systemKind = statedSystemKind(beside.systemType);
  /** The set's tools each of them leaves the model, with their narrowed schemas. */
  const serving = new Map<string, ReadonlyMap<string, ViewTool>>();
  for (const [name, options] of profiles) {
    const tools = toolsOf(options);
    if (tools.size === 0 && name !== start?.name) continue;
    const target = targetOf(name, options, listed.purpose(name));
    fixed.set(name, target);
    serving.set(
      name,
      new Map(
        [
          ...target.profile.groups,
          // The server adds them itself, through the same decision.
          ...target.profile.filterImplicit(
            beside.resourceTools
              ? [
                  resourceHandlersGroupOf(
                    familyOf(toolSet),
                    noConnectionContext(),
                  ),
                ]
              : [],
          ),
        ]
          .flatMap((group) => group.getHandlers())
          .filter(({ toolDefinition }) => tools.has(toolDefinition.name))
          .map(({ toolDefinition }) => [
            toolDefinition.name,
            viewToolOf(
              toolDefinition.name,
              toolDefinition.description,
              schemaOn(toolDefinition, systemKind),
              {},
            ),
          ]),
      ),
    );
  }
  const source =
    stored === undefined ? undefined : refusingSource(stored.store);
  const reached = async (key: SessionKey | undefined) =>
    stored === undefined || source === undefined
      ? { profiles: [], faulty: [] }
      : storedOwn(source, key, stored.rules);
  return {
    initial:
      start === undefined
        ? undefined
        : { name: start.name, shows: shownBy(start.options) },
    fixed: [...fixed.keys()],
    takesStored: stored !== undefined,
    listsPrompts: [...fixed.values()].some(
      ({ profile }) => profile.prompts?.size !== 0,
    ),
    offered: async (key) => [
      ...[...fixed.values()].map(({ name, purpose }) => ({
        name,
        purpose,
        origin: listed.shipped(name)
          ? ('shipped' as const)
          : ('configured' as const),
      })),
      ...(await reached(key)).profiles
        .filter((each) => toolsOf(storedProfileOptions(each)).size > 0)
        .map(({ profile: { name, purpose } }) => ({
          name,
          purpose,
          origin: 'stored' as const,
        })),
    ],
    target: async (key, name) => {
      const known = fixed.get(name);
      if (known !== undefined) return known;
      const { profiles: usable, faulty } = await reached(key);
      const found = usable.find((each) => each.profile.name === name);
      if (found === undefined) {
        const fault = faulty.find((each) => each.name === name);
        return fault === undefined
          ? undefined
          : { refusal: faultyProfileWords(fault) };
      }
      const options = storedProfileOptions(found);
      if (toolsOf(options).size === 0) {
        const { allowed = [] } = options.profile ?? {};
        const reason = nothingServedWords(
          allowed,
          toolsOf({}),
          launchOffers(
            toolSet,
            transport,
            served,
            beside,
            'HandlerWrite',
            'lock',
            restrictions,
          ),
        );
        return { refusal: `Tool profile "${name}": ${reason}` };
      }
      return targetOf(name, options, found.profile.purpose);
    },
    serves: (profile, tool, value) => {
      const listing = serving.get(profile)?.get(tool);
      return (
        listing !== undefined &&
        (value === undefined || offersValue(listing, value))
      );
    },
  };
}
