/**
 * `SearchSource` with `max_hits` on the batched path: a round reads as many
 * targets as the caller configured (`partsPerEnvelope`, else
 * `requestsInFlight`, else one, and then twice the last round), one count of hits stops the reading,
 * and the answer is the sequential one — the first hits in walk order. Beside
 * it, the walk of the search: each package asked once per call, and only the
 * type nodes the searched object types need, on both paths.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleSearchSource } from '../../../handlers/system/readonly/handleSearchSource';
import {
  contextOn,
  type Fake,
  hitNames,
  isError,
  keyOf,
  type Model,
  nodeKey,
  partKeys,
  payloadOf,
  type Repository,
  type SearchArgs,
  searchOn,
  sentInOrder,
  standOn,
} from '../../helpers/searchSourceStand';
import { withinTurns } from '../../helpers/withinTurns';

process.env.SAP_SYSTEM_TYPE = 'onprem';

const TURNS = 20_000;

/** One package `ZMIX`: a class, two function groups and four programs, in walk order. */
const mixed = (): Repository => ({
  nodes: {
    [nodeKey('ZMIX')]: {
      types: [
        { type: 'CLAS/OC', nodeId: '000001' },
        { type: 'FUGR/F', nodeId: '000002' },
        { type: 'PROG/P', nodeId: '000003' },
      ],
    },
    [nodeKey('ZMIX', '1')]: { objects: [{ type: 'CLAS/OC', name: 'ZCL' }] },
    [nodeKey('ZMIX', '2')]: {
      objects: [
        { type: 'FUGR/F', name: 'ZGA' },
        { type: 'FUGR/F', name: 'ZGB' },
      ],
    },
    [nodeKey('ZMIX', '3')]: {
      objects: ['ZP1', 'ZP2', 'ZP3', 'ZP4'].map((name) => ({
        type: 'PROG/P',
        name,
      })),
    },
  },
  sources: {
    'CLASS ZCL': 'nothing',
    'CLASSINCLUDE ZCL/DEFINITIONS': 'marker',
    'CLASSINCLUDE ZCL/IMPLEMENTATIONS': 'nothing\nmarker\nmarker',
    'FINCLUDE ZGA/LZGATOP': 'marker\nmarker',
    'FINCLUDE ZGA/LZGAF01': 'nothing',
    'FINCLUDE ZGB/LZGBTOP': 'marker',
    'PROGRAM ZP1': 'marker\nmarker\nmarker',
    'PROGRAM ZP2': 'nothing',
    'PROGRAM ZP3': 'marker',
    'PROGRAM ZP4': 'nothing',
  },
  fugrChildren: {
    ZGA: [
      ['FUGR/I', 'LZGATOP'],
      ['FUGR/I', 'LZGAF01'],
    ],
    ZGB: [['FUGR/I', 'LZGBTOP']],
  },
  masks: {},
});

const ARGS = { query: 'marker', packages: ['ZMIX'], background: false };

const keysSent = (fake: Fake) =>
  sentInOrder(fake).map(({ url, params }) => keyOf(url, params));
const sourcesSent = (fake: Fake) =>
  keysSent(fake).filter((k) => !k.startsWith('NODE ') && !k.startsWith('SE'));

/** The batched search with the requests in flight set, and no parts bound unless given. */
const inFlight = (
  fake: Fake,
  args: SearchArgs,
  requestsInFlight: number,
  bound?: number,
) =>
  withinTurns(
    handleSearchSource(
      { ...contextOn(fake, 'served', bound), requestsInFlight },
      { detail: 'full', ...args },
    ),
    TURNS,
  );

/** `ZRUN`: `count` programs, a marker in those `marked` names. */
function run(count: number, marked: readonly number[]): Repository {
  const names = Array.from(
    { length: count },
    (_, i) => `ZR${String(i).padStart(2, '0')}`,
  );
  return {
    nodes: {
      [nodeKey('ZRUN')]: { types: [{ type: 'PROG/P', nodeId: '000001' }] },
      [nodeKey('ZRUN', '1')]: {
        objects: names.map((name) => ({ type: 'PROG/P', name })),
      },
    },
    sources: Object.fromEntries(
      names.map((name, i) => [
        `PROGRAM ${name}`,
        marked.includes(i) ? 'marker' : 'nothing',
      ]),
    ),
    fugrChildren: {},
    masks: {},
  };
}
const RUN = { query: 'marker', packages: ['ZRUN'], background: false };
const sizes = (fake: Fake) => fake.envelopes.map((e) => e.parts.length);

describe('SearchSource with max_hits, batched: several targets per round', () => {
  it('the parts bound is the targets of a round; once max_hits is reached nothing more is sent', async () => {
    const fake = standOn(run(20, [6, 7]));
    const result = await searchOn(
      fake,
      { ...RUN, max_hits: 2 },
      false,
      TURNS,
      4,
    );
    // Targets 0-3, then 4-7, which hold both hits; 8-19 are never read.
    assert.deepStrictEqual(sizes(fake), [4, 4]);
    assert.deepStrictEqual(hitNames(result), ['ZR06/ZR06', 'ZR07/ZR07']);
    assert.deepStrictEqual(payloadOf(result).truncated, {
      by_object_cap: false,
      by_max_hits: true,
    });
  });

  it('with no parts bound, the first round is the requests in flight and each next one twice the last', async () => {
    const fake = standOn(run(20, []));
    await inFlight(fake, { ...RUN, max_hits: 1 }, 3);
    assert.deepStrictEqual(sizes(fake), [3, 6, 11]);
  });

  it('both set: the parts bound, as every envelope keeps it', async () => {
    const fake = standOn(run(8, []));
    await inFlight(fake, { ...RUN, max_hits: 1 }, 3, 4);
    assert.deepStrictEqual(sizes(fake), [4, 4]);
  });

  // Neither option set: rounds of 1, 2, 4, 8 and the 5 left of 20 objects.
  for (const [where, marked, read, envelopes] of [
    ['in the first object', [0], 1, []],
    ['in the last object', [19], 20, [2, 4, 8, 5]],
    ['nowhere', [], 20, [2, 4, 8, 5]],
    ['reached in a middle round', [4], 7, [2, 4]],
  ] as const) {
    it(`neither set, a hit ${where}: the rounds double until max_hits is reached`, async () => {
      const args = { ...RUN, max_hits: 1 };
      const fake = standOn(run(20, marked));
      const got = payloadOf(await searchOn(fake, args, false, TURNS));
      assert.deepStrictEqual(sizes(fake), envelopes);
      assert.equal(sourcesSent(fake).length, read);
      const wanted = payloadOf(
        await searchOn(standOn(run(20, marked)), args, true, TURNS),
      );
      assert.deepStrictEqual(got.results, wanted.results);
      assert.deepStrictEqual(got.truncated, wanted.truncated);
    });
  }

  it('a later target’s hits reach max_hits first: the earlier group is read on, no later target is', async () => {
    const args: SearchArgs = {
      ...ARGS,
      object_types: ['FUGR', 'PROG'],
      max_hits: 2,
    };
    const fake = standOn(mixed());
    const result = await searchOn(fake, args, false, TURNS, 3);
    // Round one: both structures and ZP1, whose three hits reach the limit.
    // The includes before ZP1 still decide the first two hits.
    const sent = sourcesSent(fake);
    assert.equal(sent.includes('PROGRAM ZP2'), false);
    assert.equal(sent.includes('FINCLUDE ZGA/LZGATOP'), true);
    const sequential = await searchOn(standOn(mixed()), args, true, TURNS);
    assert.deepStrictEqual(
      payloadOf(result).results,
      payloadOf(sequential).results,
    );
  });

  it('the hits and by_object_cap are the sequential ones at every limit, cap and bound', async () => {
    for (const cap of [undefined, 1, 2]) {
      for (let limit = 1; limit <= 12; limit++) {
        const args = {
          ...ARGS,
          max_hits: limit,
          ...(cap !== undefined ? { max_hits_per_object: cap } : {}),
        };
        const wanted = payloadOf(
          await searchOn(standOn(mixed()), args, true, TURNS),
        );
        for (const bound of [undefined, 1, 2, 3, 5, 50]) {
          const got = payloadOf(
            await searchOn(standOn(mixed()), args, false, TURNS, bound),
          );
          const at = `limit ${limit}, cap ${cap}, bound ${bound}`;
          assert.deepStrictEqual(got.results, wanted.results, at);
          assert.equal(
            got.truncated.by_object_cap,
            wanted.truncated.by_object_cap,
            at,
          );
          // A target left part-read is said to be so; never the reverse.
          if (wanted.truncated.by_max_hits) {
            assert.equal(got.truncated.by_max_hits, true, at);
          }
          if (cap !== undefined) {
            assert.deepStrictEqual(got.truncated, wanted.truncated, at);
          }
        }
      }
    }
  });

  it('a 401 in a round ends the call, also when the hits read so far reach max_hits', async () => {
    const model: Model = { refuse: { 'PROGRAM ZP2': 401 } };
    const fake = standOn(mixed(), model);
    let failed = false;
    try {
      failed = isError(
        await searchOn(
          fake,
          { ...ARGS, object_types: ['FUGR', 'PROG'], max_hits: 2 },
          false,
          TURNS,
          4,
        ),
      );
    } catch {
      failed = true;
    }
    assert.equal(failed, true);
    const sourceEnvelopes = fake.envelopes.filter((e) =>
      partKeys(e).some((k) => !k.startsWith('NODE ')),
    );
    assert.equal(sourceEnvelopes.length, 1);
  });
});

/**
 * `ZA*` finds `ZA` and `ZA_SUB`, the subpackage of `ZA`; each holds a class,
 * a program, a table and a logical database.
 */
const nested = (): Repository => {
  const types = [
    { type: 'CLAS/OC', nodeId: '000001' },
    { type: 'PROG/P', nodeId: '000002' },
    { type: 'TABL/DT', nodeId: '000003' },
    { type: 'LDBA/L', nodeId: '000004' },
  ];
  const own = (p: string) => ({
    [nodeKey(p, '1')]: { objects: [{ type: 'CLAS/OC', name: `CL_${p}` }] },
    [nodeKey(p, '2')]: { objects: [{ type: 'PROG/P', name: `PR_${p}` }] },
    [nodeKey(p, '3')]: { objects: [{ type: 'TABL/DT', name: `TB_${p}` }] },
    [nodeKey(p, '4')]: { objects: [{ type: 'LDBA/L', name: `LD_${p}` }] },
  });
  return {
    nodes: {
      [nodeKey('ZA')]: { types: [...types, { type: 'DEVC/K', nodeId: '9' }] },
      [nodeKey('ZA', '9')]: { objects: [{ type: 'DEVC/K', name: 'ZA_SUB' }] },
      [nodeKey('ZA_SUB')]: { types },
      ...own('ZA'),
      ...own('ZA_SUB'),
    },
    sources: Object.fromEntries(
      ['ZA', 'ZA_SUB'].flatMap((p) => [
        [`CLASS CL_${p}`, 'marker'],
        [`PROGRAM PR_${p}`, 'marker'],
        [`PROGRAM SAPDBLD_${p}`, 'marker'],
      ]),
    ),
    fugrChildren: {},
    masks: { 'ZA*': ['ZA', 'ZA_SUB'], 'ZA_S*': ['ZA_SUB'] },
  };
};
const nodesSent = (fake: Fake) =>
  keysSent(fake)
    .filter((k) => k.startsWith('NODE '))
    .sort();

describe('SearchSource: the walk asks what the search needs, once', () => {
  for (const absent of [false, true]) {
    const path = absent ? 'sequential' : 'batched';

    it(`a package a mask finds and a parent lists is asked once (${path})`, async () => {
      const fake = standOn(nested());
      const result = await searchOn(
        fake,
        { query: 'marker', packages: ['ZA*'], background: false },
        absent,
        TURNS,
      );
      assert.deepStrictEqual(
        nodesSent(fake),
        [
          nodeKey('ZA'),
          nodeKey('ZA', '1'),
          nodeKey('ZA', '2'),
          nodeKey('ZA', '4'),
          nodeKey('ZA', '9'),
          nodeKey('ZA_SUB'),
          nodeKey('ZA_SUB', '1'),
          nodeKey('ZA_SUB', '2'),
          nodeKey('ZA_SUB', '4'),
        ].sort(),
      );
      assert.equal(payloadOf(result).results.length, 6);
    });

    it(`object_types CLAS: no program, table or logical database node is asked (${path})`, async () => {
      const fake = standOn(nested());
      const result = await searchOn(
        fake,
        {
          query: 'marker',
          packages: ['ZA'],
          object_types: ['CLAS'],
          background: false,
        },
        absent,
        TURNS,
      );
      assert.deepStrictEqual(
        nodesSent(fake),
        [
          nodeKey('ZA'),
          nodeKey('ZA', '1'),
          nodeKey('ZA', '9'),
          nodeKey('ZA_SUB'),
          nodeKey('ZA_SUB', '1'),
        ].sort(),
      );
      assert.deepStrictEqual(hitNames(result), [
        'CL_ZA/CL_ZA',
        'CL_ZA_SUB/CL_ZA_SUB',
      ]);
    });

    it(`packages that list each other are each asked once (${path})`, async () => {
      const repo = nested();
      repo.nodes[nodeKey('ZA_SUB')] = {
        types: [{ type: 'DEVC/K', nodeId: '9' }],
      };
      repo.nodes[nodeKey('ZA_SUB', '9')] = {
        objects: [{ type: 'DEVC/K', name: 'ZA' }],
      };
      const fake = standOn(repo);
      await searchOn(
        fake,
        { query: 'marker', packages: ['ZA_SUB'], background: false },
        absent,
        TURNS,
      );
      const sent = nodesSent(fake);
      assert.equal(new Set(sent).size, sent.length);
    });
  }

  it('the envelopes hold no node structure twice', async () => {
    const fake = standOn(nested());
    await searchOn(
      fake,
      { query: 'marker', packages: ['ZA*', 'ZA_S*'], background: false },
      false,
      TURNS,
    );
    const nodes = fake.envelopes
      .flatMap(partKeys)
      .filter((k) => k.startsWith('NODE '));
    assert.equal(new Set(nodes).size, nodes.length);
  });
});
