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
  type ToolDefinition,
  type VariantToolDefinition,
} from '../handlers/interfaces';
import { hintOfActions } from './actionFacts';
import {
  HANDLER_PROFILE,
  handlerProfileDefinition,
  isProfileAction,
} from './profileGroup';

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

/** What a group's contract states of the tool two halves share. */
interface ContractDefinition extends VariantToolDefinition {
  readonly variants?: {
    readonly onprem: VariantToolDefinition;
    readonly cloud: VariantToolDefinition;
  };
  readonly readOnlyHint?: true;
}

/**
 * The tools two halves share whose definition is their group's contract
 * (spec §12), by name: built for the actions the halves serve together, so
 * the joined schema keeps the contract's checks and its words scoped by the
 * actions open, which a union of the halves' schemas would not.
 */
const CONTRACT_DEFINITIONS: ReadonlyMap<
  string,
  (actions: readonly string[]) => ContractDefinition
> = new Map([
  [
    HANDLER_PROFILE,
    (actions: readonly string[]) =>
      handlerProfileDefinition(actions.filter(isProfileAction)),
  ],
]);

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
    // Only these two are joined, and a half's entry type admits more
    // (`heldLockOf`, `takesLock`, `createsState`, ...) because the same
    // builders also return tools no other half shares: a type cannot say which.
    if (
      Object.keys(half).some(
        (key) => key !== 'toolDefinition' && key !== 'call',
      )
    ) {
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
  const definitions = halves.map((half) => half.toolDefinition);
  const contract = CONTRACT_DEFINITIONS.get(tool);
  const stated = definitions.some((definition) => definition.variants);
  const variant = (kind: 'onprem' | 'cloud'): VariantToolDefinition =>
    unionVariant(
      tool,
      definitions.map(
        (definition) => definition.variants?.[kind] ?? definition,
      ),
    );
  const hinted = hintOfActions(tool, [[...owner.keys()]]) === true;
  // What a half states of the whole tool is stated again below, from the
  // contract or the union.
  const {
    readOnlyHint: _hint,
    outputSchema: _output,
    variants: _variants,
    members: _members,
    ...rest
  } = first.toolDefinition;
  const toolDefinition: ToolDefinition =
    contract !== undefined
      ? { ...rest, ...contract([...owner.keys()]) }
      : {
          ...rest,
          ...unionVariant(tool, definitions),
          ...(stated
            ? {
                variants: {
                  onprem: variant('onprem'),
                  cloud: variant('cloud'),
                },
              }
            : {}),
          ...(hinted ? { readOnlyHint: true as const } : {}),
        };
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
