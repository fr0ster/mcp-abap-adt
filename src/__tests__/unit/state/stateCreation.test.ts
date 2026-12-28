/**
 * Which calls create caller-visible state (spec §2.1): every registered
 * tool of every set (full, `-ro`, compact, compact `-ro`), on every
 * transport, with and without the data tools, and the resource tools.
 *
 * A maintained table (`stateCreationTable.ts`) decides every tool bound to
 * state — script-excluded or connectionless — and every tool that declares
 * a creation; it is checked against the entries' metadata both ways, so a
 * new state-bound entry decides, and a declaration nobody committed fails.
 * Signals the entries and their sources carry independently of the table
 * check it structurally: a description telling the caller to send the
 * state_handle the call gives (a lock, a batch begin) names a call that
 * creates state; a tool whose handler answers a lock handle
 * (`lockObjectAnswering`, `HeldLockAnswer`) declares a creation whatever
 * its description says; a debugger tool that opens the debug state
 * without a handle — its `state_handle` description says which operations
 * do, or it takes none — is a start. Beside the table, the background rule
 * (`asksBackground`).
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import type * as z from 'zod';
import {
  compactModifyEntries,
  compactRunEntries,
} from '../../../../compact-modify/src/index';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '../../../../compact-readonly-entries/src/index';
import {
  lockAnswersStateHandle,
  stateHandleAnswered,
} from '../../../lib/description/notes';
import type {
  HandlerEntry,
  StateCreatingCalls,
  StateCreation,
  ToolArgs,
} from '../../../lib/handlers/interfaces';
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
import { repositoryRoot } from '../../helpers/repoRoot';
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
      run: compactRunEntries,
    }),
  ],
];
const TRANSPORTS: readonly ServedTransport[] = ['stdio', 'http'];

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

/** An entry's declarations of dispatching calls, as a list; none for `true` or none. */
function callsOf(entry: HandlerEntry): readonly StateCreatingCalls[] {
  const declared = entry.createsState;
  if (declared === undefined || declared === true) return [];
  return Array.isArray(declared) ? declared : [declared as StateCreatingCalls];
}

/** A production source file: its path from the repository root, its text. */
interface Source {
  readonly file: string;
  readonly text: string;
}

/** Every production source: each package's `src` and the root `src`, tests and builds left out. */
function productionSources(): Source[] {
  const root = repositoryRoot(__dirname);
  const roots = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules')
    .map((entry) => path.join(root, entry.name, 'src'))
    .filter((dir) => fs.existsSync(dir));
  const files: Source[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          !['__tests__', '__typechecks__', 'node_modules', 'dist'].includes(
            entry.name,
          )
        ) {
          walk(full);
        }
      } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
        files.push({
          file: path.relative(root, full),
          text: fs.readFileSync(full, 'utf8'),
        });
      }
    }
  };
  for (const dir of [...new Set(roots)]) walk(dir);
  return files;
}

/** What marks a handler that answers a lock handle to its caller. */
const LOCK_ANSWERS = ['lockObjectAnswering(', 'HeldLockAnswer'];

/** The name `text`'s `TOOL_DEFINITION` gives first (`name: '…'`), if it has one. */
function definedName(text: string): string | undefined {
  const definition = text.indexOf('TOOL_DEFINITION');
  if (definition < 0) return undefined;
  const at = text.indexOf("name: '", definition);
  if (at < 0) return undefined;
  const start = at + "name: '".length;
  return text.slice(start, text.indexOf("'", start));
}

/**
 * The tool a handler module serves by its file name (`handle<Tool>.ts`):
 * HandlerWrite's definition is built (`handlerWriteToolDefinition`), so its
 * name is in no `name: '…'` of its module.
 */
function handlerFileTool(file: string): string | undefined {
  const base = path.basename(file, '.ts');
  return base.startsWith('handle') ? base.slice('handle'.length) : undefined;
}

/**
 * The tools whose handler answers a lock handle: each source using a lock
 * answer (`LOCK_ANSWERS`) outside the module that defines it, named by its
 * `TOOL_DEFINITION`'s first `name: '…'` — or, a handler's own module with
 * no definition (HandlerWrite's `lockTargets.ts`), by each handler beside
 * it that imports it (`'./<module>'`), named by its definition or its file
 * (`handlerFileTool`). Plain string search.
 */
function lockAnsweringTools(sources: readonly Source[]): string[] {
  const names: string[] = [];
  for (const { file, text } of sources) {
    if (!LOCK_ANSWERS.some((mark) => text.includes(mark))) continue;
    if (
      text.includes('export function lockObjectAnswering') ||
      text.includes('export interface HeldLockAnswer')
    ) {
      continue;
    }
    const own = definedName(text);
    if (own !== undefined) {
      names.push(own);
      continue;
    }
    const imported = `'./${path.basename(file, '.ts')}'`;
    for (const other of sources) {
      if (path.dirname(other.file) !== path.dirname(file)) continue;
      if (!other.text.includes(imported)) continue;
      const name = definedName(other.text) ?? handlerFileTool(other.file);
      if (name !== undefined) names.push(name);
    }
  }
  return names;
}

/** Of `tools`, those a set registers with an entry that declares no creation. */
function undeclaredOf(
  tools: readonly string[],
  byName: ReadonlyMap<string, readonly HandlerEntry[]>,
): string[] {
  return tools.filter((name) =>
    (byName.get(name) ?? []).some(
      (entry) =>
        entry.createsState === undefined &&
        !servesNoneOf(entry, STATE_CREATING[name]),
    ),
  );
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

/**
 * Whether `entry` lists none of the values `expected` declares on any of
 * its schemas: a half of a joined tool that serves other actions (the
 * read half of HandlerWrite takes no lock), so it declares no creation.
 */
function servesNoneOf(
  entry: HandlerEntry,
  expected: HandlerEntry['createsState'],
): boolean {
  if (expected === undefined) return false;
  const calls = callsOf({ ...entry, createsState: expected });
  if (calls.length === 0) return false;
  return calls.every((declared) =>
    schemas(entry).every((schema) => {
      const members = enumMembers(schema, declared.argument);
      return (
        members.length > 0 &&
        !declared.values.some((value) => members.includes(value))
      );
    }),
  );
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
        if (entry.createsState === undefined && servesNoneOf(entry, expected)) {
          continue;
        }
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
        for (const declared of callsOf(entry))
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
            const when = declared.when;
            if (when === undefined) continue;
            const others = enumMembers(schema, when.argument);
            assert.ok(
              when.values.every((value) => others.includes(value)),
              `${name}: ${when.values.join(', ')} not all in ${others.join(', ')}`,
            );
          }
      }
    }
  });

  it('a tool whose handler answers a lock handle declares a creation, whatever its description says', () => {
    // HandlerWrite's lock is its own module's (lockTargets.ts, no
    // definition of its own): named by handleHandlerWrite.ts, which imports it.
    const tools = lockAnsweringTools(productionSources());
    assert.ok(
      tools.includes('HandlerWrite'),
      `the signal is gone: found ${tools.join(', ')}`,
    );
    assert.deepEqual(undeclaredOf(tools, byName), []);
  });

  it('the lock-answer signal sees a new tool that answers a lock handle and declares nothing', () => {
    const fixture: Source = {
      file: 'fixture/handleFakeLock.ts',
      text: [
        "export const TOOL_DEFINITION = { name: 'FakeLock', description: 'x' };",
        'export async function handleFakeLock(context, args) {',
        "  return lockObjectAnswering(context, args, 'FakeLock', (h) => ({ lock_handle: h }), () => {});",
        '}',
      ].join('\n'),
    };
    const tools = lockAnsweringTools([fixture]);
    assert.deepEqual(tools, ['FakeLock']);
    const undeclared = {
      toolDefinition: { name: 'FakeLock' },
    } as HandlerEntry;
    assert.deepEqual(
      undeclaredOf(tools, new Map([['FakeLock', [undeclared]]])),
      ['FakeLock'],
    );
    assert.deepEqual(
      undeclaredOf(
        tools,
        new Map([['FakeLock', [{ ...undeclared, createsState: true }]]]),
      ),
      [],
    );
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

  it('a compact debugger tool declares exactly the actions its state_handle description says answer the handle', () => {
    // SC10's words: "<the opening actions> answer it when it is omitted".
    const OPENS = ' answer it when it is omitted';
    const HEAD = "The handle of this server's state. ";
    let seen = 0;
    for (const [name, entries] of byName) {
      if (!name.startsWith('HandlerDebug')) continue;
      for (const entry of entries) {
        for (const schema of schemas(entry)) {
          const words = schema.shape.state_handle?.description;
          if (words === undefined || !words.includes(OPENS)) continue;
          seen += 1;
          const from = words.indexOf(HEAD);
          const opening = words.slice(
            from === -1 ? 0 : from + HEAD.length,
            words.indexOf(OPENS),
          );
          const named = enumMembers(schema, 'action').filter((action) =>
            opening.split(/[\s,.]+/).includes(action),
          );
          const declared = callsOf(entry);
          assert.ok(
            declared.length > 0,
            `${name}: answers the debug state's handle and declares no actions`,
          );
          const values = declared.flatMap((calls) => {
            assert.equal(calls.argument, 'action', name);
            // Each opening action is its kind's.
            assert.equal(calls.when?.argument, 'kind', name);
            return calls.values;
          });
          assert.deepEqual(
            [...named].sort(),
            values.filter((action) => named.includes(action)).sort(),
            `${name}: ${opening}`,
          );
          // Every declared action is an opening one where the schema lists it.
          const listed = enumMembers(schema, 'action');
          for (const action of values) {
            if (listed.includes(action))
              assert.ok(named.includes(action), action);
          }
        }
      }
    }
    assert.ok(seen > 0, 'no state_handle says it answers: the signal is gone');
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
  // A declaration whose action may be absent, read as the lock.
  const lock: StateCreation = {
    argument: 'action',
    values: ['lock'],
    absent: 'lock',
  };
  const entry = (createsState?: HandlerEntry['createsState']) =>
    ({
      toolDefinition: { name: 'Probe' },
      ...(createsState === undefined ? {} : { createsState }),
    }) as HandlerEntry;
  const of = (e: HandlerEntry, args: ToolArgs) =>
    declaredStateCreation(e, args);

  it('a compact tool whose actions differ: the declared one creates state, the other does not, an absent one reads as its default', () => {
    const e = entry(lock);
    assert.equal(of(e, { action: 'lock' }), true);
    assert.equal(of(e, { action: 'unlock' }), false);
    assert.equal(of(e, {}), true);
    const begin = entry({ argument: 'action', values: ['begin'] });
    assert.equal(of(begin, { action: 'begin' }), true);
    assert.equal(of(begin, { action: 'end' }), false);
    assert.equal(of(begin, {}), false);
  });

  it("a kind's operations: only with that kind; a list matches any of its declarations", () => {
    const session = entry([
      {
        argument: 'operation',
        values: ['listen'],
        when: { argument: 'kind', values: ['abap'] },
      },
      {
        argument: 'operation',
        values: ['start'],
        when: { argument: 'kind', values: ['amdp'] },
      },
    ]);
    assert.equal(of(session, { operation: 'listen', kind: 'abap' }), true);
    assert.equal(of(session, { operation: 'listen', kind: 'amdp' }), false);
    assert.equal(of(session, { operation: 'start', kind: 'amdp' }), true);
    assert.equal(of(session, { operation: 'start', kind: 'abap' }), false);
    assert.equal(of(session, { operation: 'listen' }), false);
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
    assert.equal(asksBackground('HandlerRead', { background: true }), true);
    assert.equal(asksBackground('HandlerRead', {}), false);
    assert.equal(asksBackground('GetClass', { background: true }), false);
    // A tool that takes no `background`: the argument creates nothing.
    assert.equal(callCreatesState(entry(), { background: true }), false);
    assert.equal(callCreatesState(entry(true), {}), true);
  });
});
