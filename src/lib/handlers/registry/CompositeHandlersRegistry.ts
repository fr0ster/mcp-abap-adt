import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { isNarrowedEntry } from '../../access/narrowedEntries.js';
import type { ToolAccess } from '../../access/toolAccess.js';
import {
  isBackgroundRunTool,
  longToolInTheCall,
} from '../../backgroundRuns/tools.js';
import { listedTool } from '../../listedTool.js';
import { isLongTool } from '../../longTools.js';
import type { ListedPromptTool } from '../../prompts/types.js';
import { runCallOf } from '../../resources/scriptStart.js';
import { isScriptRunTool } from '../../scriptRuns/tools.js';
import type { StructuredContentOptions } from '../../structuredAnswers/registration';
import { BaseHandlerGroup } from '../base/BaseHandlerGroup.js';
import type {
  HandlerEntry,
  IHandlerGroup,
  IHandlersRegistry,
  SapEnvironment,
} from '../interfaces.js';
import type { CallContext } from '../utils/handlerCall.js';

/**
 * Why `registerTool` refuses a tool: no `BaseHandlerGroup` of the registry
 * holds a tool of that name, so its call has no group context to run on.
 */
export const REGISTER_TOOL_UNHELD_WORDS = (toolName: string): string =>
  `registerTool registers a tool of one of the registry's handler groups: no group of this registry holds "${toolName}", so its call has no context to run on`;

/**
 * Why `registerTool` refuses a tool: the registry's access decision narrowed
 * it (a value, an action, a row or a code taken out), so registering it
 * from its original entry would bring back what the decision took out.
 */
export const REGISTER_TOOL_RESTRICTED_WORDS = (toolName: string): string =>
  `registerTool cannot register "${toolName}": the registry's access restrictions narrow this tool, and a restricted tool cannot be re-registered from its original entry`;

/**
 * The groups a script may call through `mcp.call`, and the script policy
 * for the groups added later: those the server adds
 * (`filterImplicitGroups`) and those `addHandlerGroup` adds (`forScripts`),
 * one policy typed for each (script-only spec §5.6, §6).
 */
export interface ScriptView<Group extends IHandlerGroup> {
  readonly groups: Group[];
  readonly filterImplicitGroups: (groups: IHandlerGroup[]) => IHandlerGroup[];
  forScripts(groups: Group[]): Group[];
}

/**
 * The access decision a registry was built with (`toolAccess`), in its two
 * views: `forModel` for the model's groups, and the script view when it
 * differs from the model's (a script-only list or a model ceiling).
 * `addHandlerGroup` runs an added group through each, as the groups given
 * at construction were.
 */
export interface RegistryViews<Group extends IHandlerGroup> {
  forModel(groups: Group[]): Group[];
  /** Absent: no script view, the model's groups serve both callers. */
  readonly script?: ScriptView<Group> | undefined;
  /**
   * The decision's own predicate (`toolAccess(…).may`), carried beside its
   * filtering callbacks: what a server's `ProviderView` answers per value.
   * Absent: every tool the views keep is allowed.
   */
  readonly may?: ToolAccess['may'] | undefined;
  /** A fixed model ceiling holds (`ToolAccessOptions.modelCeiling`, tiny). */
  readonly ceiling?: boolean | undefined;
  /**
   * The family of the tool set the registry was built from, as declared
   * (`ToolSet.kind`): the core names or the compact ones. Absent: not
   * declared.
   */
  readonly setKind?: 'core' | 'compact' | undefined;
}

/**
 * Composite handlers registry that accepts multiple handler groups via Dependency Injection
 * Allows flexible composition of handler sets based on requirements
 */
export class CompositeHandlersRegistry<
  Group extends IHandlerGroup = IHandlerGroup,
> implements IHandlersRegistry
{
  private registeredTools: Set<string> = new Set();
  private handlerGroups: Group[];
  private readonly failOnDuplicate: boolean;
  /** The access decision the registry was built with; `undefined`: none. */
  private readonly views: RegistryViews<Group> | undefined;
  /** The script view's groups; `undefined`: no script view. */
  private scriptGroups: Group[] | undefined;
  /**
   * The script policy for the groups the server adds later; `undefined`:
   * no script view, the server builds one map.
   */
  readonly filterImplicitScriptGroups:
    | ((groups: IHandlerGroup[]) => IHandlerGroup[])
    | undefined;

  /**
   * Creates a composite registry with the specified handler groups
   * @param handlerGroups - Array of handler groups to register
   * @param failOnDuplicate - When true, throws on duplicate tool names (useful in dev)
   * @param filterImplicitGroups - The same tool policy for groups the server adds later
   * @param views - The access decision the groups were built with: applied
   *   to a group `addHandlerGroup` adds, in each view, and the script view
   *   when it differs from the model's; absent: an added group is taken as
   *   it is, and there is no script view
   */
  constructor(
    handlerGroups: Group[] = [],
    failOnDuplicate: boolean = true,
    readonly filterImplicitGroups?: (
      groups: IHandlerGroup[],
    ) => IHandlerGroup[],
    views?: RegistryViews<Group>,
  ) {
    this.handlerGroups = handlerGroups;
    this.failOnDuplicate = failOnDuplicate;
    this.views = views;
    this.scriptGroups =
      views?.script === undefined ? undefined : [...views.script.groups];
    this.filterImplicitScriptGroups = views?.script?.filterImplicitGroups;
  }

  /**
   * The groups a script may call; `undefined` when there is no script view
   * (the model's groups serve both).
   */
  /**
   * The access predicate the registry was built with (`toolAccess(…).may`);
   * `undefined` without one.
   */
  accessMay(): ToolAccess['may'] | undefined {
    return this.views?.may;
  }

  /** Whether the registry was built under a fixed model ceiling (tiny). */
  hasModelCeiling(): boolean {
    return this.views?.ceiling === true;
  }

  /** The declared family of the registry's tool set; `undefined` when none was declared. */
  toolSetKind(): 'core' | 'compact' | undefined {
    return this.views?.setKind;
  }

  getScriptHandlerGroups(): Group[] | undefined {
    return this.scriptGroups === undefined ? undefined : [...this.scriptGroups];
  }

  /**
   * Adds a handler group to the registry, and to its script view when it
   * has one: each view takes the group through the access decision the
   * registry was built with (deny, allow, the default, script-only and the
   * model ceiling), as it took the groups given at construction. Without a
   * decision the group is added as it is.
   * @param group - Handler group to add
   */
  addHandlerGroup(group: Group): void {
    this.handlerGroups.push(...this.modelViewOf(group));
    const script = this.views?.script;
    if (script !== undefined) {
      this.scriptGroups?.push(...script.forScripts([group]));
    }
  }

  /**
   * `group` as the model's view takes it (`addHandlerGroup`); as it is
   * without a decision.
   */
  protected modelViewOf(group: Group): Group[] {
    return this.views === undefined ? [group] : this.views.forModel([group]);
  }

  /**
   * Removes a handler group from the registry, and from its script view
   * when it has one.
   * @param groupName - Name of the group to remove
   */
  removeHandlerGroup(groupName: string): void {
    this.handlerGroups = this.handlerGroups.filter(
      (g) => g.getName() !== groupName,
    );
    this.scriptGroups = this.scriptGroups?.filter(
      (g) => g.getName() !== groupName,
    );
  }

  /**
   * Gets all handler groups in this registry
   */
  getHandlerGroups(): Group[] {
    return [...this.handlerGroups];
  }

  /**
   * Registers all tools from all handler groups on MCP server, each group
   * on the variant its context states. Groups stating different variants —
   * one of them none included — are refused before anything is registered.
   * It registers no prompt: `registerAbapPrompts(server, registry)` is the
   * opt-in.
   */
  registerAllTools(
    server: McpServer,
    options: StructuredContentOptions = {},
  ): void {
    this.registerGroups((group) => group.registerHandlers(server, options));
  }

  /**
   * Registers all tools as `registerAllTools` does — the same listing, the
   * same refusals — each call running in the context `callContext` gives it
   * when the call comes (`BaseHandlerGroup.registerHandlersOnCall`). Only a
   * registry of `BaseHandlerGroup`s takes it.
   */
  registerAllToolsOnCall(
    this: CompositeHandlersRegistry<BaseHandlerGroup>,
    server: McpServer,
    callContext: CallContext,
    options: StructuredContentOptions = {},
  ): void {
    this.registerGroups((group) =>
      group.registerHandlersOnCall(server, callContext, options),
    );
  }

  /**
   * What a plain registration (`registerAllTools`) lists, as the prompts
   * read it: the one variant every group states, and each tool as it is
   * listed there — no background-run tool, a long tool answered in the call
   * (`BaseHandlerGroup.registerOneTool`), a name listed once. Groups stating
   * different variants are refused first, as `registerAllTools` refuses
   * them.
   */
  plainListing(): {
    kind: SapEnvironment | undefined;
    tools: readonly ListedPromptTool[];
  } {
    const kind = this.refuseDifferentVariants();
    const tools: ListedPromptTool[] = [];
    const names = new Set<string>();
    for (const group of this.handlerGroups) {
      for (const entry of group.getHandlers()) {
        const name = entry.toolDefinition.name;
        if (isBackgroundRunTool(name) || isScriptRunTool(name)) continue;
        if (names.has(name)) continue;
        const definition = isLongTool(name)
          ? longToolInTheCall(entry.toolDefinition)
          : entry.toolDefinition;
        const listed = listedTool(definition, kind);
        if (!listed.listed) continue;
        names.add(name);
        tools.push({ definition, inputSchema: listed.inputSchema });
      }
    }
    return { kind, tools };
  }

  /**
   * The registration every path shares: groups stating different variants
   * refused, the listed tools counted and checked for duplicates, then each
   * group registered by `register`.
   */
  private registerGroups(register: (group: Group) => void): void {
    // Each group lists the variant its own context states; groups stating
    // different ones — one of them none included — are refused before
    // anything is registered.
    this.refuseDifferentVariants();
    this.registeredTools.clear();

    for (const group of this.handlerGroups) {
      // The tools the group lists on the variant it states: one the
      // variant leaves out is not registered, so it is not counted.
      const environment = statedBy(group);
      const handlers = group.getHandlers();
      for (const entry of handlers) {
        if (!listedTool(entry.toolDefinition, environment).listed) continue;
        const name = entry.toolDefinition.name;
        // A plain registration keeps no background runs: no
        // background-run tool is listed (`BaseHandlerGroup.registerOneTool`),
        // and no script runs: no script-run tool.
        if (isBackgroundRunTool(name) || isScriptRunTool(name)) continue;
        if (this.registeredTools.has(name)) {
          const msg = `Duplicate tool registration detected: "${name}" in group "${group.getName()}"`;
          if (this.failOnDuplicate) {
            throw new Error(msg);
          }
          // Skip duplicate if not failing
          continue;
        }
        this.registeredTools.add(name);
      }
      // Use group's own registration logic (preserves schema conversions)
      register(group);
    }
  }

  /**
   * Registers a single tool of one of the registry's groups, as
   * `registerAllTools` registers it: on the variant every group states
   * (`listedTool`; left out when that variant does not serve it), each call
   * through the path of the group that holds a tool of that name
   * (`BaseHandlerGroup.registerOneTool`) — the entry's call with that
   * group's context, on the stated kind. Groups
   * stating different variants — one of them none included — are refused
   * before anything is registered; so is a tool no `BaseHandlerGroup` of the
   * registry holds, which has no context to run on.
   *
   * The entry given is registered as it is, its call included — unless
   * the registry's access decision narrowed that tool (a value, an action,
   * a row or a code taken out, as `HandlerRead.CLASS` under a deny or
   * script-only list) and the entry given is not the registry's own
   * narrowed one: then the registration is refused
   * (`REGISTER_TOOL_RESTRICTED_WORDS`) and nothing is registered, since the
   * original entry would bring back what the decision took out.
   * Note: This method is provided for compatibility, but it's recommended to use handler groups
   */
  registerTool(
    server: McpServer,
    entry: HandlerEntry,
    options: StructuredContentOptions = {},
  ): void {
    const toolName = entry.toolDefinition.name;
    this.refuseDifferentVariants();
    for (const group of this.handlerGroups) {
      const held = group
        .getHandlers()
        .find((each) => each.toolDefinition.name === toolName);
      if (held === undefined) continue;
      if (!(group instanceof BaseHandlerGroup)) break;
      // The registry's own narrowed entry, handed back, registers as it is.
      if (isNarrowedEntry(held) && entry !== held) {
        throw new Error(REGISTER_TOOL_RESTRICTED_WORDS(toolName));
      }
      group.registerOneTool(server, entry, undefined, options);
      return;
    }
    throw new Error(REGISTER_TOOL_UNHELD_WORDS(toolName));
  }

  /**
   * What each group states (`BaseHandlerGroup`'s context); a group of
   * another kind states none.
   */
  private statements(): Array<{
    readonly group: string;
    readonly stated: SapEnvironment | undefined;
  }> {
    return this.handlerGroups.map((group) => ({
      group: group.getName(),
      stated: statedBy(group),
    }));
  }

  /**
   * The one variant every group states (`undefined`: none stated by any).
   * Groups stating different ones — a variant beside none included — are
   * refused before anything is registered: the error names each group and
   * what it states.
   */
  private refuseDifferentVariants(): SapEnvironment | undefined {
    const statements = this.statements();
    const stated = new Set(statements.map(({ stated }) => stated));
    const [environment] = stated;
    if (stated.size <= 1) return environment;
    const named = statements
      .map(({ group, stated }) => `${group} states ${stated ?? 'none'}`)
      .join(', ');
    throw new Error(
      `The handler groups state different system types: ${named}; one registration lists one variant`,
    );
  }

  /**
   * Gets list of registered tools
   */
  getRegisteredTools(): string[] {
    return Array.from(this.registeredTools);
  }

  /**
   * Gets list of handler group names
   */
  getHandlerGroupNames(): string[] {
    return this.handlerGroups.map((g) => g.getName());
  }
}

/**
 * What `group` states (`BaseHandlerGroup`'s context); a group of another
 * kind states none.
 */
function statedBy(group: IHandlerGroup): SapEnvironment | undefined {
  return group instanceof BaseHandlerGroup
    ? group.statedSystemType()
    : undefined;
}

/**
 * The family of the tool set `registry` serves, when it declares one: the
 * declared `ToolSet`'s family on a registry `registryOf` built; else
 * `undefined`. What a host passes `BaseMcpServer` as `toolSetKind` when it
 * holds the registry before constructing the server (spec §5): the
 * instructions and the providers' view then name one family.
 */
export function toolSetKindOf(
  registry: IHandlersRegistry,
): 'core' | 'compact' | undefined {
  return registry instanceof CompositeHandlersRegistry
    ? registry.toolSetKind()
    : undefined;
}

/**
 * Whether `registry` serves the model its run tool (`RunScript`, compact
 * `HandlerScript` `run`) as its access decision says: what the server's
 * instructions may name (owner, 2026-12-16). A registry with no decision
 * of its own: `true`.
 */
export function modelRunServed(registry: IHandlersRegistry): boolean {
  if (!(registry instanceof CompositeHandlersRegistry)) return true;
  const may = registry.accessMay();
  if (may === undefined) return true;
  const run = runCallOf(registry.toolSetKind() ?? 'core');
  return may('model', run.tool, run.value);
}
