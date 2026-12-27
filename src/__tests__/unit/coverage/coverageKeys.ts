/**
 * Coverage keys (spec §8, "What counts"): what a pin row and a live case
 * stand for, derived from the call, never from a label.
 *
 * A key is the tool, then one `#value` per enum dimension the tool declares,
 * in the fixed order `object_type`, `part`, `operation`, `action`
 * (`HandlerLock#CLASS`, `GetClass#source`, `HandlerDebug#step_into`,
 * `HandlerRead#CLASS#source`). A dimension left out before a later one reads
 * `-` (`HandlerRead#-#object_structure`, a part `HandlerRead` routes
 * before any type); one left out at the end is dropped (`HandlerUpdate#CLASS`,
 * no `part`).
 *
 * Which dimensions a tool declares is read from what the registry declares
 * every binary lists (`registryListing`, on every system type): every
 * top-level property of those four names that lists an `enum`, in any
 * listing of the tool. The guard asserts the served list is that declared
 * listing, so `keyOf` and `requiredKeys` read the same schemas.
 */

import {
  PART_TYPES,
  UPDATE_PARTS,
} from '../../../handlers/common/low/handleUpdateUnderLock';
import { EMPTIED_INCLUDE_TYPES } from '../../../lib/compact/compactSchemas';
import { readPartsOn } from '../../../lib/compact/readGroup';
import { COMPACT_UPDATE_PARTIAL } from '../../../lib/compact/sourceParts';
import {
  WRITE_ACTIONS,
  type WriteAction,
  writeTypesOf,
} from '../../../lib/compact/write/definitions';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { listedJson } from '../../helpers/listedJson';
import { registryListing } from '../../helpers/registryListing';
import type {
  ListedSchema,
  ServedTool,
  SystemKind,
} from '../../helpers/servedTools';

export type { ToolArgs };

/** A coverage key: the tool, then `#value` per enum dimension it declares. */
export type CoverageKey = string;

/** The key dimensions, in the order a key names them. */
export const DIMENSIONS = [
  'object_type',
  'part',
  'operation',
  'action',
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/** Whether `name` is one of the key dimensions. */
export const isDimension = (name: string): name is Dimension =>
  DIMENSIONS.some((dimension) => dimension === name);

/** A JSON value's member, read by shape. */
function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && key in value
    ? Reflect.get(value, key)
    : undefined;
}

/** The string members of an `enum` list; `undefined` when `value` lists none. */
function enumOf(value: unknown): readonly string[] | undefined {
  const listed = member(value, 'enum');
  if (!Array.isArray(listed)) return undefined;
  return listed.filter((each): each is string => typeof each === 'string');
}

/** A listed schema's enum per key dimension, for the dimensions it declares. */
export function schemaEnums(
  schema: ListedSchema | unknown,
): ReadonlyMap<Dimension, readonly string[]> {
  const properties = member(schema, 'properties');
  const enums = new Map<Dimension, readonly string[]>();
  for (const dimension of DIMENSIONS) {
    const values = enumOf(member(properties, dimension));
    if (values !== undefined) enums.set(dimension, values);
  }
  return enums;
}

/** Tool → the key dimensions any of its listings declares, read once. */
let declared: ReadonlyMap<string, readonly Dimension[]> | undefined;

function declaredDimensions(tool: string): readonly Dimension[] {
  if (declared === undefined) {
    const found = new Map<string, Set<Dimension>>();
    for (const { name, inputSchema } of registryListing()) {
      const dimensions = found.get(name) ?? new Set<Dimension>();
      for (const dimension of schemaEnums(listedJson(inputSchema)).keys()) {
        dimensions.add(dimension);
      }
      found.set(name, dimensions);
    }
    declared = new Map(
      [...found].map(([name, dimensions]) => [
        name,
        DIMENSIONS.filter((dimension) => dimensions.has(dimension)),
      ]),
    );
  }
  return declared.get(tool) ?? [];
}

/** The key of `tool` from the values `args` gives its dimensions. */
function keyFrom(
  tool: string,
  dimensions: readonly Dimension[],
  valueFor: (dimension: Dimension) => string | undefined,
): CoverageKey {
  const values = dimensions.map(valueFor);
  let last = values.length;
  while (last > 0 && values[last - 1] === undefined) last -= 1;
  const named = values.slice(0, last).map((value) => value ?? '-');
  return [tool, ...named].join('#');
}

/**
 * The one function that turns a call into its key: `pinCases`, `liveCall`
 * and `ledgerScan` all use it.
 */
export function keyOf(tool: string, args: ToolArgs): CoverageKey {
  // HandlerTest routes by action; its syntax check, by type too (its table below).
  if (tool === 'HandlerTest') return handlerTestKey(args);
  // HandlerLock's lock and unlock share one key per type (its table below);
  // FindTool's `action` is a search facet, one key (its table below).
  const dimensions =
    tool === 'HandlerLock'
      ? declaredDimensions(tool).filter((dimension) => dimension !== 'action')
      : tool === 'FindTool'
        ? []
        : tool === 'HandlerSearch' ||
            tool === 'HandlerDebug' ||
            tool === 'HandlerRun' ||
            // HandlerHelp routes by action; find_tool's `task` is FindTool's
            // search facet, no key of its own.
            tool === 'HandlerHelp' ||
            // HandlerResource routes by action; a write's kind is a value.
            tool === 'HandlerResource'
          ? (['action'] as const)
          : declaredDimensions(tool);
  return keyFrom(tool, dimensions, (dimension) => {
    const value = args[dimension];
    return typeof value === 'string' ? value : undefined;
  });
}

/** `HandlerTest`'s key: its action, and the type for the syntax check (`syntax#<type>`). */
function handlerTestKey(args: ToolArgs): CoverageKey {
  const { action, object_type: type } = args;
  if (typeof action !== 'string') return 'HandlerTest';
  if (action === 'syntax' && typeof type === 'string') {
    return `HandlerTest#syntax#${type}`;
  }
  return `HandlerTest#${action}`;
}

/** The parts `HandlerRead` routes before any `object_type` is read. */
export const TYPELESS_PARTS = ['object_structure'] as const;

/** Whether `part` is one `HandlerRead` routes before any type. */
export const isTypelessPart = (part: string): boolean =>
  TYPELESS_PARTS.some((typeless) => typeless === part);

/** The types `HandlerUpdate` writes only with a part named. */
const PART_REQUIRED = ['ADOBE_FORM'] as const;

/** Every part `HandlerUpdate` writes, of any type (`handleUpdateUnderLock.ts`). */
export const UPDATE_PART_NAMES = [
  ...new Set(PART_TYPES.flatMap((type) => UPDATE_PARTS[type])),
];

/** `HandlerRead`'s keys on `variant`: the parts each type answers, never the product of its two enums. */
function handlerReadKeys(
  variant: SystemKind,
  enums: ReadonlyMap<Dimension, readonly string[]>,
): CoverageKey[] {
  const types = enums.get('object_type') ?? [];
  const parts = new Set(enums.get('part') ?? []);
  const keys: CoverageKey[] = [];
  for (const type of types) {
    for (const part of readPartsOn(variant, type)) {
      if (parts.has(part)) keys.push(`HandlerRead#${type}#${part}`);
    }
  }
  for (const part of TYPELESS_PARTS) {
    if (parts.has(part)) keys.push(`HandlerRead#-#${part}`);
  }
  return keys;
}

/**
 * `HandlerUpdate`'s keys: every type with `part` left out (`INCLUDE`'s
 * source write included) but the Adobe form, which names it, and each part a type writes (`UPDATE_PARTS`:
 * the include's source and metadata, the Adobe form's metadata, layout and
 * source) where the variant lists the type — `partRefusal` refuses any
 * other type or part.
 */
function handlerUpdateKeys(
  enums: ReadonlyMap<Dimension, readonly string[]>,
): CoverageKey[] {
  const types = enums.get('object_type') ?? [];
  const parts = new Set(enums.get('part') ?? []);
  // An Adobe form names the part it writes: without one it is refused.
  const keys = types
    .filter((type) => !PART_REQUIRED.some((taker) => taker === type))
    .map((type) => `HandlerUpdate#${type}`);
  for (const type of types) {
    const taker = PART_TYPES.find((each) => each === type);
    if (taker === undefined) continue;
    for (const part of UPDATE_PARTS[taker]) {
      if (parts.has(part)) keys.push(`HandlerUpdate#${type}#${part}`);
    }
  }
  return keys;
}

/**
 * `HandlerWrite`'s keys on `variant` (`HandlerWrite#<type>#<part>#<action>`):
 * each typed action with every type it writes there — an update without a
 * part (but the Adobe form, which names it), with each part a type writes
 * (`UPDATE_PARTS`) and with `edits` where the type is written in parts —
 * and each untyped action alone. The keys of the tools it replaced
 * (`HandlerCreate`, `HandlerUpdate`, `HandlerLock`, …), one per action.
 */
function handlerWriteKeys(
  variant: SystemKind,
  enums: ReadonlyMap<Dimension, readonly string[]>,
): CoverageKey[] {
  const listedTypes = new Set(enums.get('object_type') ?? []);
  const parts = new Set(enums.get('part') ?? []);
  const actions = (enums.get('action') ?? []).filter(
    (action): action is WriteAction =>
      WRITE_ACTIONS.some((each) => each === action),
  );
  const keys: CoverageKey[] = [];
  for (const action of actions) {
    const types = writeTypesOf(action, variant).filter((type) =>
      listedTypes.has(type),
    );
    if (types.length === 0) {
      keys.push(`HandlerWrite#-#-#${action}`);
      continue;
    }
    for (const type of types) {
      const partRequired =
        action === 'update' && PART_REQUIRED.some((taker) => taker === type);
      if (!partRequired) keys.push(`HandlerWrite#${type}#-#${action}`);
      if (action !== 'update') continue;
      const taker = PART_TYPES.find((each) => each === type);
      for (const part of taker === undefined ? [] : UPDATE_PARTS[taker]) {
        if (parts.has(part)) keys.push(`HandlerWrite#${type}#${part}#update`);
      }
      const inParts: readonly string[] = COMPACT_UPDATE_PARTIAL[variant];
      if (parts.has('edits') && inParts.includes(type)) {
        keys.push(`HandlerWrite#${type}#edits#update`);
      }
    }
  }
  return keys;
}

/** The tools whose keys come from a declared table. */
const TABLES: Readonly<
  Record<
    string,
    (
      variant: SystemKind,
      enums: ReadonlyMap<Dimension, readonly string[]>,
    ) => CoverageKey[]
  >
> = {
  HandlerRead: handlerReadKeys,
  // HandlerSearch routes by action.
  HandlerSearch: (_variant, enums) =>
    (enums.get('action') ?? []).map((action) => `HandlerSearch#${action}`),
  // HandlerDebug routes by action; object_type names a breakpoint's line
  // holder or a step's target, part of the address, not of the key.
  HandlerDebug: (_variant, enums) =>
    (enums.get('action') ?? []).map((action) => `HandlerDebug#${action}`),
  // HandlerRun routes by action; object_type names what a run runs, its
  // address, not its key (as the profiler's run tool's target was).
  HandlerRun: (_variant, enums) =>
    (enums.get('action') ?? []).map((action) => `HandlerRun#${action}`),
  // HandlerHelp routes by action; find_tool's task and object are its
  // search facets, not keys.
  HandlerHelp: (_variant, enums) =>
    (enums.get('action') ?? []).map((action) => `HandlerHelp#${action}`),
  // HandlerResource routes by action; kind and scope are a write's values.
  HandlerResource: (_variant, enums) =>
    (enums.get('action') ?? []).map((action) => `HandlerResource#${action}`),
  HandlerUpdate: (_variant, enums) => handlerUpdateKeys(enums),
  HandlerWrite: handlerWriteKeys,
  // HandlerTest routes by action; object_type is the syntax check's alone
  // (an ATC item's type is inside atc_objects, not a key dimension).
  HandlerTest: (_variant, enums) =>
    (enums.get('action') ?? []).flatMap((action) =>
      action === 'syntax'
        ? (enums.get('object_type') ?? []).map(
            (type) => `HandlerTest#syntax#${type}`,
          )
        : [`HandlerTest#${action}`],
    ),
  // HandlerLock's two actions, lock and unlock, share one key per type.
  HandlerLock: (_variant, enums) =>
    (enums.get('object_type') ?? []).map((type) => `HandlerLock#${type}`),
  // FindTool's `action` filters the tool cards it searches (read, debug,
  // …), the same search on each value, not an operation it routes: one key.
  FindTool: () => ['FindTool'],
};

/** The keys one served tool requires on its variant. */
function keysOfServed(tool: ServedTool): CoverageKey[] {
  const enums = schemaEnums(tool.schema);
  const table = TABLES[tool.name];
  if (table !== undefined) return table(tool.variant, enums);
  if (enums.size > 1) {
    throw new Error(
      `${tool.name} declares ${[...enums.keys()].join(' and ')}: a tool of two key dimensions needs its declared table in coverageKeys.ts`,
    );
  }
  const [only] = [...enums];
  if (only === undefined) return [tool.name];
  const [dimension, values] = only;
  return values.map((value) => keyFrom(tool.name, [dimension], () => value));
}

/**
 * Every key the served tools require, with the system kinds that require
 * it: a kind requires a key when a binary of that variant lists it.
 */
export function requiredKeys(
  served: readonly ServedTool[],
): ReadonlyMap<CoverageKey, ReadonlySet<SystemKind>> {
  const required = new Map<CoverageKey, Set<SystemKind>>();
  for (const tool of served) {
    for (const key of keysOfServed(tool)) {
      const kinds = required.get(key) ?? new Set<SystemKind>();
      kinds.add(tool.variant);
      required.set(key, kinds);
    }
  }
  return required;
}

/**
 * The keys of tools that send nothing on success (spec §8): their pin is
 * `expected: 'none'`, asserting the tool ran.
 */
export const SENDS_NOTHING: ReadonlySet<CoverageKey> = new Set([
  'GetBackgroundRun',
  'ListBackgroundRuns',
  'DiscardBackgroundRun',
  'HandlerScript#run_get',
  'HandlerScript#run_list',
  'HandlerScript#run_discard',
  'HandlerBatch#begin',
  'HandlerBatch#answers',
  // The breakpoints the session armed, as it holds them: nothing is read
  // from SAP (`DebugSession.listBreakpoints`).
  'DebugListBreakpoints',
  'HandlerDebug#list_breakpoints',
  // The debugger batch opened on the stop's connection, and its kept answers
  // read: nothing is sent (`beginDebugBatch`, `answersOf`).
  'DebugBatchBegin',
  'DebugBatchAnswers',
  'HandlerDebug#batch_begin',
  'HandlerDebug#batch_answers',
  // The leftover sessions this server's destination left, read from the
  // runtime files: nothing is asked of SAP (`BaseMcpServer.leftoverCaller`).
  'ListLeftoverSessions',
  'HandlerSession#leftover_list',
  // The resource tools: the store alone, no SAP user resolved
  // (spec §4, 26.5.1; WriteScript 26.5.8).
  'WriteResource',
  'WriteScript',
  'ReadResource',
  'ListResources',
  'DiscardResource',
  // Compact's resource actions, the same (2026-12-27).
  'HandlerResource#read',
  'HandlerResource#write',
  'HandlerResource#list',
  'HandlerResource#discard',
  // A script run read or stopped: the owner bound to the long session, no
  // SAP user resolved (26.5.1).
  'GetScriptRun',
  'StopScript',
  'HandlerScript#get',
  'HandlerScript#list',
  'HandlerScript#stop',
  // A read envelope created, listed or discarded in the server instance:
  // nothing is asked of SAP (`createEnvelope`, `listEnvelopes`,
  // `discardEnvelope`).
  'CreateReadEnvelope',
  'ListReadEnvelopes',
  'DiscardReadEnvelope',
  // The guide tools: the launcher's providers through the resource port,
  // no SAP user resolved (26.6.0).
  'FindGuide',
  'ReadGuide',
  'FindTool',
  'FindScript',
  // Compact's guide actions and its script search, the same (2026-12-25,
  // 2026-12-27).
  'HandlerScript#find',
  'HandlerHelp#find_tool',
  'HandlerHelp#find_guide',
  'HandlerHelp#read_guide',
]);

/**
 * The keys a tool takes only to refuse, sending nothing: their pin is a
 * refusal (`refusal: 'answer'`, `expected: 'none'`, `ran` asserting the
 * words) and it stands for the key. A domain's and a data element's
 * version content, which SAP refuses (403 `ExceptionActionNotSupported`,
 * measured on premise 2026-12-14): the source and diff tools take the two
 * kinds only to say so (`VERSION_LIST_KINDS`).
 */
export const REFUSES_ONLY: ReadonlySet<CoverageKey> = new Set([
  'GetObjectVersionSource#domain',
  'GetObjectVersionSource#data_element',
  'GetObjectVersionDiff#domain',
  'GetObjectVersionDiff#data_element',
]);

/**
 * The full deletes that empty a part and keep their object (each writes its
 * class include empty, `DeleteUnitTest` the test include), per their
 * handlers.
 */
const CLEARING_DELETES: ReadonlySet<string> = new Set([
  'DeleteLocalDefinitions',
  'DeleteLocalMacros',
  'DeleteLocalTypes',
  'DeleteLocalTestClass',
  'DeleteUnitTest',
]);

/**
 * How a delete key's live case asserts its delete: `expectAbsent` for a
 * delete that removes its object, `expectCleared` for one that empties a
 * part (`HandlerDelete` of `EMPTIED_INCLUDE_TYPES`, `handleDeleteOnly.ts`);
 * `undefined` for a key that is no delete.
 */
export function deleteCheckOf(
  key: CoverageKey,
): 'expectAbsent' | 'expectCleared' | undefined {
  const [tool = '', type] = key.split('#');
  if (tool === 'HandlerDelete') {
    return EMPTIED_INCLUDE_TYPES.some((emptied) => emptied === type)
      ? 'expectCleared'
      : 'expectAbsent';
  }
  if (!tool.startsWith('Delete')) return undefined;
  return CLEARING_DELETES.has(tool) ? 'expectCleared' : 'expectAbsent';
}

/** Deletes whose object is read back by a tool not named `Get<Type>`. */
const READERS: Readonly<Record<string, string>> = {
  // Writes the class's test include empty; the class stays.
  DeleteUnitTest: 'GetLocalTestClass',
  // Removes the CDS unit test's test class (`deletionTargets.ts`).
  DeleteCdsUnitTest: 'GetClass',
};

/**
 * The tool that reads back what a delete key deleted: `HandlerRead` for
 * `HandlerDelete` (on the same `object_type`), else `Get<Type>` for
 * `Delete<Type>` (`READERS` naming the exceptions); `undefined` for a key
 * that is no delete.
 */
export function readerOf(key: CoverageKey): string | undefined {
  const [tool = ''] = key.split('#');
  if (deleteCheckOf(key) === undefined) return undefined;
  if (tool === 'HandlerDelete') return 'HandlerRead';
  return READERS[tool] ?? `Get${tool.slice('Delete'.length)}`;
}

/** A call's arguments that say how it runs, not which object it names. */
export const OPERATIONAL_ARGUMENTS: ReadonlySet<string> = new Set([
  'transport_request',
  'lock_handle',
  'detail',
  'timeout',
]);
