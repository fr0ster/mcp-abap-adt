/**
 * The compact facade, composed of its halves' entry builders.
 *
 * The halves are packages of their own — `@mcp-abap-adt/compact-readonly-entries` and
 * `@mcp-abap-adt/compact-modify` — so that a consumer can import the capability
 * it means to hand out, and they depend on lib. So lib cannot import them: the
 * group takes their ENTRY BUILDERS (`compactReadOnlyEntries`,
 * `compactModifyEntries`), and each compact package hands them in through
 * `compactToolSetOf` (`@mcp-abap-adt/lib/tool-set`). One implementation
 * for the three compact binaries, none of which may take it from another.
 *
 * It composes the entry builders, not group instances: every entry takes the
 * call's context at the call.
 */
import * as z from 'zod';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup';
import {
  type HandlerContext,
  type HandlerEntry,
  invalidArgumentsWords,
  type StateCreatingCalls,
  type ToolArgs,
  type ToolDefinition,
  type VariantToolDefinition,
} from '../handlers/interfaces';
import { hintOfActions } from './actionFacts';
import {
  HANDLER_PROFILE,
  handlerProfileDefinition,
  isProfileAction,
} from './profileGroup';
import { HANDLER_TEST, handlerTestToolDefinition } from './test/definitions';
import {
  HANDLER_WRITE,
  handlerWriteToolDefinitionFor,
  keptWriteActions,
} from './write/definitions';

/** The entry keys two halves' entries of one tool may carry: the flags are joined per action. */
const JOINED_KEYS: ReadonlySet<string> = new Set([
  'toolDefinition',
  'call',
  'heldLockOf',
  'takesLock',
  'createsState',
]);

/** A half's entry builder: its tools, each taking the call's context at the call. */
export type CompactEntryBuilder = () => HandlerEntry[];

/** The actions an `action` enum of `schema` lists; refused when it has none. */
function actionsOf(tool: string, schema: z.ZodObject): readonly string[] {
  return actionsIn(tool, schema.shape);
}

function actionsIn(
  tool: string,
  shape: Readonly<Record<string, z.core.$ZodType>>,
): readonly string[] {
  const field = shape.action;
  // A half that serves one action states it as a literal (`listedValues`).
  if (field instanceof z.ZodLiteral) return [...field.values].map(String);
  if (!(field instanceof z.ZodEnum)) {
    throw new Error(`${tool}: a tool two halves share needs an action enum`);
  }
  return Object.values(field.enum).map(String);
}

/** The fields of a shape, each with its name. */
function fieldsOf(
  shape: Readonly<Record<string, z.core.$ZodType>>,
): [string, z.core.$ZodType][] {
  return Object.entries(shape);
}

/** A field's declaration as JSON Schema, to compare two halves' declarations of it. */
function declared(field: z.core.$ZodType): string {
  return JSON.stringify(z.toJSONSchema(field, { unrepresentable: 'any' }));
}

/** `schemas` as one: every field of each, the `action` enum the union of theirs. */
function unionSchema(tool: string, schemas: readonly z.ZodObject[]) {
  const actions = schemas.flatMap((schema) => actionsOf(tool, schema));
  const fields = new Map<string, z.core.$ZodType>();
  for (const [name, field] of schemas.flatMap((schema) =>
    fieldsOf(schema.shape),
  )) {
    const seen = fields.get(name);
    if (
      name !== 'action' &&
      seen !== undefined &&
      declared(seen) !== declared(field)
    ) {
      throw new Error(
        `${tool}: the field ${name} is declared differently by two halves`,
      );
    }
    if (seen === undefined) fields.set(name, field);
  }
  const shape: z.ZodRawShape = Object.fromEntries(fields);
  return z.object({ ...shape, action: z.enum(actions) });
}

/**
 * The output schema of the joined tool: the halves' own when they all declare
 * the same one; none when only some declare one (a call a half without it
 * serves would be described wrongly); refused when they differ.
 */
function unionOutput(
  tool: string,
  parts: readonly VariantToolDefinition[],
): z.ZodObject | undefined {
  const outputs = parts.map((part) => part.outputSchema);
  const [head] = outputs;
  if (head === undefined || outputs.some((output) => output === undefined)) {
    return undefined;
  }
  if (outputs.some((output) => output && declared(output) !== declared(head))) {
    throw new Error(`${tool}: the halves declare different output schemas`);
  }
  return head;
}

/** One variant (or the own definition) of the halves' definitions, joined. */
function unionVariant(
  tool: string,
  parts: readonly VariantToolDefinition[],
): VariantToolDefinition {
  const members = parts.flatMap((part) => part.members ?? []);
  const outputSchema = unionOutput(tool, parts);
  return {
    description: parts.map((part) => part.description).join('\n\n'),
    inputSchema: unionSchema(
      tool,
      parts.map((part) => part.inputSchema),
    ),
    ...(outputSchema === undefined ? {} : { outputSchema }),
    ...(members.length === 0 ? {} : { members }),
  };
}

/**
 * The tools whose joined definition is their contract's over the actions the
 * halves serve (spec §12): a contract's schema refuses a field an action does
 * not take and states what each action needs, which a union of the halves'
 * schemas would drop. A tool not named here is joined field by field.
 */
const JOINED_DEFINITIONS: Readonly<
  Partial<
    Record<
      string,
      (actions: readonly string[], first: ToolDefinition) => ToolDefinition
    >
  >
> = {
  [HANDLER_TEST]: (actions) => handlerTestToolDefinition(actions),
  [HANDLER_WRITE]: (actions) =>
    handlerWriteToolDefinitionFor(keptWriteActions(actions)),
  // The first half's own fields (its name, its listing) beside the contract's.
  [HANDLER_PROFILE]: (actions, first) => {
    const {
      readOnlyHint: _hint,
      outputSchema: _output,
      variants: _variants,
      members: _members,
      ...rest
    } = first;
    return {
      ...rest,
      ...handlerProfileDefinition(actions.filter(isProfileAction)),
    };
  },
};

/**
 * One tool served by several halves: its action enum is the union of theirs
 * and its definition is stated once, here — the access lists narrow this one
 * definition, never a half's. A group is hinted by the actions it serves
 * (`hintOfActions`), so a half that is missing leaves the hint of what is left.
 * A call goes to the half that declares its action.
 */
function joined(tool: string, halves: readonly HandlerEntry[]): HandlerEntry {
  const first = halves[0];
  if (first === undefined) throw new Error(`${tool}: no half declares it`);
  const owner = new Map<string, HandlerEntry>();
  for (const half of halves) {
    // These are joined (the flags per action, by the half that serves it),
    // and a half's entry type admits more (`connectionless`, ...) because the
    // same builders also return tools no other half shares: a type cannot
    // say which.
    if (Object.keys(half).some((key) => !JOINED_KEYS.has(key))) {
      throw new Error(`${tool}: a half's per-entry flags are not joined`);
    }
    for (const action of actionsOf(tool, half.toolDefinition.inputSchema)) {
      if (owner.has(action)) {
        throw new Error(
          `${tool}: the action ${action} is declared by two halves`,
        );
      }
      owner.set(action, half);
    }
  }
  const contracted = JOINED_DEFINITIONS[tool];
  const toolDefinition =
    contracted === undefined
      ? unionDefinition(tool, first, halves, [...owner.keys()])
      : contracted([...owner.keys()], first.toolDefinition);
  return {
    toolDefinition,
    call: async (context, args) => {
      const parsed = toolDefinition.inputSchema.safeParse(args);
      if (!parsed.success) {
        throw new Error(invalidArgumentsWords(tool, parsed.error.issues));
      }
      const action = String(parsed.data.action);
      const half = owner.get(action);
      if (half === undefined)
        throw new Error(`${tool}: no half serves ${action}`);
      return half.call(context, args);
    },
    ...joinedFlags(halves, owner),
  };
}

/** The half that serves the call's action. */
const halfOf = (owner: ReadonlyMap<string, HandlerEntry>, args: ToolArgs) =>
  owner.get(String(args.action));

/**
 * The halves' per-entry flags, each answered by the half that serves the
 * call's action; the state-creating calls are every half's.
 */
function joinedFlags(
  halves: readonly HandlerEntry[],
  owner: ReadonlyMap<string, HandlerEntry>,
): Pick<HandlerEntry, 'heldLockOf' | 'takesLock' | 'createsState'> {
  const creating: StateCreatingCalls[] = [];
  for (const half of halves) {
    const state = half.createsState;
    if (state === undefined) continue;
    if (state === true) {
      throw new Error(
        `${half.toolDefinition.name}: a half's every call creates state`,
      );
    }
    if (isCallList(state)) creating.push(...state);
    else creating.push(state);
  }
  return {
    ...(halves.some((half) => half.heldLockOf !== undefined)
      ? {
          heldLockOf: (args: ToolArgs) =>
            halfOf(owner, args)?.heldLockOf?.(args),
        }
      : {}),
    ...(halves.some((half) => half.takesLock !== undefined)
      ? {
          takesLock: (args: ToolArgs) =>
            halfOf(owner, args)?.takesLock?.(args) ?? false,
        }
      : {}),
    ...(creating.length === 0 ? {} : { createsState: creating }),
  };
}

/** Whether a declaration of state-creating calls is a list of them. */
function isCallList(
  state: StateCreatingCalls | readonly StateCreatingCalls[],
): state is readonly StateCreatingCalls[] {
  return Array.isArray(state);
}

/** The halves' definitions joined field by field: the union of their actions and fields. */
function unionDefinition(
  tool: string,
  first: HandlerEntry,
  halves: readonly HandlerEntry[],
  actions: readonly string[],
): ToolDefinition {
  const definitions = halves.map((half) => half.toolDefinition);
  const own = unionVariant(tool, definitions);
  const stated = definitions.some((definition) => definition.variants);
  const variant = (kind: 'onprem' | 'cloud'): VariantToolDefinition =>
    unionVariant(
      tool,
      definitions.map(
        (definition) => definition.variants?.[kind] ?? definition,
      ),
    );
  const hinted = hintOfActions(tool, [actions]) === true;
  // What a half states of the whole tool is stated again below, from the union.
  const {
    readOnlyHint: _hint,
    outputSchema: _output,
    variants: _variants,
    members: _members,
    ...rest
  } = first.toolDefinition;
  return {
    ...rest,
    ...own,
    ...(stated
      ? { variants: { onprem: variant('onprem'), cloud: variant('cloud') } }
      : {}),
    ...(hinted ? { readOnlyHint: true as const } : {}),
  };
}

/**
 * The tools of the halves' entries, a name two halves declare joined into one
 * tool (`joined`); every other entry stays as its half built it.
 */
export function assembledFromHalves(
  halves: readonly (readonly HandlerEntry[])[],
): HandlerEntry[] {
  const byName = new Map<string, HandlerEntry[]>();
  for (const entry of halves.flat()) {
    const name = entry.toolDefinition.name;
    byName.set(name, [...(byName.get(name) ?? []), entry]);
  }
  return [...byName].map(([name, entries]) =>
    entries.length === 1 && entries[0] !== undefined
      ? entries[0]
      : joined(name, entries),
  );
}

export class CompactHandlersGroup extends BaseHandlerGroup {
  protected groupName: string;

  /**
   * @param builders the halves served, in order
   * @param groupName `CompactHandlers` for both halves (the compact
   *   binaries), `CompactReadOnlyHandlers` for the read-only one (the
   *   compact `-ro` binaries)
   */
  constructor(
    context: HandlerContext,
    private readonly builders: readonly CompactEntryBuilder[],
    groupName = 'CompactHandlers',
  ) {
    super(context);
    this.groupName = groupName;
  }

  getHandlers(): HandlerEntry[] {
    return assembledFromHalves(this.builders.map((build) => build()));
  }
}
