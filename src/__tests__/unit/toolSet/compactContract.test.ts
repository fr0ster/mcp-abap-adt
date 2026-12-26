/**
 * The compact tool contract (spec §12, task T12a), held to every group at
 * every matrix start: profile × set × kind × transport, each with and
 * without the data tools — the starts of `compactGroupsMatrix.test.ts`,
 * listed against the local ADT stand-in, nothing leaving the machine.
 *
 * A group that has moved to the contract (`MOVED_CONTRACTS`) is enforced:
 * its listed schema is what its contract builds for the actions open there
 * (§12.3, §12.4) and every shared name is the shared module's declaration
 * (§12.2); its contract agrees with `ACTION_FACTS` (§12.5) and the batch
 * table (§12.6); a field an action needs is refused at run time in SC12's
 * words. Every other listed tool — today's tools and the groups not yet
 * moved — is checked by the rules a listing alone shows, and its findings
 * are reported, not failed (the matrix's report mode): one todo per tool,
 * with the task its move is (`GROUP_TASK`). That list is the work each
 * group task inherits.
 *
 * What the type of `CompactGroupContract` already holds (a shared name as an
 * own field, a field declared nowhere, an action without facts) is proved by
 * `src/__typechecks__/compactContract.ts`, not here.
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
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { ACTION_FACTS } from '../../../lib/compact/actionFacts';
import { FIELD_TEXTS } from '../../../lib/compact/fieldTexts';
import {
  type ExceptionGroup,
  SHARED_EXCEPTIONS,
} from '../../../lib/compact/objectContract';
import { COMPACT_STATE_HANDLE_WORDS } from '../../../lib/compact/ownFields';
import {
  fieldPrefix,
  isSharedEnumName,
  isSharedFieldName,
  requiredForWords,
  type SharedFieldName,
  sharedJsonTypeOf,
  sharedValuesOf,
} from '../../../lib/compact/sharedFields';
import { compactToolSetsOf } from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import {
  COMPACT_GROUPS,
  type CompactGroup,
  compactGroupOf,
  GROUP_TASK,
  MOVED_CONTRACTS,
  REGROUPED_INTO,
} from '../../helpers/compactGroups';
import {
  MATRIX_KINDS,
  MATRIX_PROFILES,
  MATRIX_SETS,
} from '../../helpers/coreToolsList';
import { type Frozen, listed, TRANSPORTS } from '../../helpers/listedTools';
import { repositoryRoot } from '../../helpers/repoRoot';

const compactSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

const SHARED_TEXTS = FIELD_TEXTS.common.contract;

// ------------------------------------------------------------------ starts --

interface Start {
  readonly where: string;
  readonly profile: (typeof MATRIX_PROFILES)[number];
  readonly set: (typeof MATRIX_SETS)[number];
  readonly kind: (typeof MATRIX_KINDS)[number];
  readonly transport: (typeof TRANSPORTS)[number];
  readonly data: boolean;
}

const STARTS: readonly Start[] = [true, false].flatMap((data) =>
  MATRIX_PROFILES.flatMap((profile) =>
    MATRIX_SETS.flatMap((set) =>
      MATRIX_KINDS.flatMap((kind) =>
        TRANSPORTS.map((transport) => ({
          where: `${profile} ${set} ${kind} ${transport}${data ? ' data-tools' : ''}`,
          profile,
          set,
          kind,
          transport,
          data,
        })),
      ),
    ),
  ),
);

// --------------------------------------------------------- reading a tool --

/** A member of a listed value (from the wire: outside the type system), or none. */
function memberOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/** A listed value as a record of its members, or none. */
function recordOf(value: unknown): Readonly<Record<string, unknown>> {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(Object.entries(value));
}

const stringsOf = (value: unknown): readonly string[] =>
  Array.isArray(value)
    ? value.filter((each): each is string => typeof each === 'string')
    : [];

const textOf = (property: unknown): string => {
  const text = memberOf(property, 'description');
  return typeof text === 'string' ? text : '';
};

/** The JSON type of a listed property, through an optional's `anyOf` none: zod lists it flat. */
const typeOf = (property: unknown): string => {
  const type = memberOf(property, 'type');
  return typeof type === 'string' ? type : 'none';
};

// ---------------------------------------------------------------- the rules --

/** A field name in snake_case: lower-case letters, digits and `_`, a letter first. */
function snakeCase(name: string): boolean {
  const first = name.charAt(0);
  return (
    first >= 'a' &&
    first <= 'z' &&
    [...name].every(
      (char) =>
        (char >= 'a' && char <= 'z') ||
        (char >= '0' && char <= '9') ||
        char === '_',
    )
  );
}

/**
 * The names the contract retires everywhere (SC2–SC13), each with what
 * replaces it: matched by the field's own name, at any depth.
 */
const RETIRED: Readonly<Record<string, string>> = {
  function_group_name: 'parent_name (SC3)',
  parentName: 'parent_name (SC3)',
  container: 'parent_type (SC3)',
  message_class_name: 'parent_name (SC3)',
  include_name: 'object_name (SC2, SC4)',
  maxResults: 'max_results (SC7)',
  class_include: 'include (SC4)',
};

/**
 * The names retired in one group (SC2, SC3, SC7, SC11, SC13), by path (an
 * item field as `objects[].name`): every tool held to the group's rules.
 * `name` and `view` are retired only where they collide (Get, Object).
 */
const RETIRED_IN: Partial<
  Record<CompactGroup, Readonly<Record<string, string>>>
> = {
  HandlerGet: {
    name: 'unit_name (SC13)',
    view: 'outline_view (SC13)',
    parent: 'element_parent (SC3)',
    max_results: 'goes with PACKAGE contents (SC7)',
    run_id: 'goes with the activation parts (SC11)',
    with_long_polling: 'goes with the activation parts (SC11)',
    program: 'parent_name (SC3)',
    program_name: 'object_name (SC2)',
  },
  HandlerObject: { name: 'object_name (SC13)' },
};

/**
 * The names retired in one of today's tools, by path: a rename its group
 * does not make in its other tools (SC1, SC3, SC4, SC9, SC13).
 */
const RETIRED_AT: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  FindTool: { action: 'task (SC13)' },
  HandlerGetPartial: { include: 'program_include (SC4)' },
  HandlerUpdatePartial: {
    include:
      "include for a class's local include, program_include for an include of a program or function group (SC4)",
  },
  HandlerActivate: {
    'objects[].type': 'objects[].object_adt_type (SC1, SC9)',
    'objects[].name': 'objects[].object_name (SC9)',
  },
  HandlerRepository: {
    parent_type:
      'object_type: object_list names the object whose list is read (SC3)',
    parent_name:
      'object_name: object_list names the object whose list is read (SC3)',
    'objects[].type': 'objects[].object_type (SC9)',
    'objects[].name': 'objects[].object_name (SC9)',
    'objects[].parent_type':
      'dropped: an item is {object_type, object_name} (SC9)',
    'objects[].parent_name':
      'dropped: an item is {object_type, object_name} (SC9)',
  },
  HandlerSystem: {
    'atc_objects[].type':
      'atc_objects[].object_type, in the compact vocabulary (SC1)',
    'atc_objects[].function_group': 'atc_objects[].parent_name (SC3)',
    'atc_objects[].include_kind': 'atc_objects[].include (SC4)',
  },
};

/** A rename for one action of a field the tool's other actions keep, by tool and path. */
const MOVED_FOR: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  HandlerSystem: {
    object_name:
      "search_object's mask goes in query; where_used keeps object_name (SC2)",
  },
};

/** The group whose rules `tool` is held to: itself, or the one it moves into (its first, for a split tool). */
function groupFor(tool: string): CompactGroup | undefined {
  const own = compactGroupOf(tool);
  if (own !== undefined) return own;
  const into = REGROUPED_INTO[tool];
  if (into === undefined) return undefined;
  if (typeof into === 'string') return into;
  const [first] = Object.values(into);
  return first;
}

/** Whether `group` is one the shared table lists exceptions of. */
function isExceptionGroup(
  group: CompactGroup | undefined,
): group is ExceptionGroup {
  return group !== undefined && Object.hasOwn(SHARED_EXCEPTIONS, group);
}

/** Whether `field` of `group` is a listed exception (`SHARED_EXCEPTIONS`), at any depth. */
function isException(group: CompactGroup | undefined, field: string): boolean {
  return (
    isExceptionGroup(group) && Object.hasOwn(SHARED_EXCEPTIONS[group], field)
  );
}

/** The words a shared field's text ends with, whatever prefix the actions give it. */
function sharedEnding(name: SharedFieldName): string | undefined {
  switch (name) {
    case 'background':
      return SHARED_TEXTS.background.http;
    case 'state_handle':
      return SHARED_TEXTS.state_handle.http;
    case 'objects':
      return undefined;
    case 'version':
      return FIELD_TEXTS.common.version;
    case 'detail':
      return FIELD_TEXTS.common.detail;
    default:
      return SHARED_TEXTS[name];
  }
}

/** The faults of one shared property, as listed under `at`. */
function sharedFaults(
  at: string,
  name: SharedFieldName,
  property: unknown,
): string[] {
  const faults: string[] = [];
  const wanted = sharedJsonTypeOf(name);
  const type = typeOf(property);
  if (type !== wanted) {
    faults.push(`${at}: ${type}, the shared field is ${wanted} (§12.2)`);
  }
  if (isSharedEnumName(name)) {
    const values = stringsOf(memberOf(property, 'enum'));
    const shared = sharedValuesOf(name);
    const outside = values.filter((value) => !shared.includes(value));
    if (values.length === 0) {
      faults.push(`${at}: no enum, the shared field has one (§12.2)`);
    } else if (outside.length > 0) {
      faults.push(
        `${at}: ${outside.join(', ')} outside the shared enum (§12.2)`,
      );
    }
  }
  const text = textOf(property);
  const ending = sharedEnding(name);
  const injected =
    name === 'state_handle' && text === COMPACT_STATE_HANDLE_WORDS;
  if (ending !== undefined && !injected && !text.endsWith(ending)) {
    faults.push(`${at}: not the shared words (§12.2)`);
  }
  if (name === 'background' && !text.startsWith(SHARED_TEXTS.background.lead)) {
    faults.push(`${at}: not the shared lead (SC8)`);
  }
  return faults;
}

/**
 * The open actions a field's text says need it (`<a>, <b>: required.`,
 * SC12), or none where the text does not say: what a listing alone shows
 * of a per-action requirement.
 */
function statedNeeders(text: string, actions: readonly string[]): string[] {
  const mark = `: ${SHARED_TEXTS.required}`;
  const at = text.indexOf(mark);
  if (at <= 0) return [];
  const named = text.slice(0, at).split(', ');
  return named.every((action) => actions.includes(action)) ? named : [];
}

/**
 * The faults a listing alone shows of `tool` (held to the rules of
 * `group`). `needersOf`, for a moved group, are the open actions its
 * contract says need a field; else a field's text says them, or nothing.
 */
function listedFaults(
  tool: Frozen,
  group: CompactGroup | undefined,
  needersOf?: (field: string) => readonly string[],
): string[] {
  const faults: string[] = [];
  const schema = recordOf(tool.inputSchema);
  for (const combinator of ['oneOf', 'anyOf', 'allOf']) {
    if (schema[combinator] !== undefined) {
      faults.push(`its schema has ${combinator}: flat, no oneOf (§12.3)`);
    }
  }
  if (group === undefined || compactGroupOf(tool.name) === undefined) {
    faults.push(`is no group: moves into ${group ?? 'none of the 14'} (§12.1)`);
  }
  const retiredHere: Readonly<Record<string, string>> = {
    ...(group === undefined ? {} : RETIRED_IN[group]),
    ...RETIRED_AT[tool.name],
  };
  const movedHere: Readonly<Record<string, string>> =
    MOVED_FOR[tool.name] ?? {};
  const properties = recordOf(schema.properties);
  const actions = stringsOf(memberOf(properties.action, 'enum'));
  if (retiredHere.action === undefined) {
    for (const action of actions) {
      if (!snakeCase(action)) {
        faults.push(
          `action ${action}: a verb or <noun>_<verb> in snake_case (§12.1)`,
        );
      }
    }
  }
  const required = stringsOf(schema.required);
  if (properties.action !== undefined && retiredHere.action === undefined) {
    const needers = (field: string) =>
      needersOf?.(field) ?? statedNeeders(textOf(properties[field]), actions);
    const beyond = required.filter((field) => {
      if (field === 'action') return false;
      const needing = needers(field);
      return (
        needing.length > 0 &&
        actions.some((action) => !needing.includes(action))
      );
    });
    if (beyond.length > 0) {
      faults.push(
        `required holds ${beyond.join(', ')}, which some open action does not need: checked at run time (SC12)`,
      );
    }
  }
  const fieldsAt = (
    at: string,
    props: Readonly<Record<string, unknown>>,
  ): void => {
    for (const [name, property] of Object.entries(props)) {
      const where = `${at}${name}`;
      if (!snakeCase(name)) {
        faults.push(`${where}: snake_case (SC7)`);
      }
      const replacement = retiredHere[where] ?? RETIRED[name];
      if (replacement !== undefined) {
        faults.push(`${where}: retired, ${replacement}`);
      }
      const moved = movedHere[where];
      if (moved !== undefined) {
        faults.push(`${where}: ${moved}`);
      }
      // A listed exception is the group's own declaration: no shared check,
      // at any depth (where-used `objects[]` items name objects as its single
      // form does, SC9); a listed array is not read into (SAP's payload).
      const exception = isException(group, name);
      if (replacement === undefined && isSharedFieldName(name) && !exception) {
        faults.push(...sharedFaults(where, name, property));
      }
      const items = memberOf(property, 'items');
      if (
        typeOf(property) === 'array' &&
        typeOf(items) === 'object' &&
        !(at === '' && exception)
      ) {
        fieldsAt(`${where}[].`, recordOf(memberOf(items, 'properties')));
      }
      const words = textOf(property);
      if (
        group !== 'HandlerBatch' &&
        (words.includes('batch mode') || words.includes('HandlerBatch'))
      ) {
        faults.push(
          `${where}: states the batch rule, HandlerBatch's alone (§12.6)`,
        );
      }
    }
  };
  fieldsAt('', properties);
  const description = tool.description ?? '';
  if (
    group !== 'HandlerBatch' &&
    (description.includes('batch mode') || description.includes('HandlerBatch'))
  ) {
    faults.push(
      `its description states the batch rule, HandlerBatch's alone (§12.6)`,
    );
  }
  return faults;
}

/** The fields the batch table lets `tool`'s `action` be recorded with: any row for it. */
function batchTable(): ReadonlyMap<string, ReadonlySet<string> | 'every'> {
  const rows: unknown = JSON.parse(
    fs.readFileSync(
      path.join(repositoryRoot(__dirname), 'tools', 'batch-handlers.json'),
      'utf8',
    ),
  );
  const table = new Map<string, Set<string> | 'every'>();
  for (const row of Array.isArray(rows) ? rows : []) {
    const tool = memberOf(row, 'tool');
    if (typeof tool !== 'string' || memberOf(row, 'set') !== 'compact')
      continue;
    const when = Array.isArray(memberOf(row, 'when'))
      ? memberOf(row, 'when')
      : [];
    const condition = (Array.isArray(when) ? when : []).find(
      (each) => memberOf(each, 'argument') === 'action',
    );
    const seen = table.get(tool);
    if (condition === undefined) {
      table.set(tool, 'every');
    } else if (seen !== 'every') {
      table.set(
        tool,
        new Set([...(seen ?? []), ...stringsOf(memberOf(condition, 'equals'))]),
      );
    }
  }
  return table;
}

/** The faults of a moved group's listing against its contract, at the actions open there. */
function contractFaults(tool: Frozen, transport: Start['transport']): string[] {
  const group = compactGroupOf(tool.name);
  const contract =
    group === undefined ? undefined : MOVED_CONTRACTS.get(group)?.contract;
  if (contract === undefined) return [];
  const schema = recordOf(tool.inputSchema);
  const properties = recordOf(schema.properties);
  const open = stringsOf(memberOf(properties.action, 'enum'));
  const faults = listedFaults(tool, group, (field) =>
    open.filter((action) =>
      (contract.fields[action]?.needs ?? []).includes(field),
    ),
  );
  const unknown = open.filter((action) => !contract.actions.includes(action));
  if (unknown.length > 0) {
    faults.push(`serves ${unknown.join(', ')}, which its contract has not`);
  }
  const ordered = contract.actions.filter((action) => open.includes(action));
  if (ordered.join(',') !== open.join(',')) {
    faults.push(`its action enum is not in its contract's order`);
  }
  const fieldsOf = (action: string) =>
    contract.fields[action] ?? { takes: [], needs: [] };
  const takers = (field: string) =>
    open.filter((action) => fieldsOf(action).takes.includes(field));
  const needers = (field: string) =>
    open.filter((action) => fieldsOf(action).needs.includes(field));
  const taken = new Set(open.flatMap((action) => fieldsOf(action).takes));
  const injected = (name: string) =>
    transport === 'http' &&
    name === 'state_handle' &&
    textOf(properties[name]) === COMPACT_STATE_HANDLE_WORDS;
  for (const name of Object.keys(properties)) {
    if (name === 'action' || injected(name)) continue;
    if (!taken.has(name)) {
      faults.push(`${name}: no open action takes it (§12.4)`);
      continue;
    }
    const text = textOf(properties[name]);
    const needs = needers(name);
    const prefix = fieldPrefix(open, takers(name), needs);
    if (
      needs.length > 0 &&
      needs.length < open.length &&
      !text.startsWith(`${needs.join(', ')}: ${SHARED_TEXTS.required}`)
    ) {
      faults.push(
        `${name}: its text does not start "${needs.join(', ')}: required." (SC12)`,
      );
    }
    if (!text.startsWith(prefix)) {
      faults.push(
        `${name}: its text is not scoped by the actions that take it (§12.4)`,
      );
    }
    const body = text.slice(prefix.length);
    const own = contract.own[name];
    const shared = isSharedFieldName(name) ? contract.shared[name] : undefined;
    const words = own?.text ?? shared?.textFor(open);
    if (words !== undefined && body !== words) {
      faults.push(`${name}: not the words its contract declares`);
    }
  }
  for (const name of taken) {
    if (properties[name] === undefined) {
      faults.push(`${name}: an open action takes it, it is not listed`);
    }
  }
  const wantedRequired = [
    'action',
    ...[...taken].filter((name) => needers(name).length === open.length),
  ].sort();
  const required = [...stringsOf(schema.required)].sort();
  if (wantedRequired.join(',') !== required.join(',')) {
    faults.push(
      `required is ${required.join(', ')}, every open action needs ${wantedRequired.join(', ')} (SC12)`,
    );
  }
  return faults;
}

// ------------------------------------------------------------------ the run --

let standIn: AdtStandIn;
const savedEnv = { ...process.env };
const listings = new Map<string, readonly Frozen[]>();

/** What a not-yet-moved tool still has to change: per tool, each finding with the starts it shows on. */
const todo = new Map<string, Map<string, string[]>>();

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

describe('the compact tool contract (spec §12) over every group and matrix start', () => {
  it('makes the 80 starts, each listing tools', () => {
    assert.equal(STARTS.length, 80);
    for (const start of STARTS) {
      assert.ok((listings.get(start.where) ?? []).length > 0, start.where);
    }
  });

  for (const [group, moved] of MOVED_CONTRACTS) {
    const { contract } = moved;
    it(`${group}: its contract agrees with ACTION_FACTS, the batch table and its own fields`, () => {
      const faults: string[] = [];
      const facts = ACTION_FACTS.get(group);
      const batch = batchTable().get(group);
      for (const action of contract.actions) {
        const stated = contract.facts[action];
        const known = facts?.get(action);
        if (
          stated === undefined ||
          known === undefined ||
          stated.read !== known.read ||
          stated.ordered !== known.ordered
        ) {
          faults.push(`${action}: its facts are not ACTION_FACTS' (§12.5)`);
        }
        if (contract.readGroup === true && stated?.read !== true) {
          faults.push(`${action}: a write in a read group (§12.1)`);
        }
        const recorded = batch === 'every' || batch?.has(action) === true;
        if (contract.batch[action] !== recorded) {
          faults.push(
            `${action}: batch ${contract.batch[action]}, the batch table says ${recorded} (§12.6)`,
          );
        }
        const fields = contract.fields[action];
        for (const need of fields?.needs ?? []) {
          if (!(fields?.takes ?? []).includes(need)) {
            faults.push(`${action}: needs ${need}, which it does not take`);
          }
        }
      }
      assert.deepEqual(faults, []);
    });

    it(`${group}: a field one action needs is refused in SC12's words`, () => {
      const schema = moved.schemaOf(contract.actions);
      const faults: string[] = [];
      for (const action of contract.actions) {
        const parsed = schema.safeParse({ action });
        const messages = parsed.success
          ? []
          : parsed.error.issues.map((issue) => issue.message);
        for (const need of contract.fields[action]?.needs ?? []) {
          if (!messages.includes(requiredForWords(need, action))) {
            faults.push(
              `${action} without ${need}: not "${requiredForWords(need, action)}"`,
            );
          }
        }
      }
      assert.deepEqual(faults, []);
    });
  }

  for (const start of STARTS) {
    it(`${start.where}: every moved group is its contract`, () => {
      const faults: string[] = [];
      for (const tool of listings.get(start.where) ?? []) {
        for (const fault of contractFaults(tool, start.transport)) {
          faults.push(`${tool.name}: ${fault}`);
        }
      }
      assert.deepEqual(faults, []);
    });

    it(`${start.where}: the rest are reported (todo per tool)`, () => {
      for (const tool of listings.get(start.where) ?? []) {
        const own = compactGroupOf(tool.name);
        if (own !== undefined && MOVED_CONTRACTS.has(own)) continue;
        const group = groupFor(tool.name);
        for (const fault of listedFaults(tool, group)) {
          const byText = todo.get(tool.name) ?? new Map<string, string[]>();
          byText.set(fault, [...(byText.get(fault) ?? []), start.where]);
          todo.set(tool.name, byText);
        }
      }
    });
  }

  it('the groups every start serves are of the 14', () => {
    for (const start of STARTS) {
      for (const tool of listings.get(start.where) ?? []) {
        assert.ok(
          groupFor(tool.name) !== undefined,
          `${start.where}: ${tool.name} goes to no group`,
        );
      }
    }
  });

  for (const group of COMPACT_GROUPS) {
    if (MOVED_CONTRACTS.has(group)) continue;
    it.todo(`${group}: moves to the contract in ${GROUP_TASK[group]}`);
  }

  it('reports what each tool not yet moved still has to change', (t) => {
    const tools = [...todo.keys()].sort();
    t.diagnostic(`${tools.length} tool(s) not yet on the contract`);
    for (const tool of tools) {
      const group = groupFor(tool);
      const byText = todo.get(tool) ?? new Map<string, string[]>();
      t.diagnostic(
        `${tool} → ${group ?? 'no group'} (${group === undefined ? '?' : GROUP_TASK[group]}): ${byText.size} finding(s)`,
      );
      for (const [text, starts] of [...byText].sort(([a], [b]) =>
        a.localeCompare(b),
      )) {
        t.diagnostic(
          `  ${text} — on ${starts.length === STARTS.length ? `every start (${STARTS.length})` : starts.join('; ')}`,
        );
      }
    }
  });
});
