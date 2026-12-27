import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type * as z from 'zod';
import type { HandlerContext } from '../../../handlers/interfaces.js';
import { isAbapGitTool } from '../../abapGit/tools.js';
import type { IAccessChecks } from '../../access/accessChecks.js';
import {
  accessCallOf,
  type CheckedArguments,
  checkedArgumentsOf,
} from '../../access/checkedArguments.js';
import { refusalOf } from '../../access/listedAccessChecks.js';
import { readableTablesField } from '../../access/optionalTables.js';
import { lazyPackageReader } from '../../access/packageReader.js';
import {
  ServerRefusal,
  systemTypeConflictWords,
} from '../../auth/serverRefusal.js';
import {
  BACKGROUND_INVALID_WORDS,
  isBackgroundCall,
  isBackgroundRunTool,
  longToolInTheCall,
  readBackground,
  withoutBackground,
} from '../../backgroundRuns/tools.js';
import { capabilityRefusal } from '../../capabilities/capabilityCheck.js';
import { readOnlyHintAnnotations } from '../../config/readOnlyHint.js';
import {
  listedTool,
  type SearchMeta,
  statedEnvironment,
} from '../../listedTool.js';
import { runLongCall } from '../../longCall.js';
import { isLongRead, isLongTool } from '../../longTools.js';
import { currentRequestSignal } from '../../requestSignal.js';
import { isScriptRunTool } from '../../scriptRuns/tools.js';
import {
  registerStructuredTool,
  type StructuredContentOptions,
} from '../../structuredAnswers/registration';
import { statedSystemKind, stateSystemKind } from '../../systemKind.js';
import { plainToolAnswer, type ToolResultLike } from '../../toolResult.js';
import { return_error } from '../../utils.js';
import type {
  HandlerEntry,
  IHandlerGroup,
  SapEnvironment,
  ToolArgs,
} from '../interfaces.js';
import { type CallContext, inStatedScope } from '../utils/handlerCall.js';

/**
 * Base class for handler groups
 * Provides common functionality for registering handlers
 */
export abstract class BaseHandlerGroup implements IHandlerGroup {
  protected abstract groupName: string;
  protected context: HandlerContext;

  constructor(context: HandlerContext) {
    this.context = context;
  }
  /**
   * The context this group runs its calls in by default: a group that
   * stands for this one (the deny list's `NarrowedHandlerGroup`) is built
   * on it, so it states what this one states.
   */
  groupContext(): HandlerContext {
    return this.context;
  }

  /**
   * Gets the name of the handler group
   */
  getName(): string {
    return this.groupName;
  }

  /**
   * Gets all handler entries in this group
   * Must be implemented by subclasses
   */
  abstract getHandlers(): HandlerEntry[];

  /**
   * The SAP environment this group's context states (`systemType`), the
   * variant its tools are listed and called on; `undefined` when it states
   * none. Read from the context only, never from the environment.
   */
  statedSystemType(): SapEnvironment | undefined {
    return statedEnvironment(this.context.systemType);
  }

  /**
   * Registers all handlers from this group on the MCP server, as the
   * variant the group's context states lists them (`listedTool`, the rule
   * a server instance applies): a tool that variant does not serve is left
   * out, the others carry its description, schema and search members. With
   * none stated, every definition as it is.
   */
  registerHandlers(
    server: McpServer,
    options: StructuredContentOptions = {},
  ): void {
    this.registerHandlersOnCall(
      server,
      () => Promise.resolve(this.context),
      options,
    );
  }

  /**
   * Registers the group's tools as `registerHandlers` does, each call
   * running in the context `callContext` gives it when the call comes (its
   * connection above all), passed to the entry's call. A rejection of
   * `callContext` is the call's answer, and the handler does not run.
   */
  registerHandlersOnCall(
    server: McpServer,
    callContext: CallContext,
    options: StructuredContentOptions = {},
  ): void {
    for (const entry of this.getHandlers()) {
      this.registerOneTool(server, entry, callContext, options);
    }
  }

  /**
   * Registers one tool as `registerHandlers` registers each of the group's:
   * listed on the variant the group states (left out when it does not serve
   * it), each call in the group's path — the stated kind, the entry's call
   * with the call's context — in the context `callContext` gives (the
   * group's own by default). The path `CompositeHandlersRegistry.registerTool`
   * registers a tool of the group by.
   */
  registerOneTool(
    server: McpServer,
    entry: HandlerEntry,
    callContext: CallContext = () => Promise.resolve(this.context),
    options: StructuredContentOptions = {},
  ): void {
    // A group registered on its own keeps no background runs: no
    // background-run tool is listed, and a listed long tool is listed
    // without `background` and answers in the call. No script runs either:
    // no script-run tool is listed.
    if (isBackgroundRunTool(entry.toolDefinition.name)) return;
    if (isScriptRunTool(entry.toolDefinition.name)) return;
    const listed = listedTool(
      isLongTool(entry.toolDefinition.name)
        ? longToolInTheCall(entry.toolDefinition)
        : entry.toolDefinition,
      this.statedSystemType(),
    );
    if (!listed.listed) return;
    // What the access checks read of this tool's calls, computed once here;
    // nothing when the group's context carries no strategy.
    const access = this.context.accessChecks;
    this.registerToolOnServer(
      server,
      entry.toolDefinition.name,
      listed.description,
      listed.inputSchema,
      entry.call,
      listed.search,
      callContext,
      access === undefined
        ? undefined
        : {
            checks: access.checks,
            checked: checkedArgumentsOf(entry.toolDefinition, access.readOnly),
          },
      entry.toolDefinition.variants !== undefined,
      listed.outputSchema,
      options,
      readOnlyHintAnnotations(entry.toolDefinition, options.readOnlyHint),
    );
  }

  /**
   * Helper function to register a tool on McpServer
   * Wraps handler to convert our response format to MCP format
   * `search`: the tool's search `_meta` (`listedTool`), when it has one.
   * `callContext`: the context each call runs in, asked for when it comes;
   * the group's own by default.
   * `statedPerVariant`: the tool is stated per variant (a type list): a
   * group that states no kind refuses its calls `system_type_required`.
   * `annotations`: `{ readOnlyHint: true }` where the hint is (`readOnlyHintOf`).
   */
  protected registerToolOnServer(
    server: McpServer,
    toolName: string,
    description: string,
    inputSchema: z.ZodObject,
    call: HandlerEntry['call'],
    search: { _meta?: SearchMeta } = {},
    callContext: CallContext = () => Promise.resolve(this.context),
    access?: {
      readonly checks: IAccessChecks;
      readonly checked: CheckedArguments | undefined;
    },
    statedPerVariant = false,
    outputSchema?: z.ZodObject,
    options: StructuredContentOptions = {},
    annotations?: { readonly readOnlyHint: true },
  ): void {
    registerStructuredTool(
      server,
      toolName,
      {
        description,
        inputSchema,
        outputSchema,
        ...search,
        annotations,
      },
      options.structuredContent === true,
      // The model's arguments, before any schema: input until checked.
      async (given: ToolArgs) => {
        try {
          // A run tool's `background` is the server instance's to serve: a
          // group registered on its own has no strategy, so a background run
          // is refused here, never run in the foreground instead.
          let args = given;
          if (isBackgroundCall(toolName, given)) {
            const background = readBackground(given);
            if (background === null) {
              return return_error(new Error(BACKGROUND_INVALID_WORDS));
            }
            if (background) {
              return return_error(
                new ServerRefusal('background_runs_unavailable'),
              );
            }
            args = withoutBackground(given);
          }
          // The argument refusals come before the call's context: a refused
          // call asks for none (no provider is called).
          // One kind per registration: the group's. A tool stated per
          // variant is listed for that kind; stating none, it has no kind
          // to be listed and called on — refused before the call's
          // context, nothing sent.
          if (statedPerVariant && this.statedSystemType() === undefined) {
            return return_error(new ServerRefusal('system_type_required'));
          }
          const listed = isLongTool(toolName);
          const read = listed && isLongRead(toolName, args);
          // A listed long tool is listed here without `background` (a group
          // registered on its own keeps no background runs): its read
          // answers in the call.
          // The call's context, asked for once: by the access checks'
          // package reader when it reads first, else here.
          let asked: Promise<HandlerContext> | undefined;
          const contextOnce = () => {
            asked ??= callContext().then((given) => this.listedKindOf(given));
            return asked;
          };
          // The access checks (spec §3.2), before the call's context: a
          // refused call asks for none, and nothing is sent.
          const accessCall =
            access?.checked === undefined
              ? undefined
              : accessCallOf(toolName, access.checked, args);
          if (access !== undefined && accessCall !== undefined) {
            const verdict = await access.checks.check(
              accessCall,
              lazyPackageReader(
                async () => (await contextOnce()).connection,
                this.context.logger,
                new AbortController().signal,
                async (read) => inStatedScope(await contextOnce(), args, read),
              ),
            );
            if (!verdict.allowed) return return_error(refusalOf(verdict));
          }
          // The call's context, asked for now: the group's own, or one made
          // for this call (its provider's connection). Its rejection is
          // this call's answer (the catch below); the handler does not run.
          const opened = await contextOnce();
          // The optional tables the access checks let this call read
          // (`OPTIONAL_TABLES`): asked as a fixed table is, when the tool asks, never refusing.
          // Asked with the call's signal, where the tool reads one.
          const context: HandlerContext = {
            ...opened,
            ...readableTablesField(toolName, access?.checks, () =>
              lazyPackageReader(
                async () => opened.connection,
                this.context.logger,
                currentRequestSignal() ?? new AbortController().signal,
              ),
            ),
          };
          // What the call needs of the system, read against the map the
          // context carries (`HandlerExporter.registerOnServer` gives the
          // system's): a need it reads not served is refused before the
          // handler, nothing sent — as the server's `runCall` and the
          // exporter's entries refuse it. An abapGit call's need is its
          // admission's availability step, on the same map.
          const notServed =
            context.capabilities === undefined || isAbapGitTool(toolName)
              ? undefined
              : capabilityRefusal(toolName, args, context.capabilities);
          if (notServed !== undefined) return return_error(notServed);
          // The kind the context states on its connection (none stated,
          // none: SAP_SYSTEM_TYPE is not read), the call-transport scope,
          // and the connection's parameters when the context carries a
          // resolver (and rules) — the scope `HandlerExporter` gives every
          // handler it hands out (`inStatedScope`).
          const withParameters = <T>(fn: () => Promise<T>) =>
            inStatedScope(context, args, fn);
          let result: ToolResultLike;
          if (read) {
            // A listed long tool: a read on a connection of its own, in the
            // call, logged off after the answer.
            result = await withParameters(() =>
              runLongCall({
                name: toolName,
                connection: context.connection,
                logger: context.logger,
                run: (own) => {
                  stateSystemKind(own, context.systemType);
                  const ownContext: HandlerContext = {
                    ...context,
                    connection: own,
                  };
                  return call(ownContext, args);
                },
              }),
            );
          } else {
            result = await withParameters(() => call(context, args));
          }

          return plainToolAnswer({ result });
        } catch (error) {
          return return_error(error);
        }
      },
    );
  }

  /**
   * `given` (a call's context) on the one kind this group was listed for
   * (its own context's `systemType`): a context stating another kind — or
   * any kind, where the group was listed for none — is refused
   * `system_type_conflict`; its kind never replaces the listed one.
   */
  private listedKindOf(given: HandlerContext): HandlerContext {
    const listed = statedSystemKind(this.context.systemType);
    const stated = statedSystemKind(given.systemType);
    if (stated !== undefined && stated !== listed) {
      throw new ServerRefusal(
        'system_type_conflict',
        systemTypeConflictWords(stated, listed ?? 'none'),
      );
    }
    const { systemType: _given, ...rest } = given;
    return this.context.systemType === undefined
      ? rest
      : { ...rest, systemType: this.context.systemType };
  }
}
