import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type * as z from 'zod';
import type { HandlerContext } from '../../handlers/interfaces.js';
import { isCompactGroupTool } from '../compact/groupTools';
import { systemKindOf } from '../connectionFactory.js';
import { type OutOfFlowContext, outOfFlowHandler } from '../debugger/access.js';
import type { OwnConnectionToolName } from '../debugger/ownConnectionTools.js';
import type { ToolListing } from '../detail/toolListing.js';
import type { ScriptRunOwner } from '../scriptRuns/owner.js';
import type { IScriptTools } from '../scriptRuns/scriptTools.js';
import type { StructuredContentOptions } from '../structuredAnswers/registration';
import type { AbapSystemKind } from '../systemKind.js';
import type { ToolResultLike } from '../toolResult';

// Re-export HandlerContext for consumers
export type { HandlerContext };

/**
 * Tool definition structure
 */
/**
 * SAP environment types for tool availability filtering.
 * - 'cloud'  — BTP ABAP Environment, whatever the credential
 * - 'onprem' — Modern on-premise (BASIS >= 7.50)
 * - 'legacy' — Legacy on-premise (BASIS < 7.50). Accepted by the type and
 *   declared by no tool: that support is parked on `parked/legacy-support`
 *   until it can be tried against a live legacy system.
 */
export type SapEnvironment = 'cloud' | 'onprem' | 'legacy';

export interface ToolDefinition<S extends z.ZodObject = z.ZodObject> {
  name: string;
  description: string;
  /** The tool's arguments: their type and the one check of a call's arguments. */
  inputSchema: S;
  outputSchema?: z.ZodObject;
  /**
   * SAP environments where this tool is available.
   * If omitted, the tool is available in all environments.
   */
  available_in?: readonly SapEnvironment[];
  /**
   * What the tool states on each variant, where an argument's values (an
   * enum, a description listing them) are projected from the variant's ADT
   * type table (`adtProjections.ts`): the server registers the declared
   * variant's (`servedDefinition`). The definition's own `description` and
   * `inputSchema` are the on-premise one's, served when no variant is
   * declared.
   */
  variants?: { readonly [V in AbapSystemKind]: VariantToolDefinition<S> };
  /**
   * The members it offers where no variant is stated, or on every variant
   * when it has no variants — the values a deny entry narrows (its
   * `object_type`, `target_type`, `action` or `operation`; HandlerWrite lock's
   * `action` beside its `object_type`; HandlerGetData's modes `sql` and
   * `table`): set only on a definition an access list narrowed, so its
   * search texts name only the members left.
   */
  members?: readonly string[];
  /**
   * What its terse answer writes when that answer is a listing: the head
   * lines and the lists, one listing per mode where an argument selects it.
   * Library metadata: no server lists it.
   */
  listing?: ToolListing;
  /**
   * Registered with `annotations: { readOnlyHint: true }` where no
   * read-only-hint list is configured, whatever the description's tag
   * (`readOnlyHintOf`): set only where the hint is true on the ABAP system —
   * the run tools of the read-only sets, whose scripts reach only read tools.
   */
  readOnlyHint?: true;
}

/** A tool's description and input schema on one variant. */
export interface VariantToolDefinition<S extends z.ZodObject = z.ZodObject> {
  readonly description: string;
  readonly inputSchema: S;
  readonly outputSchema?: z.ZodObject;
  /**
   * The members it offers there — the values of its `object_type`,
   * `target_type`, `action` or `operation` (HandlerWrite lock: its object types
   * and its actions): its search texts name only these.
   */
  readonly members?: readonly string[];
  /** Whether a narrowed dispatching tool still offers an action on a member. */
  readonly allowsMemberAction?: (member: string, action: string) => boolean;
}

/** A tool call's arguments as they reach the server, before its own schema reads them. */
export type ToolArgs = Readonly<Record<string, unknown>>;

/**
 * A value read out of a tool's arguments and not yet checked — a member, a
 * nested object's member, a list's element: tool-argument input until its
 * reader checks it (`docs/development/CODE_GATES.md`). Where a tool's schema describes
 * the field, its reader takes the schema's output type instead.
 */
export type ToolArgValue = ToolArgs[string];

/**
 * Handler registration entry: the tool's definition and how one of its calls
 * runs, given the call's context and its arguments. Every registration path
 * passes the call's context at the call.
 */
export interface HandlerEntry<R extends ToolResultLike = ToolResultLike> {
  readonly toolDefinition: ToolDefinition;
  /**
   * Runs one call: the arguments parsed with the definition's schema, the
   * handler called with the call's context and their typed output; refused,
   * naming each issue, when they do not parse.
   */
  readonly call: (context: HandlerContext, args: ToolArgs) => Promise<R>;
  /**
   * The tool works on no connection of the instance: the server calls it
   * without building or connecting one first (the leftover-session tools,
   * whose resume must not log on). Its context's `connection` is absent.
   * A function decides per call, on the arguments as the SDK parsed them,
   * before any connection is taken (`HandlerBatch`: every action but `end`).
   */
  readonly connectionless?: true | ((args: ToolArgs) => boolean);
  /**
   * The call for the actions `members` a narrowing leaves, where one
   * action's answer follows another's being served (`HandlerHelp`:
   * `find_guide` names the guide pages only where `read_guide` reads them).
   * Absent: `call`, whatever is left.
   */
  readonly callServing?: (
    members: readonly string[],
  ) => (context: HandlerContext, args: ToolArgs) => Promise<R>;
  /**
   * A connectionless resource tool a script may call: its calls go under the
   * session key captured at the run's start, through the live-key port.
   */
  readonly scriptResource?: true;
  /**
   * The connectionless tool a script starts its sub-runs with (`RunScript`,
   * compact's `HandlerScript` `run`): a script may call it — the run it starts
   * is the script's sub-run, up to the owner's nesting depth.
   */
  readonly scriptRunStart?: true;
  /**
   * A debugger tool a script may call: in a script run the debug state it
   * works on is the run's own (one debugger per run, ended by the run's
   * cleanup), and the only `state_handle` its call may give is the one that
   * run's debugger answered.
   */
  readonly scriptDebugger?: true;
  /**
   * A tool of the read envelopes or of the communication batch: in a script
   * run the envelopes and the batch it works on are the run's own, let go
   * with nothing sent when the run ends.
   */
  readonly scriptBatch?: true;
  /**
   * A class writing tool the permission `--allow-temporary-objects` added
   * to a set `ro` for scripts alone: a script's call of it is admitted only
   * under the temporary objects' rule (`RunTemporaryObjects`); the model
   * never sees it.
   */
  readonly temporaryObject?: true;
  /**
   * The lock handle the call would be sent under, read from its arguments
   * as the SDK parsed them; `undefined` when it is sent under none. The
   * server refuses a handle its instance does not hold before it takes a
   * connection, so the refusal sends nothing, no logon included (#4).
   */
  readonly heldLockOf?: (args: ToolArgs) => string | undefined;
  /**
   * Whether the call takes a lock that outlives it (compact `HandlerWrite` lock's
   * lock), read from its arguments as the SDK parsed them: a script run's
   * cleanup waits for such a call in flight before its session's logoff, so
   * the lock it records is released first.
   */
  readonly takesLock?: (args: ToolArgs) => boolean;
  /**
   * The tool begins and ends the communication batch (`HandlerBatch`): a set
   * that serves it has batch mode, and only there does every other tool's
   * description carry its batch sentence.
   */
  readonly communicationBatch?: true;
  /**
   * Why a script run's dispatcher never calls the tool (spec §6.2): it is
   * bound to the MCP session, to the debugger's
   * batch (the debugger's other tools are a script's: `scriptDebugger`),
   * to the background runs, or is the model's script-run tool. Absent: the tool is
   * callable from a script (a `connectionless` entry is excluded
   * whatever this says, unless it is a resource tool, `scriptResource`,
   * starts a script's sub-runs, `scriptRunStart`, or works on the run's own
   * envelopes or batch, `scriptBatch`). **A new entry decides its script eligibility** — a
   * tool of the sets with no decision in `eligibility.test.ts`'s
   * table fails it. See `scriptEligible`.
   */
  readonly scriptExcluded?: ScriptExclusion;
  /**
   * Which calls of the tool create caller-visible state (spec §2.1): state
   * a later call comes back for — a lock answered by its `lock_handle`, a
   * debug session begun, a read envelope, a batch recording, a resource, a
   * script run. `true`: every call; else the values of the argument the
   * tool dispatches on whose calls do (`stateCreatingCalls`), or several
   * such declarations, any of which a call matches. Absent: no
   * call does — what a call acquires and releases inside itself is not
   * state. Read before anything is sent (`callCreatesState`, beside the
   * rule every call that runs in the background follows): on Streamable
   * HTTP such a call runs only inside a long session.
   */
  readonly createsState?: StateCreation;
}

/** Which calls of a tool create caller-visible state (`HandlerEntry.createsState`). */
export type StateCreation =
  | true
  | StateCreatingCalls
  | readonly StateCreatingCalls[];

/**
 * The calls of a dispatching tool (a compact tool's `action`, the compact
 * debugger's `operation`) that create state: built by `stateCreatingCalls`,
 * which checks the argument and its values against the tool's schema.
 */
export interface StateCreatingCalls {
  /** The argument the tool dispatches on. */
  readonly argument: string;
  /** Its values whose calls create state. */
  readonly values: readonly string[];
  /**
   * What a call that states no value reads as — the handler's own default
   * (`HandlerWrite` lock: `lock`); absent: such a call creates none.
   */
  readonly absent?: string | undefined;
  /**
   * Only the calls whose other argument is one of these values (the compact
   * debugger's `kind`: an operation opens the debug state on one kind
   * only); absent: whatever the call's other arguments.
   */
  readonly when?:
    | { readonly argument: string; readonly values: readonly string[] }
    | undefined;
}

/** A schema's output member without `undefined`. */
type Defined<T> = Exclude<T, undefined>;

/**
 * The arguments of schema `S` a tool can dispatch on: those whose output
 * is a union of string literals (an enum), never a free string.
 */
export type DispatchArgument<S extends z.ZodObject> = {
  [K in keyof z.output<S>]-?: Defined<z.output<S>[K]> extends string
    ? string extends Defined<z.output<S>[K]>
      ? never
      : K
    : never;
}[keyof z.output<S>] &
  string;

/**
 * The calls of `toolDefinition` that create state: those whose `argument`
 * is one of `values`, and, with `absent`, those that state none; with
 * `when`, only those whose other argument is one of its values. Checked by
 * the compiler: each argument is an enum of the tool's schema and every
 * value one of its members.
 */
export function stateCreatingCalls<
  S extends z.ZodObject,
  K extends DispatchArgument<S>,
  W extends DispatchArgument<S> = DispatchArgument<S>,
>(
  _toolDefinition: ToolDefinition<S>,
  argument: K,
  values: readonly (Defined<z.output<S>[K]> & string)[],
  absent?: Defined<z.output<S>[K]> & string,
  when?: {
    readonly argument: W;
    readonly values: readonly (Defined<z.output<S>[W]> & string)[];
  },
): StateCreatingCalls {
  return {
    argument,
    values: [...values],
    ...(absent !== undefined ? { absent } : {}),
    ...(when !== undefined
      ? { when: { argument: when.argument, values: [...when.values] } }
      : {}),
  };
}

/**
 * The reasons a tool is not callable from a script run: `guidance` is the
 * model's own help (compact's `HandlerHelp`), which a script does not use.
 */
export type ScriptExclusion =
  | 'session'
  | 'debugger'
  | 'background_runs'
  | 'script'
  | 'guidance';

/**
 * Pairs a tool definition with its handler, checked by the compiler: the
 * handler takes the output of the definition's schema. The entry's call
 * parses a call's arguments with the schema of the variant its connection
 * runs on (`schemaOn`; the definition's own where it states none per
 * variant) and hands the handler the result; arguments that do not parse
 * are refused, naming each issue, and the handler does not run. The call
 * answers what the handler answers.
 */
export function defineTool<
  S extends z.ZodObject,
  R extends ToolResultLike,
  N extends string = string,
>(
  toolDefinition: ToolDefinition<S> & { readonly name: N },
  handler: (context: HandlerContext, args: z.output<S>) => Promise<R>,
  // A debugger tool outside the main flow takes `defineOutOfFlowTool`.
  ...outOfFlow: N extends OwnConnectionToolName ? [never] : []
): HandlerEntry<R> {
  void outOfFlow;
  return entryOf(toolDefinition, handler);
}

/**
 * `defineTool` for a debugger tool outside the main flow
 * (`DEBUGGER_OWN_CONNECTION_TOOLS`, and only those): its handler is handed
 * the call's context without its `connection` (`OutOfFlowContext`), so it
 * cannot read it.
 */
export function defineOutOfFlowTool<
  S extends z.ZodObject,
  R extends ToolResultLike,
>(
  toolDefinition: ToolDefinition<S> & { readonly name: OwnConnectionToolName },
  handler: (context: OutOfFlowContext, args: z.output<S>) => Promise<R>,
): HandlerEntry<R> {
  const entry = entryOf(toolDefinition, outOfFlowHandler(handler));
  outOfFlowCalls.add(entry.call);
  return entry;
}

/** The calls of the entries `defineOutOfFlowTool` made: kept by an entry spread into another. */
const outOfFlowCalls = new WeakSet<HandlerEntry['call']>();

/**
 * Whether `defineOutOfFlowTool` made `entry`: its handler is handed the
 * call's context without the connection. A tool set's registration test
 * holds each name in `DEBUGGER_OWN_CONNECTION_TOOLS` to it, so a listed
 * name with no such entry — stale, or registered through a definition
 * whose name is typed `string` — is found.
 */
export function definedOutOfFlow(entry: HandlerEntry): boolean {
  return outOfFlowCalls.has(entry.call);
}

/** The entry of a tool and its handler (`defineTool`, `defineOutOfFlowTool`). */
function entryOf<S extends z.ZodObject, R extends ToolResultLike>(
  toolDefinition: ToolDefinition<S>,
  handler: (context: HandlerContext, args: z.output<S>) => Promise<R>,
): HandlerEntry<R> {
  return {
    toolDefinition,
    call: async (context, args) => {
      // A tool stated per variant is read on the variant of its call's
      // connection — its type lists too; none recorded, on its own schema
      // (the handler then refuses `system_type_required`).
      const parsed = schemaOn(
        toolDefinition,
        toolDefinition.variants === undefined
          ? undefined
          : systemKindOf(context.connection),
      ).safeParse(args);
      if (!parsed.success) {
        throw new Error(
          invalidArgumentsWords(toolDefinition.name, parsed.error.issues),
        );
      }
      return handler(context, parsed.data);
    },
  };
}

/**
 * The schema `toolDefinition` lists on `variant`: that variant's where the
 * definition states one per variant, else its own (no variant stated, or
 * one schema for all).
 */
export function schemaOn<S extends z.ZodObject>(
  toolDefinition: ToolDefinition<S>,
  variant: AbapSystemKind | undefined,
): S {
  return variant === undefined
    ? toolDefinition.inputSchema
    : (toolDefinition.variants?.[variant].inputSchema ??
        toolDefinition.inputSchema);
}

/**
 * The refusal the schema `toolDefinition` lists on `variant` answers for
 * `args` (`undefined`: none): the one check of a call's arguments, read by
 * a path that calls an entry without the SDK's parse (`HandlerExporter`)
 * before anything else.
 */
export function argumentsRefusalOf(
  toolDefinition: ToolDefinition,
  args: ToolArgs,
  variant: AbapSystemKind | undefined,
): Error | undefined {
  const parsed = schemaOn(toolDefinition, variant).safeParse(args);
  return parsed.success
    ? undefined
    : new Error(
        invalidArgumentsWords(toolDefinition.name, parsed.error.issues),
      );
}

/**
 * The refusal of arguments a tool's schema does not parse: each issue, at
 * its path. A compact group tool's issue that already begins with its field
 * (§12: `<field> is required for <action>`, `<field> is not an argument of
 * …`) is its whole refusal, with no path tail; every other tool's issue
 * keeps the tail.
 */
export function invalidArgumentsWords(
  tool: string,
  issues: readonly z.core.$ZodIssue[],
): string {
  const fieldLed = isCompactGroupTool(tool);
  const each = issues.map((issue) => {
    if (issue.path.length === 0) return issue.message;
    const at = issue.path.map(String).join('.');
    // The field as the words write it: an item by its place, `objects[1].object_name`.
    const shown = issue.path
      .map((key, place) =>
        typeof key === 'number'
          ? `[${key}]`
          : place === 0
            ? String(key)
            : `.${String(key)}`,
      )
      .join('');
    return fieldLed &&
      (issue.message.startsWith(`${at} `) ||
        issue.message.startsWith(`${shown} `))
      ? issue.message
      : `${issue.message} at ${at}`;
  });
  return `Input validation error: Invalid arguments for tool ${tool}: ${each.join('\n')}`;
}

/**
 * Interface for a group of handlers
 * Allows splitting handlers into logical groups (readonly, high-level, low-level, system, etc.)
 */
export interface IHandlerGroup {
  /**
   * Gets the name of the handler group (for identification and debugging)
   */
  getName(): string;

  /**
   * Gets all handler entries in this group
   * @returns Array of handler entries (tool definition + handler function)
   */
  getHandlers(): HandlerEntry[];

  /**
   * Registers all handlers from this group on the MCP server
   * @param server - McpServer instance for tool registration
   */
  registerHandlers(server: McpServer, options?: StructuredContentOptions): void;
}

/**
 * Interface for handlers registry
 * Supports registration through handler groups via Dependency Injection
 */
export interface IHandlersRegistry {
  /**
   * Registers all tools on MCP server
   * @param server - McpServer instance for tool registration
   */
  registerAllTools(server: McpServer, options?: StructuredContentOptions): void;

  /**
   * Registers a single tool on server
   * @param server - McpServer instance
   * @param entry - the tool's definition and its call
   */
  registerTool(
    server: McpServer,
    entry: HandlerEntry,
    options?: StructuredContentOptions,
  ): void;

  /**
   * Gets list of registered tools
   */
  getRegisteredTools(): string[];

  /**
   * The script runs the registry carries (spec §4.3): the process's owner
   * and the strategy a script's calls meet. A server given the registry
   * reads it once, at construction, and serves the script-run tools the
   * registry carries with that owner and strategy. `HandlerExporter`'s
   * `createRegistry()` answers its `scriptRuns`; absent or `undefined`:
   * none.
   */
  scriptRunConfiguration?():
    | { readonly owner: ScriptRunOwner; readonly tools: IScriptTools }
    | undefined;
}
