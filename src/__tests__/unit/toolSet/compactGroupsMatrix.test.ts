/**
 * The matrix check of the compact regroup (spec D12, M9; report R§5.4): one
 * generated test over every compact start — profile × set (`ro`, `rw`) ×
 * system kind (`onprem`, `cloud`) × transport (`stdio`, `http`), 72 starts
 * with a deferred logon against the local ADT stand-in; nothing leaves the
 * machine. Each is started twice: with the data tools
 * (`--enable-data-tools`), so that `HandlerGetData` is held to the matrix,
 * and as the default launch, without them. For each start:
 *
 * 1. every tool is one of the 14 (`COMPACT_GROUPS`); a finding of a tool
 *    split over several groups is the group of each action it serves;
 * 2. a group is served if and only if one of its actions (for `HandlerRead`,
 *    one of its types) is open: a declared profile serves a group exactly
 *    where it grants a value of it the launch offers, or holds a tool of it
 *    beside its SAP tools (`heldBeside`) that the launch serves; no group is
 *    served with none; on `full rw` every group serves the actions of its
 *    facts (`ACTION_FACTS`), but those a launch does not have
 *    (`LAUNCH_ONLY`); and every grant of a declared profile is offered by
 *    some `full rw` launch; and, reported until its group moves (T16),
 *    `HandlerRead` on `full rw` serves the types, parts and history parts
 *    the contract expects (`expectedGetTypes`, `GET_KEPT_PARTS`,
 *    `GET_NEW_PARTS`, `historyTypes`);
 * 3. under `ro`, no write is in any enum, the run halves and what changes
 *    only the server's own state allowed (spec R4, `SERVED_UNDER_RO`), and
 *    `HandlerTransport` is not served (D4), `HandlerWrite` only with its
 *    reads (SC14); every
 *    action a group of the 14 serves is one its facts know (fail closed);
 * 4. `readOnlyHint` is set exactly where every action left is a read and
 *    none is ordered (M6); `HandlerRead` and `HandlerGetData`, all reads,
 *    carry it. It recomputes with the facts production uses
 *    (`hintOfActions`), so it guards the wiring — that a registration takes
 *    its hint from the actions it serves — not the facts themselves;
 * 5. no description says a value of its `object_type` enum as a word, and
 *    no parameter text lists types (`descriptionRules.ts`);
 * 6. every call of a use case the start's profile serves is served there;
 * 7. the size (name, description and input schema, in bytes) is at most
 *    the recorded ceiling (R5: the measured value), for the starts with the
 *    data tools;
 *    7a. no field of a closed part is served (D4);
 * 8. core's `tools/list` of the same start is its record (D10);
 * and, of R6, a stdio start's `HandlerSession` offers neither `open` nor
 * `close`.
 *
 * Items 1, 2, 7 and 8 run on the starts with the data tools; items 3–6 and
 * R6 on both.
 *
 * Every item fails on a finding (T24: the regroup is built, report mode
 * gone). Item 2 also holds `full ro` to the whole set under ro (N3): every
 * group but HandlerTransport, each with the reads of its facts and what ro
 * serves beside them; item 1 names a split tool with no action enum under
 * its own name (N4); the held-beside grants are `heldBeside`'s, the record
 * `profileGrants` builds from (N5).
 *
 * `WRITE_COMPACT_CEILINGS=1` records today's sizes of the starts with the
 * data tools as the ceilings in
 * `tests/fixtures/tools/compact-ceilings-data-tools.json`; refused under CI.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { COMPACT_PROFILES } from '../../../../guides/src/compactProfiles';
import { grantOf } from '../../../../guides/src/makeProfiles';
import { heldBeside, toolName } from '../../../../guides/src/profileGrants';
import {
  OWN_WORK,
  USE_CASE_PROFILES,
  type UseCaseProfile,
} from '../../../../guides/src/profileNames';
import { SHIPPED_USE_CASES } from '../../../../guides/src/useCases';
import type {
  UseCase,
  UseCaseCall,
} from '../../../../guides/src/useCases/types';
import { toolFamily } from '../../../../scripts/lib/toolFamilies';
import { isCompactModify } from '../../../lib/access/compactModifyTools';
import { NARROWINGS } from '../../../lib/access/narrowing';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { COMPACT_READ, VERSIONED_KINDS } from '../../../lib/adtProjections';
import { ACTION_FACTS, hintOfActions } from '../../../lib/compact/actionFacts';
import type { CompactObjectType } from '../../../lib/compact/compactObjectTypes';
import { READ_FIELD_TAKES, TRACE_PARTS } from '../../../lib/compact/readGroup';
import {
  compactToolSetsOf,
  coreToolSets,
  tinyProfileOptions,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
  COMPACT_GROUPS,
  type CompactGroup,
  compactGroupOf,
  REGROUPED_INTO,
} from '../../helpers/compactGroups';
import {
  coreDifference,
  coreToolsListFile,
  MATRIX_KINDS,
  MATRIX_PROFILES,
  MATRIX_SETS,
} from '../../helpers/coreToolsList';
import {
  type Frozen,
  listed,
  TRANSPORTS,
  type Transport,
} from '../../helpers/listedTools';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  compactFaults,
  objectTypesOf,
  parameterTextsOf,
  parameterTypeFaults,
  typeEnumsOf,
} from '../descriptions/descriptionRules';

const compactSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

const CEILINGS = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'tools',
  'compact-ceilings-data-tools.json',
);
const writing = process.env.WRITE_COMPACT_CEILINGS === '1';

/** The tools `--enable-data-tools` adds: a default launch serves none of them. */
const DATA_TOOLS: readonly CompactGroup[] = ['HandlerGetData'];

// ------------------------------------------------------------------ starts --

type Profile = (typeof MATRIX_PROFILES)[number];
type SetKind = (typeof MATRIX_SETS)[number];
type Kind = (typeof MATRIX_KINDS)[number];

interface Start {
  readonly profile: Profile;
  readonly set: SetKind;
  readonly kind: Kind;
  readonly transport: Transport;
  /** Whether it serves the data tools (`--enable-data-tools`). */
  readonly data: boolean;
  /** `profile set kind transport`, with `data-tools` where it serves them: the start in words, and its key. */
  readonly where: string;
}

const startOf = (
  profile: Profile,
  set: SetKind,
  kind: Kind,
  transport: Transport,
  data: boolean,
): Start => ({
  profile,
  set,
  kind,
  transport,
  data,
  where: `${profile} ${set} ${kind} ${transport}${data ? ' data-tools' : ''}`,
});

const startsWith = (data: boolean): readonly Start[] =>
  MATRIX_PROFILES.flatMap((profile) =>
    MATRIX_SETS.flatMap((set) =>
      MATRIX_KINDS.flatMap((kind) =>
        TRANSPORTS.map((transport) =>
          startOf(profile, set, kind, transport, data),
        ),
      ),
    ),
  );

const DATA_STARTS = startsWith(true);
const DEFAULT_STARTS = startsWith(false);
const STARTS: readonly Start[] = [...DATA_STARTS, ...DEFAULT_STARTS];

/** The declared profile of `profile`; `undefined` for `full` and `tiny`. */
const declaredOf = (profile: Profile): UseCaseProfile | undefined =>
  USE_CASE_PROFILES.find((each) => each === profile);

// --------------------------------------------------------- reading a tool --

/** A member of a listed value (it came over the wire: outside the type system), or none. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** The string values of the `field` enum of a listed tool's schema; `undefined` where it has no such enum. */
function enumOf(tool: Frozen, field: string): readonly string[] | undefined {
  const property = memberOf(memberOf(tool.inputSchema, 'properties'), field);
  // A field left one value lists it as a `const`, not an `enum`.
  const only = memberOf(property, 'const');
  if (typeof only === 'string') return [only];
  const values = memberOf(property, 'enum');
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === 'string')
    : undefined;
}

/** The field a group dispatches on: the type for HandlerRead, none for HandlerGetData, else the action. */
const dispatchOf = (group: CompactGroup): string | undefined =>
  group === 'HandlerRead'
    ? 'object_type'
    : group === 'HandlerGetData'
      ? undefined
      : 'action';

const hinted = (tool: Frozen): boolean =>
  memberOf(tool.annotations, 'readOnlyHint') === true;

const sizeOf = (tools: readonly Frozen[]): number =>
  tools.reduce(
    (sum, tool) =>
      sum +
      Buffer.byteLength(tool.name) +
      Buffer.byteLength(tool.description ?? '') +
      Buffer.byteLength(JSON.stringify(tool.inputSchema)),
    0,
  );

// ---------------------------------------------------------------- item 2 --

/**
 * The actions of a group that only some launches have: each with the one
 * transport or kind it is served on. On `full rw` every other action of a
 * group's facts is served on every launch.
 */
const LAUNCH_ONLY: Partial<
  Record<
    CompactGroup,
    Readonly<
      Record<
        string,
        {
          readonly transport?: Transport;
          readonly kind?: Kind;
          /** Served only beside a profile switch, which `full` has none of. */
          readonly switched?: true;
        }
      >
    >
  >
> = {
  // The long session is Streamable HTTP's; the leftover sessions stdio's (spec R6).
  HandlerSession: {
    open: { transport: 'http' },
    close: { transport: 'http' },
    leftover_list: { transport: 'stdio' },
    leftover_logoff: { transport: 'stdio' },
  },
  // The run log, the modified objects and the branch info are cloud's, the branch switch on premise's.
  HandlerAbapGit: {
    modified_objects: { kind: 'cloud' },
    error_log: { kind: 'cloud' },
    switch_branch: { kind: 'onprem' },
  },
  // The switch of the tool profile: none under `full` (spec §7, T12).
  HandlerHelp: { use_profile: { switched: true } },
};

/** The actions of its facts `group` serves on the launch of `start`. */
function actionsOn(group: CompactGroup, start: Start): readonly string[] {
  const only = LAUNCH_ONLY[group] ?? {};
  return [...(ACTION_FACTS.get(group)?.keys() ?? [])].filter((action) => {
    const on = only[action];
    return (
      on === undefined ||
      ((on.transport === undefined || on.transport === start.transport) &&
        (on.kind === undefined || on.kind === start.kind) &&
        (on.switched === undefined || start.profile !== 'full'))
    );
  });
}

/**
 * HandlerRead's types on `full rw` after T16 (spec SC15, T10 N2): today's
 * family on the launch's kind minus the §8 removals, plus the types it
 * gains.
 */
const GET_REMOVED_TYPES: readonly CompactObjectType[] = [
  'UNIT_TEST',
  'CDS_UNIT_TEST',
  'LOCAL_TEST_CLASS',
  'LOCAL_TYPES',
  'LOCAL_DEFINITIONS',
  'LOCAL_MACROS',
];

/**
 * The types HandlerRead gains: TRANSACTION from HandlerRepository, two kinds
 * read through their history alone, and the profiler traces (T20b).
 */
const GET_NEW_TYPES: readonly CompactObjectType[] = [
  'TRANSACTION',
  'TRANSFORMATION',
  'ACCESS_CONTROL',
  'RUNTIME_PROFILE',
];

const expectedGetTypes = (kind: Kind): readonly string[] => [
  ...COMPACT_READ[kind].filter(
    (type) => !GET_REMOVED_TYPES.some((removed) => removed === type),
  ),
  ...GET_NEW_TYPES,
];

/** HandlerRead's parts that stay (§8 drops contents, node_structure, virtual_folders and the activation parts). */
const GET_KEPT_PARTS: Readonly<Record<Kind, readonly string[]>> = {
  onprem: [
    'source',
    'metadata',
    'urls',
    'fields',
    'layout',
    'schema',
    'object_structure',
    'size',
    'enhancements',
    'action_log',
    'main_programs',
    'draft',
  ],
  cloud: [
    'source',
    'metadata',
    'urls',
    'fields',
    'object_structure',
    'size',
    'enhancements',
    'action_log',
    'main_programs',
    'draft',
  ],
};

/** The parts HandlerRead gains from HandlerGetPartial, HandlerVersionHistory and the profiler reads (T20b). */
const GET_NEW_PARTS = [
  'outline',
  'elements',
  'versions',
  'version_source',
  'version_diff',
  ...TRACE_PARTS,
] as const;

const expectedGetParts = (kind: Kind): readonly string[] => [
  ...GET_KEPT_PARTS[kind],
  ...GET_NEW_PARTS,
];

/**
 * The types that read the history parts (C4): each version kind upper-cased,
 * `enhancement` as ENHANCEMENT_IMPLEMENTATION (the same api).
 */
const historyTypes = (kind: Kind): readonly string[] =>
  VERSIONED_KINDS[kind].map((versioned) =>
    versioned === 'enhancement'
      ? 'ENHANCEMENT_IMPLEMENTATION'
      : versioned.toUpperCase(),
  );

/** The grants a declared profile holds beside its SAP tools (`heldBeside`, what `profileGrants` adds). */
const HELD_BESIDE: readonly string[] = Object.values(
  heldBeside('compact'),
).flat();

// ---------------------------------------------------------------- item 3 --

/** Why an action that changes something is still served under `ro`. */
type RoReason =
  | 'runs code (spec R4)'
  | 'changes only the server state'
  | "writes the server's own resource, no SAP object changes"
  | 'changes only the debugger state';

/** Each of `actions`, for `why`. */
const each = (
  actions: readonly string[],
  why: RoReason,
): Readonly<Record<string, RoReason>> =>
  Object.fromEntries(actions.map((action) => [action, why]));

/**
 * The actions of the 14 that change something and are still served under
 * `ro` (ro: no development object in the system changes), each with why.
 * Every one is an action of its group's facts that is no read (checked).
 */
const SERVED_UNDER_RO: Partial<
  Record<CompactGroup, Readonly<Record<string, RoReason>>>
> = {
  HandlerRun: each(
    ['run', 'schedule', 'unit_run', 'atc_run'],
    'runs code (spec R4)',
  ),
  HandlerScript: each(
    ['run', 'stop', 'run_discard'],
    'changes only the server state',
  ),
  // The resources are the server's (2026-12-27): no SAP object changes.
  HandlerResource: {
    write: "writes the server's own resource, no SAP object changes",
    discard: 'changes only the server state',
  },
  HandlerHelp: { use_profile: 'changes only the server state' },
  HandlerSession: each(
    ['open', 'close', 'leftover_logoff'],
    'changes only the server state',
  ),
  HandlerDebug: each(
    [
      'check_listener',
      'listen',
      'stop_listener',
      'attach',
      'detach_debugger',
      'terminate_debuggee',
      'terminate_debugger',
      'set_debugger_settings',
      'start',
      'get_events',
      'stop',
      'delete_debuggee',
      'end',
      'step_into',
      'step_over',
      'step_return',
      'step_continue',
      'step_run_to_line',
      'step_jump_to_line',
      'set_stack_position',
      'set_breakpoints',
      'sync_breakpoints',
      'list_breakpoints',
      'delete_breakpoint',
      'create_watchpoint',
      'list_watchpoints',
      'delete_watchpoint',
      'get_stack',
      'get_variables',
      'get_child_variables',
      'get_memory_sizes',
      'create_memory_snapshot',
      'set_variable_value',
      'get_data_preview',
      'batch_begin',
      'batch_end',
      'batch_answers',
    ],
    'changes only the debugger state',
  ),
};

/** Whether `action` (absent: the tool whole) of `tool` may be served under `ro` although it changes something. */
function servedUnderRo(tool: string, action?: string): boolean {
  const group = compactGroupOf(tool);
  if (group === undefined) return false;
  return action !== undefined && SERVED_UNDER_RO[group]?.[action] !== undefined;
}

// ------------------------------------------------------------- use cases --

const family = toolFamily('compact');

/** The calls a start must serve. */
function callsOf(
  start: Start,
): readonly { readonly useCase: UseCase; readonly call: UseCaseCall }[] {
  const declared = declaredOf(start.profile);
  const forLaunch = (call: UseCaseCall): boolean =>
    (call.system === undefined || call.system === start.kind) &&
    (start.data || !DATA_TOOLS.some((tool) => tool === call.tool));
  const calls: { useCase: UseCase; call: UseCaseCall }[] = [];
  for (const useCase of SHIPPED_USE_CASES) {
    for (const call of useCase.compact) {
      if (!forLaunch(call)) continue;
      // A call is made on the whole set, and on `ro` for work that changes no development object.
      const work = call.profile ?? useCase.group;
      const onThisSet = start.set === 'rw' || work !== 'development';
      const ours =
        onThisSet &&
        (start.profile === 'full' ||
          (declared !== undefined && work === declared));
      // A script's call is granted by no profile: the whole set serves it.
      if (ours && (start.profile === 'full' || call.inScript !== true)) {
        calls.push({ useCase, call });
      }
    }
  }
  return calls;
}

/** The tools of the user's own work, which every profile shows wherever the whole set serves them. */
const OWN_WORK_TOOLS: readonly string[] = [
  ...new Set(
    SHIPPED_USE_CASES.filter(({ group }) => group === OWN_WORK).flatMap(
      (useCase) => useCase.compact.map(({ tool }) => tool),
    ),
  ),
];

/** Whether `tools` serve `member` (`Tool` or `Tool.value`): the tool, and the value on its dispatch field. */
function serves(tools: readonly Frozen[], member: string): boolean {
  const name = toolName(member);
  const tool = tools.find((each) => each.name === name);
  if (tool === undefined) return false;
  const field = family.tools.get(name)?.field;
  if (field === undefined) return true;
  const values = enumOf(tool, field) ?? [];
  if (member === name) return values.length > 0;
  const value = member.slice(name.length + 1);
  const dot = value.indexOf('.');
  if (dot === -1) return values.includes(value);
  // A pair (`HandlerWrite.update.CLASS`): the action, and the object type
  // or a code it takes beside it.
  const types = enumOf(tool, 'object_type') ?? [];
  const codes = enumOf(tool, 'object_adt_type') ?? [];
  const second = value.slice(dot + 1);
  return (
    values.includes(value.slice(0, dot)) &&
    (types.includes(second) || codes.includes(second))
  );
}

// ------------------------------------------------------------------ matrix --

let standIn: AdtStandIn;
const savedEnv = { ...process.env };
const listings = new Map<string, readonly Frozen[]>();

/** What `start` lists; every start is listed before any case runs. */
function listingOf(start: Start): readonly Frozen[] {
  const tools = listings.get(start.where);
  assert.ok(tools !== undefined, `${start.where} was not listed`);
  return tools;
}

/** The start of the whole set on the same launch as `start`, on `set` (its own by default). */
const fullOf = (start: Start, set: SetKind = start.set): readonly Frozen[] =>
  listingOf(startOf('full', set, start.kind, start.transport, start.data));

before(async () => {
  standIn = await adtStandIn();
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('SAP_') || name.startsWith('MCP_')) {
      delete process.env[name];
    }
  }
  for (const start of STARTS) {
    resetProcessLatchForTests();
    listings.set(
      start.where,
      await listed(
        compactSets,
        start.transport,
        start.kind,
        start.set,
        start.profile,
        standIn.url,
        start.data ? ['--enable-data-tools'] : [],
      ),
    );
  }
});
after(async () => {
  await standIn.close();
  process.env = { ...savedEnv };
  resetProcessLatchForTests();
});

describe('compact groups matrix (profile × set × kind × transport)', () => {
  it('makes the 72 starts twice, each listing tools', () => {
    assert.equal(DATA_STARTS.length, 72);
    assert.equal(DEFAULT_STARTS.length, 72);
    assert.equal(new Set(STARTS.map(({ where }) => where)).size, 144);
    for (const start of STARTS) {
      assert.ok(listingOf(start).length > 0, `${start.where} lists nothing`);
    }
  });

  it('knows the facts of every group that has actions, and of no other tool', () => {
    for (const name of ACTION_FACTS.keys()) {
      assert.ok(
        compactGroupOf(name) !== undefined,
        `${name} is none of the 14`,
      );
    }
    for (const group of COMPACT_GROUPS) {
      assert.equal(
        ACTION_FACTS.has(group),
        dispatchOf(group) === 'action',
        `${group}: facts of its actions`,
      );
    }
  });

  it('allows under ro only actions of the facts that are no read, and limits only actions of the facts to a launch', () => {
    const faults: string[] = [];
    for (const group of COMPACT_GROUPS) {
      const facts = ACTION_FACTS.get(group);
      for (const action of Object.keys(SERVED_UNDER_RO[group] ?? {})) {
        const of = facts?.get(action);
        if (of === undefined) faults.push(`${group}.${action}: no fact`);
        else if (of.read) faults.push(`${group}.${action}: a read`);
      }
      for (const action of Object.keys(LAUNCH_ONLY[group] ?? {})) {
        if (facts?.get(action) === undefined) {
          faults.push(`${group}.${action}: limited to a launch, no fact`);
        }
      }
    }
    assert.deepEqual(faults, []);
  });

  for (const declared of USE_CASE_PROFILES) {
    it(`${declared}: 2. every grant of a group is offered by full rw`, () => {
      const faults: string[] = [];
      const fullRw = DATA_STARTS.filter(
        ({ profile, set }) => profile === 'full' && set === 'rw',
      ).map(listingOf);
      for (const grant of COMPACT_PROFILES[declared]) {
        const group = compactGroupOf(toolName(grant));
        if (group === undefined) continue;
        const offered = fullRw.some((tools) => {
          const tool = tools.find(({ name }) => name === group);
          const field = dispatchOf(group);
          if (tool === undefined) return false;
          if (grant === group || field === undefined) return true;
          const value = grant.slice(group.length + 1).split('.')[0] ?? '';
          return (enumOf(tool, field) ?? []).includes(value);
        });
        if (!offered) {
          faults.push(
            `${group}: grants ${grant}, which no full rw launch offers`,
          );
        }
      }
      assert.deepEqual(faults, []);
    });
  }

  const ceilings: { [where: string]: number } = writing
    ? {}
    : JSON.parse(fs.readFileSync(CEILINGS, 'utf8'));

  for (const start of STARTS) {
    const { where } = start;

    if (start.data) {
      it(`${where}: 1. every tool is one of the 14`, () => {
        const faults: string[] = [];
        for (const tool of listingOf(start)) {
          if (compactGroupOf(tool.name) !== undefined) continue;
          const into = REGROUPED_INTO[tool.name];
          const push = (group: string, text: string) =>
            faults.push(`${group}: ${text}`);
          if (into === undefined) {
            push(tool.name, `serves ${tool.name}, of no group`);
          } else if (typeof into === 'string') {
            push(into, `serves ${tool.name}`);
          } else {
            const byGroup = new Map<string, string[]>();
            for (const action of enumOf(tool, 'action') ?? []) {
              const group = into[action] ?? tool.name;
              byGroup.set(group, [...(byGroup.get(group) ?? []), action]);
            }
            // A split tool with no action enum is a finding of its own (N4).
            if (byGroup.size === 0) {
              push(tool.name, `serves ${tool.name} with no action enum`);
            }
            for (const [group, actions] of byGroup) {
              push(group, `serves ${tool.name} ${actions.join(', ')}`);
            }
          }
        }
        assert.deepEqual(faults, []);
      });

      it(`${where}: 2. a group is served iff one of its actions is open`, () => {
        const tools = listingOf(start);
        const faults: string[] = [];
        const report = (group: CompactGroup, text: string) =>
          faults.push(`${group}: ${text}`);
        for (const tool of tools) {
          const group = compactGroupOf(tool.name);
          const field = group === undefined ? undefined : dispatchOf(group);
          if (group === undefined || field === undefined) continue;
          if ((enumOf(tool, field) ?? []).length === 0) {
            report(group, `serves ${group} with no ${field} open`);
          }
        }
        // The whole set: every group, with the actions of its facts this launch has.
        if (start.profile === 'full' && start.set === 'rw') {
          for (const group of COMPACT_GROUPS) {
            const tool = tools.find(({ name }) => name === group);
            if (tool === undefined) {
              report(group, `does not serve ${group}`);
              continue;
            }
            if (group === 'HandlerRead') {
              const types = enumOf(tool, 'object_type') ?? [];
              const parts = enumOf(tool, 'part') ?? [];
              const differ = (
                what: string,
                served: readonly string[],
                wanted: readonly string[],
              ) => {
                const missing = wanted.filter((v) => !served.includes(v));
                const extra = served.filter((v) => !wanted.includes(v));
                if (missing.length > 0) {
                  report(
                    group,
                    `serves ${group} without ${what} ${missing.join(', ')}`,
                  );
                }
                if (extra.length > 0) {
                  report(
                    group,
                    `serves ${group} with ${what} ${extra.join(', ')}, which go (§8)`,
                  );
                }
              };
              differ('types', types, expectedGetTypes(start.kind));
              differ('parts', parts, expectedGetParts(start.kind));
              const partsOf = NARROWINGS.get('HandlerRead')?.parts;
              const unread = historyTypes(start.kind).filter(
                (type) =>
                  !(partsOf?.(start.kind, type) ?? []).includes('versions'),
              );
              if (unread.length > 0) {
                report(
                  group,
                  `serves ${group} with no history parts on ${unread.join(', ')}`,
                );
              }
              continue;
            }
            if (dispatchOf(group) !== 'action') continue;
            const served = enumOf(tool, 'action') ?? [];
            const wanted = actionsOn(group, start);
            const missing = wanted.filter((action) => !served.includes(action));
            const extra = served.filter((action) => !wanted.includes(action));
            if (missing.length > 0) {
              report(group, `serves ${group} without ${missing.join(', ')}`);
            }
            if (extra.length > 0) {
              report(
                group,
                `serves ${group} with ${extra.join(', ')}, which this launch has not`,
              );
            }
          }
        }
        // The whole set under ro (N3): every group of the 14 but
        // HandlerTransport, with the reads of its facts and what ro serves
        // beside them (SERVED_UNDER_RO); HandlerWrite with its reads alone.
        if (start.profile === 'full' && start.set === 'ro') {
          for (const group of COMPACT_GROUPS) {
            const tool = tools.find(({ name }) => name === group);
            if (group === 'HandlerTransport') {
              if (tool !== undefined) report(group, `serves ${group}`);
              continue;
            }
            if (tool === undefined) {
              report(group, `does not serve ${group}`);
              continue;
            }
            if (dispatchOf(group) !== 'action') continue;
            const served = enumOf(tool, 'action') ?? [];
            const wanted = actionsOn(group, start).filter(
              (action) =>
                ACTION_FACTS.get(group)?.get(action)?.read === true ||
                servedUnderRo(group, action),
            );
            const missing = wanted.filter((action) => !served.includes(action));
            const extra = served.filter((action) => !wanted.includes(action));
            if (missing.length > 0) {
              report(group, `serves ${group} without ${missing.join(', ')}`);
            }
            if (extra.length > 0) {
              report(
                group,
                `serves ${group} with ${extra.join(', ')}, which ro does not`,
              );
            }
          }
        }
        const declared = declaredOf(start.profile);
        const tiny =
          start.profile === 'tiny'
            ? tinyProfileOptions(start.transport).modelCeiling
            : undefined;
        if (declared === undefined && tiny === undefined) {
          assert.deepEqual(faults, []);
          return;
        }
        const grants = declared === undefined ? [] : COMPACT_PROFILES[declared];
        const full = fullOf(start);
        for (const group of COMPACT_GROUPS) {
          const inFull = full.find(({ name }) => name === group);
          const field = dispatchOf(group);
          const offered =
            inFull === undefined || field === undefined
              ? []
              : (enumOf(inFull, field) ?? []);
          // A grant opens its group where full of this launch offers its
          // value; the held-beside grants are counted the same way, so the
          // long session's open and close open nothing on stdio.
          const opens = (grant: string): boolean =>
            toolName(grant) === group &&
            (grant === group ||
              offered.includes(
                grant.slice(group.length + 1).split('.')[0] ?? '',
              ));
          const open =
            inFull !== undefined &&
            (tiny !== undefined
              ? tiny.has(group)
              : HELD_BESIDE.some(opens) || grants.some(opens));
          const served = tools.some(({ name }) => name === group);
          if (served && !open) {
            report(
              group,
              `serves ${group}, which the profile opens nothing of on this launch`,
            );
          }
          if (open && !served) {
            report(
              group,
              `does not serve ${group}, which the profile opens on this launch`,
            );
          }
        }
        assert.deepEqual(faults, []);
      });
    }

    it(`${where}: 3. under ro, no write is in any enum; every action of the 14 is known`, () => {
      const faults: string[] = [];
      for (const tool of listingOf(start)) {
        const group = compactGroupOf(tool.name);
        const actions = enumOf(tool, 'action');
        // Fail closed: an action the facts do not know is refused on every start.
        if (group !== undefined) {
          for (const action of actions ?? []) {
            if (ACTION_FACTS.get(group)?.get(action) === undefined) {
              faults.push(`${group}.${action} is no action of its facts`);
            }
          }
        }
        if (start.set !== 'ro') continue;
        if (group === 'HandlerTransport') {
          faults.push(`${group} is served under ro`);
        }
        // HandlerWrite under ro serves its reads alone (SC14).
        if (group === 'HandlerWrite') {
          for (const action of actions ?? []) {
            if (ACTION_FACTS.get(group)?.get(action)?.read !== true) {
              faults.push(`${group}.${action} is served under ro`);
            }
          }
          continue;
        }
        if (actions === undefined) {
          if (isCompactModify(tool.name) && !servedUnderRo(tool.name)) {
            faults.push(`${tool.name} writes`);
          }
          continue;
        }
        for (const action of actions) {
          if (
            isCompactModify(tool.name, action) &&
            !servedUnderRo(tool.name, action)
          ) {
            faults.push(`${tool.name}.${action} writes`);
          }
        }
      }
      assert.deepEqual(faults, []);
    });

    if (start.profile === 'full') {
      it(`${where}: 4b. HandlerRead and HandlerTest are hinted read-only, HandlerRun is served and is not`, () => {
        const tools = listingOf(start);
        const named = (name: string) =>
          tools.find((tool) => tool.name === name);
        for (const name of ['HandlerRead', 'HandlerTest']) {
          const tool = named(name);
          assert.ok(tool !== undefined, name);
          assert.equal(hinted(tool), true, name);
        }
        // ro serves the runs too: a run changes no development object.
        const run = named('HandlerRun');
        assert.ok(run !== undefined, 'HandlerRun');
        assert.equal(hinted(run), false);
        assert.deepEqual(enumOf(run, 'action'), [
          'run',
          'schedule',
          'unit_run',
          'atc_run',
        ]);
      });
    }

    it(`${where}: 4. readOnlyHint follows the actions left (M6)`, () => {
      const faults: string[] = [];
      for (const tool of listingOf(start)) {
        const group = compactGroupOf(tool.name);
        if (group === undefined) continue;
        const expected =
          dispatchOf(group) === 'action'
            ? hintOfActions(group, [enumOf(tool, 'action') ?? []])
            : true;
        if (hinted(tool) !== expected) {
          faults.push(
            `${group}: readOnlyHint is ${hinted(tool)}, its actions say ${expected}`,
          );
        }
      }
      assert.deepEqual(faults, []);
    });

    it(`${where}: 5. no description says an enum value as a word`, () => {
      const faults: string[] = [];
      for (const tool of listingOf(start)) {
        for (const fault of compactFaults(
          tool.name,
          tool.description ?? '',
          objectTypesOf(tool.inputSchema),
        )) {
          faults.push(`${tool.name}: ${fault}`);
        }
        const enums = typeEnumsOf(tool.inputSchema);
        const texts: Array<readonly [string, string]> = [];
        parameterTextsOf(tool.inputSchema, tool.name, texts);
        for (const [at, text] of texts) {
          for (const fault of parameterTypeFaults(text, enums)) {
            faults.push(`${at}: ${fault}`);
          }
        }
      }
      assert.deepEqual(faults, []);
    });

    it(`${where}: 6. every use case's call is served`, () => {
      const tools = listingOf(start);
      const faults: string[] = [];
      for (const { useCase, call } of callsOf(start)) {
        const member = grantOf(family, useCase, call);
        if (!serves(tools, member)) {
          faults.push(`the use case ${useCase.name} calls ${member}`);
        }
      }
      // The user's own work is shown under every profile and set, wherever the whole set serves it.
      const fullRw = fullOf(start, 'rw');
      for (const tool of OWN_WORK_TOOLS) {
        if (serves(fullRw, tool) && !serves(tools, tool)) {
          faults.push(`the user's own work calls ${tool}`);
        }
      }
      assert.deepEqual([...new Set(faults)], []);
    });

    it(`${where}: R6. a stdio HandlerSession offers neither open nor close`, () => {
      if (start.transport !== 'stdio') return;
      const session = listingOf(start).find(
        ({ name }) => name === 'HandlerSession',
      );
      const actions =
        session === undefined ? [] : (enumOf(session, 'action') ?? []);
      assert.deepEqual(
        actions.filter((action) => action === 'open' || action === 'close'),
        [],
      );
    });

    if (!start.data) continue;

    if (!writing) {
      it(`${where}: 7. the size is at most its ceiling`, () => {
        const ceiling = ceilings[where];
        assert.ok(
          typeof ceiling === 'number',
          `${where}: no ceiling recorded (WRITE_COMPACT_CEILINGS=1)`,
        );
        const size = sizeOf(listingOf(start));
        assert.ok(
          size <= ceiling,
          `${where}: lists ${size} bytes, above its ceiling of ${ceiling}`,
        );
      });
    }

    it(`${where}: 7a. no field of a closed part is served (D4)`, () => {
      const read = listingOf(start).find(({ name }) => name === 'HandlerRead');
      if (read === undefined) return;
      const types = enumOf(read, 'object_type') ?? [];
      const parts = enumOf(read, 'part') ?? [];
      const properties = memberOf(read.inputSchema, 'properties');
      const fields =
        typeof properties === 'object' && properties !== null
          ? Object.keys(properties)
          : [];
      const closed = fields.filter((field) => {
        const takes = Object.entries(READ_FIELD_TAKES).find(
          ([name]) => name === field,
        )?.[1];
        if (takes === undefined) return false;
        const partOpen =
          takes.parts === undefined ||
          takes.parts.some((part) => parts.includes(part));
        const typeOpen =
          takes.types === undefined ||
          takes.types.some((type) => types.includes(type));
        return !(partOpen && typeOpen);
      });
      assert.deepEqual(closed, []);
    });

    it(`${where}: 8. core's tools/list is its record`, async () => {
      resetProcessLatchForTests();
      const now = await listed(
        coreToolSets,
        start.transport,
        start.kind,
        start.set,
        start.profile,
        standIn.url,
      );
      assert.ok(now.length > 0, 'a start that lists nothing proves nothing');
      assert.equal(
        coreDifference(
          now,
          coreToolsListFile(
            start.profile,
            start.set,
            start.kind,
            start.transport,
          ),
          where,
        ),
        undefined,
        `${where}: core's tools/list moved`,
      );
    });
  }

  // A write-only step: registered only when recording, so no run can pass it vacuously.
  if (writing)
    it('records the sizes of today, with the data tools, as the ceilings', () => {
      assert.equal(process.env.CI, undefined, 'refused under CI');
      const sizes: { [where: string]: number } = {};
      for (const start of DATA_STARTS) {
        sizes[start.where] = sizeOf(listingOf(start));
      }
      fs.writeFileSync(CEILINGS, `${JSON.stringify(sizes, undefined, 2)}\n`);
    });
});
