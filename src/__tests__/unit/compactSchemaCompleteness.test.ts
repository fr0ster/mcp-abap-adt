/**
 * Runtime guard (issue #123): a compact tool's description never names an
 * argument its listed schema lacks — the SDK would strip it, and the model,
 * told to send it, would send nothing.
 *
 * Every one of the 15 compact groups, at every matrix start (profile × set ×
 * kind × transport, with and without the data tools), listed against the
 * local ADT stand-in, nothing leaving the machine: each snake_case word of
 * its description that some compact tool takes as an argument is a property
 * of its own listed schema there. A narrowed tool whose description still
 * names a field of a closed action fails here too (§12.4).
 *
 * The words are read by plain code, no pattern. Only snake_case words are
 * argument names beyond doubt: a plain word (`query`, `part`, `object`) is
 * also English. `NAMED_NOT_TAKEN` lists what a description names without
 * taking it, each with why; every entry is still met somewhere, so none
 * outlives its reason.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { compactToolSetsOf } from '../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../helpers/adtStandIn';
import { COMPACT_GROUPS } from '../helpers/compactGroups';
import {
  MATRIX_KINDS,
  MATRIX_PROFILES,
  MATRIX_SETS,
} from '../helpers/coreToolsList';
import { type Frozen, listed, TRANSPORTS } from '../helpers/listedTools';

const compactSets = compactToolSetsOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
  run: compactRunEntries,
});

type Transport = (typeof TRANSPORTS)[number];

/**
 * What a description names without its tool taking it, by name, each with
 * why, and the transports where it may: elsewhere it is an argument the
 * tool must take.
 */
const NAMED_NOT_TAKEN: Readonly<
  Record<string, { readonly why: string; readonly on: readonly Transport[] }>
> = {
  run_handle: {
    why: 'what a background run answers ("comes back under the run_handle the call gives"); HandlerScript takes it',
    on: ['stdio', 'http'],
  },
  state_handle: {
    why: 'an argument over Streamable HTTP alone, where the host adds the field (withStateHandle); a stdio description says so',
    on: ['stdio'],
  },
};

/** The words of `text` made of letters, digits and `_`, in order: plain code, no pattern. */
function wordsOf(text: string): string[] {
  const words: string[] = [];
  let word = '';
  for (const character of text) {
    const part =
      character === '_' ||
      (character >= '0' && character <= '9') ||
      character.toLowerCase() !== character.toUpperCase();
    if (part) {
      word += character;
    } else if (word !== '') {
      words.push(word);
      word = '';
    }
  }
  if (word !== '') words.push(word);
  return words;
}

/** The property names of a listed schema (from the wire: outside the type system). */
function propertiesOf(inputSchema: unknown): readonly string[] {
  if (typeof inputSchema !== 'object' || inputSchema === null) return [];
  const properties: unknown = Reflect.get(inputSchema, 'properties');
  return typeof properties === 'object' && properties !== null
    ? Object.keys(properties)
    : [];
}

/**
 * The argument names `tool`'s description names that its schema lacks on
 * `transport`, of `taken` (every name some compact tool takes); and the
 * entries of `NAMED_NOT_TAKEN` it met there.
 */
function unbacked(
  tool: Frozen,
  transport: Transport,
  taken: ReadonlySet<string>,
): {
  readonly missing: readonly string[];
  readonly excused: readonly string[];
} {
  const own = new Set(propertiesOf(tool.inputSchema));
  const missing: string[] = [];
  const excused: string[] = [];
  for (const word of new Set(wordsOf(tool.description ?? ''))) {
    if (!word.includes('_') || !taken.has(word) || own.has(word)) continue;
    if (NAMED_NOT_TAKEN[word]?.on.includes(transport)) excused.push(word);
    else missing.push(word);
  }
  return { missing, excused };
}

interface Start {
  readonly where: string;
  readonly profile: (typeof MATRIX_PROFILES)[number];
  readonly set: (typeof MATRIX_SETS)[number];
  readonly kind: (typeof MATRIX_KINDS)[number];
  readonly transport: Transport;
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

let standIn: AdtStandIn;
const listings = new Map<string, readonly Frozen[]>();

before(async () => {
  standIn = await adtStandIn();
  for (const start of STARTS) {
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
});

/** Every name some compact tool takes, at any start. */
function takenNames(): ReadonlySet<string> {
  const names = new Set<string>();
  for (const tools of listings.values()) {
    for (const tool of tools) {
      for (const name of propertiesOf(tool.inputSchema)) names.add(name);
    }
  }
  return names;
}

describe('compact descriptions advertise only schema-backed arguments', () => {
  it('every group at every start: each argument its description names is in its listed schema', () => {
    const taken = takenNames();
    const faults: string[] = [];
    for (const start of STARTS) {
      for (const tool of listings.get(start.where) ?? []) {
        for (const name of unbacked(tool, start.transport, taken).missing) {
          faults.push(`${start.where}: ${tool.name} names ${name}`);
        }
      }
    }
    assert.deepStrictEqual(faults, []);
  });

  it('every one of the 15 groups is listed, and so held to it, somewhere', () => {
    const seen = new Set<string>();
    for (const tools of listings.values()) {
      for (const tool of tools) seen.add(tool.name);
    }
    assert.equal(COMPACT_GROUPS.length, 15);
    assert.deepStrictEqual(
      COMPACT_GROUPS.filter((group) => !seen.has(group)),
      [],
    );
  });

  it('every exception is still met, on a transport it allows', () => {
    const taken = takenNames();
    const met = new Set<string>();
    for (const start of STARTS) {
      for (const tool of listings.get(start.where) ?? []) {
        for (const name of unbacked(tool, start.transport, taken).excused) {
          met.add(name);
        }
      }
    }
    assert.deepStrictEqual(
      Object.keys(NAMED_NOT_TAKEN).filter((name) => !met.has(name)),
      [],
    );
  });

  it('bites: a description naming an argument its schema lacks is found', () => {
    const taken = new Set(['lock_handle', 'object_name', 'state_handle']);
    const tool: Frozen = {
      name: 'HandlerRead',
      description:
        'Reads the object_name given; send the lock_handle and the state_handle.',
      inputSchema: { type: 'object', properties: { object_name: {} } },
      annotations: undefined,
    };
    assert.deepStrictEqual(unbacked(tool, 'http', taken), {
      missing: ['lock_handle', 'state_handle'],
      excused: [],
    });
    assert.deepStrictEqual(unbacked(tool, 'stdio', taken), {
      missing: ['lock_handle'],
      excused: ['state_handle'],
    });
  });
});
