/**
 * Which calls create caller-visible state (spec §2.1): every registered
 * tool of every set (full, `-ro`, compact, compact `-ro`), on every
 * transport, with and without the data tools, and the resource tools.
 *
 * A maintained table (`stateCreationTable.ts`) decides every tool bound to
 * state — script-excluded or connectionless — and every tool that declares
 * a creation; it is checked against the entries' metadata both ways, so a
 * new state-bound entry decides, and a declaration nobody committed fails.
 * Two signals the entries carry independently of the table check it
 * structurally: a description telling the caller to send the state_handle
 * the call gives (a lock, a batch begin) names a call that creates state;
 * a debugger tool that opens the debug state without a handle — its
 * `state_handle` description says which operations do, or it takes none —
 * is a start. Beside the table, the background rule (`asksBackground`).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type * as z from 'zod';
import { compactModifyEntries } from '../../../../compact-modify/src/index';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '../../../../compact-readonly-entries/src/index';
import {
  lockAnswersStateHandle,
  stateHandleAnswered,
} from '../../../lib/description/notes';
import type { HandlerEntry, ToolArgs } from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { ResourceHandlersGroup } from '../../../lib/resources/group';
import {
  asksBackground,
  callCreatesState,
  declaredStateCreation,
} from '../../../lib/state/stateCreation';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullReadOnlyToolSet,
  fullToolSet,
  type ServedTransport,
  type ToolSet,
} from '../../../lib/toolSet';
import {
  CREATES_NONE,
  DEBUGGER_WITHOUT_HANDLE_BEGINS_NOTHING,
  STATE_CREATING,
} from './stateCreationTable';

const SETS: ReadonlyArray<readonly [string, ToolSet]> = [
  ['core', fullToolSet],
  ['core-ro', fullReadOnlyToolSet],
  [
    'compact',
    compactToolSetOf({
      readOnly: compactReadOnlyEntries,
      data: compactDataEntries,
      modify: compactModifyEntries,
    }),
  ],
  [
    'compact-ro',
    compactReadOnlyToolSetOf({
      readOnly: compactReadOnlyEntries,
      data: compactDataEntries,
    }),
  ],
];
const TRANSPORTS: readonly ServedTransport[] = ['stdio', 'http', 'sse'];

/** Every entry of every set on every transport, and the resource tools, by tool name. */
function registered(): Map<string, HandlerEntry[]> {
  const byName = new Map<string, HandlerEntry[]>();
  const add = (entry: HandlerEntry) => {
    const name = entry.toolDefinition.name;
    byName.set(name, [...(byName.get(name) ?? []), entry]);
  };
  for (const [, set] of SETS) {
    for (const transport of TRANSPORTS) {
      for (const dataTools of [false, true]) {
        for (const group of set.groups(noConnectionContext(), transport, {
          dataTools,
        })) {
          for (const entry of group.getHandlers()) add(entry);
        }
      }
    }
  }
  // Added by the instance beside a script-run owner's resource store.
  for (const entry of new ResourceHandlersGroup(
    noConnectionContext(),
  ).getHandlers()) {
    add(entry);
  }
  return byName;
}

/** Whether `entry` is bound to state: excluded from scripts, or connectionless. */
const stateBound = (entry: HandlerEntry) =>
  entry.scriptExcluded !== undefined || entry.connectionless !== undefined;

/** Every description an entry lists: its own and each variant's. */
function descriptions(entry: HandlerEntry): string[] {
  const variants = entry.toolDefinition.variants;
  return [
    entry.toolDefinition.description,
    ...(variants === undefined
      ? []
      : Object.values(variants).map((variant) => variant.description)),
  ];
}

/** Every input schema an entry lists: its own and each variant's. */
function schemas(entry: HandlerEntry): z.ZodObject[] {
  const variants = entry.toolDefinition.variants;
  return [
    entry.toolDefinition.inputSchema,
    ...(variants === undefined
      ? []
      : Object.values(variants).map((variant) => variant.inputSchema)),
  ];
}

/** The members of an enum field of a schema; none when it is no enum. */
function enumMembers(schema: z.ZodObject, field: string): string[] {
  let type: unknown = schema.shape[field];
  // Optional / default wrappers keep their inner type in `def.innerType`.
  for (let depth = 0; depth < 4; depth += 1) {
    const options = (type as { options?: unknown } | undefined)?.options;
    if (Array.isArray(options)) {
      return options.filter((o): o is string => typeof o === 'string');
    }
    type = (type as { def?: { innerType?: unknown } } | undefined)?.def
      ?.innerType;
  }
  return [];
}

describe('which calls create state (spec §2.1)', () => {
  const byName = registered();

  it('every state-bound tool, and every tool declaring a creation, has a row; the table names no other', () => {
    const undecided = [...byName]
      .filter(([, entries]) =>
        entries.some(
          (entry) => stateBound(entry) || entry.createsState !== undefined,
        ),
      )
      .map(([name]) => name)
      .filter((name) => !(name in STATE_CREATING) && !(name in CREATES_NONE));
    assert.deepEqual(undecided, [], 'tools with no decision in the table');
    const unknown = [
      ...Object.keys(STATE_CREATING),
      ...Object.keys(CREATES_NONE),
    ].filter((name) => !byName.has(name));
    assert.deepEqual(unknown, [], 'table rows no set registers');
    const both = Object.keys(STATE_CREATING).filter(
      (name) => name in CREATES_NONE,
    );
    assert.deepEqual(both, [], 'tools in both halves of the table');
  });

  it("each entry's declaration is the table's: the same calls, or none", () => {
    const wrong: string[] = [];
    for (const [name, entries] of byName) {
      const expected = STATE_CREATING[name];
      for (const entry of entries) {
        try {
          assert.deepEqual(entry.createsState, expected);
        } catch {
          wrong.push(
            `${name}: declares ${JSON.stringify(entry.createsState)}, table says ${JSON.stringify(expected)}`,
          );
        }
      }
    }
    assert.deepEqual(wrong, []);
  });

  it('a declared value is a member of the dispatching argument on every schema the tool lists', () => {
    for (const [name, entries] of byName) {
      for (const entry of entries) {
        const declared = entry.createsState;
        if (declared === undefined || declared === true) continue;
        for (const schema of schemas(entry)) {
          const members = enumMembers(schema, declared.argument);
          // A narrowed schema (a deny list) may list fewer members.
          if (members.length === 0) continue;
          assert.ok(
            declared.values.some((value) => members.includes(value)) ||
              (declared.absent !== undefined &&
                members.includes(declared.absent)),
            `${name}: none of ${declared.values.join(', ')} in ${members.join(', ')}`,
          );
        }
      }
    }
  });

  it('a tool telling the caller to send the state_handle its call gives declares a creation', () => {
    const notes = [stateHandleAnswered.text, lockAnswersStateHandle.text];
    const missing: string[] = [];
    let seen = 0;
    for (const [name, entries] of byName) {
      for (const entry of entries) {
        if (
          !descriptions(entry).some((d) => notes.some((n) => d.includes(n)))
        ) {
          continue;
        }
        seen += 1;
        if (entry.createsState === undefined) missing.push(name);
      }
    }
    assert.ok(seen > 0, 'no description carries the notes: the signal is gone');
    assert.deepEqual([...new Set(missing)], []);
  });

  it('a compact debugger tool declares exactly the operations its state_handle description says open the debug state', () => {
    const OPENS = ' open the debug state when it is omitted';
    let seen = 0;
    for (const [name, entries] of byName) {
      for (const entry of entries) {
        for (const schema of schemas(entry)) {
          const words = schema.shape.state_handle?.description;
          if (words === undefined || !words.includes(OPENS)) continue;
          seen += 1;
          const opening = words.slice(0, words.indexOf(OPENS));
          const named = enumMembers(schema, 'operation').filter((op) =>
            opening.split(/[\s,.]+/).includes(op),
          );
          const declared = entry.createsState;
          assert.ok(
            declared !== undefined && declared !== true,
            `${name}: opens the debug state and declares no operations`,
          );
          assert.equal(declared.argument, 'operation', name);
          assert.deepEqual(
            [...named].sort(),
            declared.values.filter((op) => named.includes(op)).sort(),
            `${name}: ${opening}`,
          );
          // Every declared operation is an opening one where the schema lists it.
          const listed = enumMembers(schema, 'operation');
          for (const op of declared.values) {
            if (listed.includes(op)) assert.ok(named.includes(op), op);
          }
        }
      }
    }
    assert.ok(seen > 0, 'no state_handle says it opens: the signal is gone');
  });

  it('a debugger tool that takes no state_handle declares a creation, unless it begins nothing', () => {
    for (const [name, entries] of byName) {
      for (const entry of entries) {
        if (entry.scriptExcluded !== 'debugger') continue;
        if (entry.toolDefinition.inputSchema.shape.state_handle !== undefined) {
          continue;
        }
        if (DEBUGGER_WITHOUT_HANDLE_BEGINS_NOTHING.has(name)) {
          assert.equal(entry.createsState, undefined, name);
        } else {
          // A start: every call (a full-set tool), or its begin (compact).
          assert.notEqual(entry.createsState, undefined, name);
        }
      }
    }
  });
});

describe('a call that creates state', () => {
  const lock = STATE_CREATING.HandlerLock;
  const entry = (createsState?: HandlerEntry['createsState']) =>
    ({
      toolDefinition: { name: 'Probe' },
      ...(createsState === undefined ? {} : { createsState }),
    }) as HandlerEntry;
  const of = (e: HandlerEntry, args: ToolArgs) =>
    declaredStateCreation(e, args);

  it('a compact tool whose actions differ: the declared one creates state, the other does not, an absent one reads as its default', () => {
    assert.ok(lock !== undefined);
    const e = entry(lock);
    assert.equal(of(e, { action: 'lock' }), true);
    assert.equal(of(e, { action: 'unlock' }), false);
    assert.equal(of(e, {}), true);
    const begin = entry({ argument: 'action', values: ['begin'] });
    assert.equal(of(begin, { action: 'begin' }), true);
    assert.equal(of(begin, { action: 'end' }), false);
    assert.equal(of(begin, {}), false);
  });

  it('true: every call; none declared: no call', () => {
    assert.equal(of(entry(true), {}), true);
    assert.equal(of(entry(), { action: 'begin' }), false);
  });

  it("any call that asks to run in the background creates a run; a long read's default does not decide here", () => {
    assert.equal(
      asksBackground('RuntimeRunProgram', { background: true }),
      true,
    );
    assert.equal(
      asksBackground('RuntimeRunProgram', { background: false }),
      false,
    );
    assert.equal(asksBackground('RuntimeRunProgram', {}), false);
    assert.equal(asksBackground('HandlerGet', { background: true }), true);
    assert.equal(asksBackground('HandlerGet', {}), false);
    // A run part is no read: its `background` is refused on its own.
    assert.equal(
      asksBackground('HandlerGet', {
        background: true,
        object_type: 'UNIT_TEST',
      }),
      false,
    );
    assert.equal(asksBackground('GetClass', { background: true }), false);
    // A tool that takes no `background`: the argument creates nothing.
    assert.equal(callCreatesState(entry(), { background: true }), false);
    assert.equal(callCreatesState(entry(true), {}), true);
  });
});
