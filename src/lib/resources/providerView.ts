/**
 * What a resource provider sees of the server it is registered on (spec
 * §1): the tools the model and a script may call, after every skip and
 * rewrite of the registration and after the access decision, and the
 * host's conditions of a script run. Built once the tools are registered,
 * on every path that serves calls (`BaseMcpServer`, `HandlerExporter`'s
 * `registerOnServer()` and `getHandlerEntries()`).
 */
import * as z from 'zod';
import type { Caller } from '../access/toolAccess.js';
import { opensWithTag } from '../description/toolDescription.js';
import type { SearchMeta } from '../listedTool.js';
import type { AbapSystemKind } from '../systemKind.js';
import { TOOL_SEARCH_META_KEY } from '../toolSearch/index.js';
import { READ_RESOURCE } from './group.js';

/** One tool as a path registers and dispatches it. */
export interface ViewTool {
  readonly name: string;
  /** The description the tool is listed with. */
  readonly description: string;
  /**
   * The JSON schema the server lists for the tool's input: a value from
   * outside the type system, read with checks.
   */
  readonly inputSchema: unknown;
  /**
   * The search texts the registered tool carries in its `_meta`
   * (`listedTool`): only the members its variant and the access decision
   * leave, never the raw `toolSearchTexts()`. Absent for a tool the search
   * table does not name.
   */
  readonly search?:
    | { readonly keywords: readonly string[]; readonly semantic: string }
    | undefined;
  /**
   * The JSON schema of the tool's structured result, where it registers
   * an output schema (draft 7, output side); absent otherwise. A value
   * from outside the type system, read with checks.
   */
  readonly outputSchema?: unknown;
}

/** `value`'s member `key`, when `value` is an object. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** The strings a listed property offers: its `enum`, or its `const` (zod writes a one-value enum as one); none for neither. */
function offeredBy(property: unknown): readonly string[] {
  const single = memberOf(property, 'const');
  if (typeof single === 'string') return [single];
  const values: unknown = memberOf(property, 'enum');
  return Array.isArray(values)
    ? values.filter(
        (value: unknown): value is string => typeof value === 'string',
      )
    : [];
}

/** What a tool's input schema says of its fields, asked one field at a time. */
export interface ToolFields {
  /** Whether the schema has the property `field`. */
  has(field: string): boolean;
  /** The values `field` offers: its `enum`, or its `const`; none for a field with neither. */
  values(field: string): readonly string[];
}

/**
 * The values each registered property offers, read once per property: a
 * schema is never changed after it is made — a narrowed one is another
 * object —, so every server and every view that registers the property
 * reads the same answer, and nothing of a view is kept here.
 */
const offeredValues = new WeakMap<z.core.$ZodType, readonly string[]>();

/** {@link ToolFields} of a schema as it is registered, without listing the whole of it. */
function registeredFields(
  shape: Readonly<Record<string, z.core.$ZodType>>,
): ToolFields {
  return {
    has: (field) => Object.hasOwn(shape, field),
    values: (field) => {
      const property = Object.hasOwn(shape, field) ? shape[field] : undefined;
      if (property === undefined) return [];
      const known = offeredValues.get(property);
      if (known !== undefined) return known;
      const values = Object.freeze(
        offeredBy(z.toJSONSchema(property, { target: 'draft-7', io: 'input' })),
      );
      offeredValues.set(property, values);
      return values;
    },
  };
}

/** {@link ToolFields} of a JSON schema: a value from outside the type system, read with checks. */
function listedFields(schema: () => unknown): ToolFields {
  const property = (field: string) =>
    memberOf(memberOf(schema(), 'properties'), field);
  return {
    has: (field) => property(field) !== undefined,
    values: (field) => offeredBy(property(field)),
  };
}

/** The fields of the tools {@link viewToolOf} made. */
const fieldsOf = new WeakMap<ViewTool, ToolFields>();

/**
 * What `tool`'s input schema says of its fields: which it has and the
 * values each offers. The one way a guide, a prompt or the library asks a
 * schema about a field: the registered property answers, the schema is not
 * converted to JSON for it.
 */
export function toolFields(tool: ViewTool): ToolFields {
  return fieldsOf.get(tool) ?? listedFields(() => tool.inputSchema);
}

/** `tool` listed with `description`: the same schemas, still read lazily. */
export function redescribed(tool: ViewTool, description: string): ViewTool {
  const listed: ViewTool = {
    name: tool.name,
    description,
    get inputSchema(): unknown {
      return tool.inputSchema;
    },
    get outputSchema(): unknown {
      return tool.outputSchema;
    },
    ...(tool.search === undefined ? {} : { search: tool.search }),
  };
  fieldsOf.set(listed, toolFields(tool));
  return listed;
}

/**
 * A tool as a path registers it: `name`, the `description` it is listed
 * with, its input schema as the SDK lists it (JSON schema, draft 7, input
 * side — converted when first read, so a view nobody reads costs nothing;
 * none, the SDK's empty object schema)
 * and the search texts of its `_meta`.
 */
export function viewToolOf(
  name: string,
  description: string,
  inputSchema: z.core.$ZodType | undefined,
  search: { readonly _meta?: SearchMeta },
  outputSchema?: z.core.$ZodType | undefined,
): ViewTool {
  const texts = search._meta?.[TOOL_SEARCH_META_KEY];
  let listed: { readonly schema: unknown } | undefined;
  let output: { readonly schema: unknown } | undefined;
  const tool: ViewTool = {
    name,
    description,
    get inputSchema(): unknown {
      // No schema: what the SDK lists for a tool registered without one.
      listed ??= {
        schema:
          inputSchema === undefined
            ? { type: 'object', properties: {} }
            : z.toJSONSchema(inputSchema, {
                target: 'draft-7',
                io: 'input',
              }),
      };
      return listed.schema;
    },
    // A getter of the literal itself: a spread would run it at once.
    get outputSchema(): unknown {
      if (outputSchema === undefined) return undefined;
      output ??= {
        schema: z.toJSONSchema(outputSchema, {
          target: 'draft-7',
          io: 'output',
        }),
      };
      return output.schema;
    },
    ...(texts === undefined
      ? {}
      : {
          search: {
            keywords: Object.freeze([...texts.keywords]),
            semantic: texts.semantic,
          },
        }),
  };
  // An object schema answers for a field by itself; none has no field.
  if (inputSchema === undefined) {
    fieldsOf.set(tool, registeredFields({}));
  } else if (inputSchema instanceof z.core.$ZodObject) {
    fieldsOf.set(tool, registeredFields(inputSchema._zod.def.shape));
  }
  return tool;
}

/**
 * What a script reaches with `mcp.rfcCall` where the host states it: an RFC
 * connection, and the operator's allow list.
 */
export interface RfcView {
  /** Whether the host states its destination's connection as RFC. */
  readonly connected: boolean;
  /** The function modules the operator allows. */
  readonly modules: ReadonlySet<string>;
}

/** A tool set's family: the core names (`RunScript`) or the compact ones (`HandlerScriptRun`). */
export type ProviderSetKind = 'core' | 'compact';

export interface ProviderView {
  readonly setKind: ProviderSetKind;
  /** The model's effective tools, after access. */
  readonly modelTools: ReadonlyMap<string, ViewTool>;
  /**
   * A script's effective tools, after access and `scriptEligible`: a tool
   * the model does not see but a script may call (tiny, script-only) is
   * here with its schema.
   */
  readonly scriptTools: ReadonlyMap<string, ViewTool>;
  /**
   * The access decision (`toolAccess(…).may`), restricted to the tools in
   * the caller's map; per value for a compact `object_type` / `action`.
   */
  readonly may: (caller: Caller, tool: string, value?: string) => boolean;
  /** A model ceiling holds (tiny): the model has its tools alone, the lists narrowing them. */
  readonly ceiling: boolean;
  /**
   * How many session keys one script run has (`ScriptRunOwner.parallelCalls`),
   * where script runs are served; else `undefined`.
   */
  readonly sessionKeys: number | undefined;
  /**
   * How many levels of scripts a script may start below itself
   * (`ScriptRunOwner.scriptNestingDepth`), where script runs are served;
   * else `undefined`.
   */
  readonly nestingDepth: number | undefined;
  /**
   * The system kind the server states (its `systemType`; `legacy` is an
   * on-premise system); `undefined` where none is stated.
   */
  readonly systemKind: AbapSystemKind | undefined;
  /**
   * Whether code can be run on the system (`statedCodeRuns`): a class or a
   * report run, a script run. `false` on a legacy system; everything that
   * runs code — the library's scripts, the prompts that launch them — is
   * listed only where it is `true`.
   */
  readonly codeRuns: boolean;
  /**
   * What a script reaches with `mcp.rfcCall`, where script runs are served
   * and the host states its connection type; `undefined` otherwise — a
   * library script that needs RFC (`@rfc`) is then not listed.
   */
  readonly rfc: RfcView | undefined;
}

/** What `providerViewOf` builds a view from. */
export interface ProviderViewInput {
  readonly setKind: ProviderSetKind;
  /**
   * The final tools as registered and dispatched, per caller: names and
   * schemas after every skip and rewrite; the script's after
   * `scriptEligible`.
   */
  readonly registered: {
    readonly model: readonly ViewTool[];
    readonly script: readonly ViewTool[];
  };
  /** The original access predicate, `toolAccess(…).may`. */
  readonly may: (caller: Caller, tool: string, value?: string) => boolean;
  readonly ceiling: boolean;
  readonly sessionKeys: number | undefined;
  readonly nestingDepth: number | undefined;
  /** The stated system kind; `undefined` where none is stated. */
  readonly systemKind: AbapSystemKind | undefined;
  /** Whether code can be run on the system (`statedCodeRuns`). */
  readonly codeRuns: boolean;
  /** What a script reaches with `mcp.rfcCall`; absent, `undefined`. */
  readonly rfc?: RfcView | undefined;
}

/**
 * The RFC part of a view: where script runs are served (`modules`, the
 * owner's allow list), whether `connectionType` is `rfc`; `undefined` where
 * no runs are served or no connection type is stated.
 */
export function rfcViewOf(
  connectionType: string | undefined,
  modules: readonly string[] | undefined,
): RfcView | undefined {
  if (modules === undefined || connectionType === undefined) return undefined;
  return Object.freeze({
    connected: connectionType === 'rfc',
    modules: new Set(modules),
  });
}

/** The view of `input`: each caller's tools by name, `may` restricted to them. */
export function providerViewOf(input: ProviderViewInput): ProviderView {
  const modelTools: ReadonlyMap<string, ViewTool> = new Map(
    input.registered.model.map((tool) => [tool.name, tool]),
  );
  const scriptTools: ReadonlyMap<string, ViewTool> = new Map(
    input.registered.script.map((tool) => [tool.name, tool]),
  );
  const decide = input.may;
  return Object.freeze({
    setKind: input.setKind,
    modelTools,
    scriptTools,
    may: (caller: Caller, tool: string, value?: string) =>
      (caller === 'model' ? modelTools : scriptTools).has(tool) &&
      decide(caller, tool, value),
    ceiling: input.ceiling,
    sessionKeys: input.sessionKeys,
    nestingDepth: input.nestingDepth,
    systemKind: input.systemKind,
    codeRuns: input.codeRuns,
    rfc: input.rfc,
  });
}

/** The fields a compact tool dispatches on, as its schemas name them. */
export const DISPATCH_FIELDS = [
  'object_type',
  'action',
  'operation',
  'target_type',
] as const;

/**
 * Whether `tool`'s registered schema offers `value` in one of its dispatch
 * fields ({@link DISPATCH_FIELDS}): the field's `enum` lists it, or its
 * `const` is it (zod writes a one-value enum as `const`). A value the
 * access decision denies is cut from the registered schema, so it is not
 * offered. The one check of a dispatch value — the guides' tool links and
 * the library's `@calls <tool> <value>` both ask it.
 */
export function offersValue(tool: ViewTool, value: string): boolean {
  const fields = toolFields(tool);
  return DISPATCH_FIELDS.some((field) => fields.values(field).includes(value));
}

/**
 * Whether `tool` is a read: its description opens with `[read-only]`, the
 * tag every tool that changes nothing in the system carries and no other
 * does (`descriptionsFunctional.test.ts`, `readOnlyPlacement.test.ts`). The
 * one classification of a tool as a read or a write — the guides' profiles
 * of the analysis and support pages grant a tool hint's reads alone.
 */
export function isReadTool(tool: ViewTool): boolean {
  return opensWithTag(tool.description, 'read-only');
}

/** The tool that runs one script in `setKind`: `RunScript`, compact's `HandlerScriptRun`. */
export function runToolOf(setKind: ProviderSetKind): string {
  return setKind === 'compact' ? 'HandlerScriptRun' : 'RunScript';
}

/**
 * Whether `caller` can run a script by its URI (`script_uri`) on this
 * server: the host's own conditions.
 *
 * - The model: the run tool is in its tools, and `ReadResource` is in its
 *   or the script view (a stored script is read where either view keeps
 *   it).
 * - A script: the run tool and `ReadResource` are in the script view, and
 *   a script may start scripts below itself (`nestingDepth` ≥ 1).
 */
export function uriRunnable(view: ProviderView, caller: Caller): boolean {
  const run = runToolOf(view.setKind);
  if (caller === 'model') {
    return (
      view.modelTools.has(run) &&
      (view.modelTools.has(READ_RESOURCE) ||
        view.scriptTools.has(READ_RESOURCE))
    );
  }
  return (
    view.scriptTools.has(run) &&
    view.scriptTools.has(READ_RESOURCE) &&
    view.nestingDepth !== undefined &&
    view.nestingDepth >= 1
  );
}
