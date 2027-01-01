/**
 * `SearchSource` on internal batches (spec §11, row `SearchSource`): (1) the
 * quickSearch of every package mask in one envelope; (2) the package walk's
 * levels, as `walkPackage` (per level the root node structures, then their
 * type nodes); (3) the source reads of every scan target — the main sources and function group structures together,
 * then every function group's includes and function modules together
 * (in envelopes of at most 300 reads: `searchSourceEnvelopes.test.ts`).
 * The hits are the sequential
 * version's (today's code), a part that cannot be read is skipped, a credential
 * refusal ends the call as it came, and a destination with no communication
 * batch runs the sequential reads.
 *
 * Real handler, real clients, real `AdtBatchConnection`; only the connection
 * is a fake, answering from a small repository model.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { authError } from '@mcp-abap-adt/auth-errors';
import { AuthRefusedError } from '@mcp-abap-adt/connection';
import { TOOL_DEFINITION } from '../../../handlers/system/readonly/handleSearchSource';
import { statusError } from '../../helpers/batchEnvelope';
import {
  type Fake,
  hitNames,
  isError,
  keyOf,
  type Model,
  type NodeDoc,
  nodeKey,
  partKeys,
  payloadOf,
  type Repository,
  type SystemOptions,
  searchOn,
  standOn,
  textOf,
} from '../../helpers/searchSourceStand';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

// ---------------------------------------------------------------------------
// The repository model
// ---------------------------------------------------------------------------

/**
 * `ZR*` finds `ZROOT`, which holds two programs, a function group and the
 * subpackage `ZSUB` (one class); `ZOTHER`, asked by its exact name, holds one
 * program.
 */
const NODES: Record<string, NodeDoc> = {
  [nodeKey('ZROOT')]: {
    types: [
      { type: 'DEVC/K', nodeId: '000010' },
      { type: 'PROG/P', nodeId: '000020' },
      { type: 'FUGR/F', nodeId: '000030' },
    ],
  },
  [nodeKey('ZROOT', '10')]: { objects: [{ type: 'DEVC/K', name: 'ZSUB' }] },
  [nodeKey('ZROOT', '20')]: {
    objects: [
      { type: 'PROG/P', name: 'ZPROG_A' },
      { type: 'PROG/P', name: 'ZPROG_B' },
    ],
  },
  [nodeKey('ZROOT', '30')]: { objects: [{ type: 'FUGR/F', name: 'ZFG_A' }] },
  [nodeKey('ZSUB')]: { types: [{ type: 'CLAS/OC', nodeId: '000040' }] },
  [nodeKey('ZSUB', '40')]: { objects: [{ type: 'CLAS/OC', name: 'ZCL_A' }] },
  [nodeKey('ZOTHER')]: { types: [{ type: 'PROG/P', nodeId: '000020' }] },
  [nodeKey('ZOTHER', '20')]: {
    objects: [{ type: 'PROG/P', name: 'ZPROG_O' }],
  },
};

const SOURCES: Record<string, string> = {
  'PROGRAM ZPROG_A': "REPORT zprog_a.\n* marker in a comment\nWRITE 'marker'.",
  'PROGRAM ZPROG_B': 'REPORT zprog_b.',
  'PROGRAM ZPROG_O': "REPORT zprog_o.\nWRITE 'marker'.",
  'CLASS ZCL_A': 'CLASS zcl_a DEFINITION.\n" marker\nENDCLASS.',
  'FINCLUDE ZFG_A/LZFG_ATOP': 'FUNCTION-POOL zfg_a.\nDATA marker TYPE i.',
  'FINCLUDE ZFG_A/LZFG_AUXX': 'INCLUDE lzfg_au01.',
  'FM Z_FM_A': 'FUNCTION z_fm_a.\n  marker = 1.\nENDFUNCTION.',
  'FM VIEWFRAME_ZFG': 'FUNCTION viewframe_zfg.\nENDFUNCTION.',
};

const FUGR_CHILDREN: Record<string, Array<[string, string]>> = {
  ZFG_A: [
    ['FUGR/I', 'LZFG_AUXX'],
    ['FUGR/FF', 'VIEWFRAME_ZFG'],
    ['FUGR/I', 'LZFG_ATOP'],
    ['FUGR/FF', 'Z_FM_A'],
  ],
};

const MASKS: Record<string, string[]> = { 'ZR*': ['ZROOT'] };

const REPOSITORY: Repository = {
  nodes: NODES,
  sources: SOURCES,
  fugrChildren: FUGR_CHILDREN,
  masks: MASKS,
};

const system = (model: Model = {}, options: SystemOptions = {}) =>
  standOn(REPOSITORY, model, options);

/** The connection's refusal of the credential, before SAP was asked. */
const credential = () =>
  new AuthRefusedError(
    authError['credential-refused']({ credential: 'token' }),
    'request',
  );

const ASKED = {
  query: 'marker',
  packages: ['ZR*', 'ZOTHER'],
};

const search = (
  fake: Fake,
  args: Record<string, unknown> = {},
  absent = false,
) => searchOn(fake, { ...ASKED, ...args }, absent);

// ---------------------------------------------------------------------------
// The tool
// ---------------------------------------------------------------------------

describe('SearchSource on internal batches', () => {
  it("one class's five sources go in one envelope, none as a single request", async () => {
    const fake = system();
    const result = await search(fake, { packages: ['ZSUB'] });
    assert.deepStrictEqual(hitNames(result), ['ZCL_A/ZCL_A']);
    assert.deepStrictEqual(
      fake.envelopes.map((e) => e.parts.length),
      [5],
    );
  });

  it('same hits as the sequential version', async () => {
    const batched = system();
    const sequential = system();
    const a = await search(batched);
    const b = await search(sequential, {}, true);
    assert.equal(isError(a), false);
    assert.equal(textOf(a), textOf(b));
    assert.deepStrictEqual(hitNames(a), [
      'ZPROG_O/ZPROG_O',
      'LZFG_ATOP@ZFG_A',
      'ZPROG_A/ZPROG_A',
      'ZPROG_A/ZPROG_A',
      'Z_FM_A@ZFG_A',
      'ZCL_A/ZCL_A',
    ]);
    // ZPROG_B, the module VIEWFRAME_ZFG and the include LZFG_AUXX have no
    // hit: they are not listed, and they count as read; the group's modules
    // and includes each count as an object (DO18, DO27).
    assert.equal(payloadOf(a).no_hits, undefined);
    assert.deepStrictEqual(payloadOf(a).scanned, {
      objects: 8,
      sources: 8,
      objects_with_hits: 5,
    });
    // A phase of one read goes as a single request.
    assert.deepStrictEqual(
      batched.directs.map((r) => keyOf(r.url, r.params)),
      ['SEARCH ZR*', nodeKey('ZSUB'), nodeKey('ZSUB', '40')],
    );
    assert.equal(sequential.envelopes.length, 0);
    // Comments dropped: the same both ways too.
    const c = await search(system(), { exclude_comments: true });
    const d = await search(system(), { exclude_comments: true }, true);
    assert.equal(textOf(c), textOf(d));
  });

  it('phases: masks, walk levels, the sources of every target; a phase of one read alone', async () => {
    const fake = system();
    await search(fake);
    // (1) the quickSearch of the one mask, and level 2 of the walk (one
    // node, then its one type node): single requests.
    assert.deepStrictEqual(
      fake.directs.map((r) => keyOf(r.url, r.params)),
      ['SEARCH ZR*', nodeKey('ZSUB'), nodeKey('ZSUB', '40')],
    );
    assert.deepStrictEqual(fake.envelopes.map(partKeys), [
      // (2) the walk: level 1 roots (exact names first, then the masks'
      // packages), their type nodes
      [nodeKey('ZOTHER'), nodeKey('ZROOT')],
      [
        nodeKey('ZOTHER', '20'),
        nodeKey('ZROOT', '10'),
        nodeKey('ZROOT', '20'),
        nodeKey('ZROOT', '30'),
      ],
      // (3) every target's own sources (a class's main source and its four
      // local includes) and the function group structure, then the function
      // group's sources
      [
        'PROGRAM ZPROG_O',
        'STRUCTURE ZFG_A',
        'PROGRAM ZPROG_A',
        'PROGRAM ZPROG_B',
        'CLASS ZCL_A',
        'CLASSINCLUDE ZCL_A/DEFINITIONS',
        'CLASSINCLUDE ZCL_A/IMPLEMENTATIONS',
        'CLASSINCLUDE ZCL_A/MACROS',
        'CLASSINCLUDE ZCL_A/TESTCLASSES',
      ],
      [
        'FM VIEWFRAME_ZFG',
        'FM Z_FM_A',
        'FINCLUDE ZFG_A/LZFG_ATOP',
        'FINCLUDE ZFG_A/LZFG_AUXX',
      ],
    ]);
  });

  it('orders the targets by (package, type, name): the sources are read in that order', async () => {
    const fake = system();
    await search(fake);
    assert.deepStrictEqual(partKeys(fake.envelopes[2]), [
      'PROGRAM ZPROG_O',
      'STRUCTURE ZFG_A',
      'PROGRAM ZPROG_A',
      'PROGRAM ZPROG_B',
      'CLASS ZCL_A',
      'CLASSINCLUDE ZCL_A/DEFINITIONS',
      'CLASSINCLUDE ZCL_A/IMPLEMENTATIONS',
      'CLASSINCLUDE ZCL_A/MACROS',
      'CLASSINCLUDE ZCL_A/TESTCLASSES',
    ]);
  });

  it('no concurrency in the schema', () => {
    assert.ok(
      !Object.keys(TOOL_DEFINITION.inputSchema).includes('concurrency'),
    );
    assert.ok(!TOOL_DEFINITION.description.includes('concurrency'));
  });

  it('a part that cannot be read is skipped; the others answer', async () => {
    const model = { refuse: { 'PROGRAM ZPROG_A': 500 } };
    const fake = system(model);
    const result = await search(fake);
    assert.equal(isError(result), false);
    const payload = payloadOf(result);
    assert.equal(payload.failures, undefined);
    assert.deepStrictEqual(hitNames(result), [
      'ZPROG_O/ZPROG_O',
      'LZFG_ATOP@ZFG_A',
      'Z_FM_A@ZFG_A',
      'ZCL_A/ZCL_A',
    ]);
    const sequential = await search(system(model), {}, true);
    assert.equal(textOf(result), textOf(sequential));
  });

  /** SAP dumping on any envelope that holds ZPROG_A, and refusing it alone. */
  const dumpingOnA = () =>
    system(
      { refuse: { 'PROGRAM ZPROG_A': 500 } },
      {
        envelope: (parts) => {
          if (parts.some((part) => keyOf(part.url) === 'PROGRAM ZPROG_A')) {
            throw statusError(500, 'Internal Server Error');
          }
        },
      },
    );

  it('an envelope SAP dumps on: its sources are read by themselves, the one it dumps on named, the others found', async () => {
    const fake = dumpingOnA();
    const result = await search(fake);
    assert.equal(isError(result), false);
    assert.deepStrictEqual(hitNames(result), [
      'ZPROG_O/ZPROG_O',
      'LZFG_ATOP@ZFG_A',
      'Z_FM_A@ZFG_A',
      'ZCL_A/ZCL_A',
    ]);
    const unread = payloadOf(result).unread as { object_name: string }[];
    assert.deepStrictEqual(
      unread.map((each) => each.object_name),
      ['ZPROG_A'],
    );
    // Each source of that envelope once more, no other source alone.
    const alone = fake.directs
      .map((r) => keyOf(r.url, r.params))
      .filter((key) => !key.startsWith('SEARCH') && !key.startsWith('NODE'));
    assert.deepStrictEqual(alone.slice(-9), [
      'PROGRAM ZPROG_O',
      'STRUCTURE ZFG_A',
      'PROGRAM ZPROG_A',
      'PROGRAM ZPROG_B',
      'CLASS ZCL_A',
      'CLASSINCLUDE ZCL_A/DEFINITIONS',
      'CLASSINCLUDE ZCL_A/IMPLEMENTATIONS',
      'CLASSINCLUDE ZCL_A/MACROS',
      'CLASSINCLUDE ZCL_A/TESTCLASSES',
    ]);
  });

  /** A call the RFC SDK failed with `codeString`: no response, its fields under `rfc`. */
  const rfcFailure = (codeString: string) =>
    Object.assign(
      new Error(`RFC call to SADT_REST_RFC_ENDPOINT failed: ${codeString}`),
      { rfc: { key: 'KEY', group: 4, code: 3, codeString } },
    );

  /** Over RFC: any request that reads ZPROG_A, in an envelope or alone, fails with `codeString`. */
  const failingOverRfcOnA = (codeString: string) => {
    const fake = system(
      {},
      {
        envelope: (parts) => {
          if (parts.some((part) => keyOf(part.url) === 'PROGRAM ZPROG_A')) {
            throw rfcFailure(codeString);
          }
        },
      },
    );
    fake.answerRequests((request, previous) =>
      !request.url.endsWith('/batch') &&
      keyOf(request.url, request.params) === 'PROGRAM ZPROG_A'
        ? Promise.reject(rfcFailure(codeString))
        : previous(request),
    );
    return fake;
  };

  it('a dump over RFC, which has no status: the one it dumps on named, the others found', async () => {
    const result = await search(failingOverRfcOnA('RFC_ABAP_RUNTIME_FAILURE'));
    assert.equal(isError(result), false);
    assert.deepStrictEqual(hitNames(result), [
      'ZPROG_O/ZPROG_O',
      'LZFG_ATOP@ZFG_A',
      'Z_FM_A@ZFG_A',
      'ZCL_A/ZCL_A',
    ]);
    const unread = payloadOf(result).unread as { object_name: string }[];
    assert.deepStrictEqual(
      unread.map((each) => each.object_name),
      ['ZPROG_A'],
    );
  });

  it('another RFC failure fails the call, nothing read again', async () => {
    const fake = failingOverRfcOnA('RFC_COMMUNICATION_FAILURE');
    assert.equal(isError(await search(fake)), true);
    assert.ok(
      !fake.directs.some((r) => keyOf(r.url, r.params) === 'PROGRAM ZPROG_A'),
    );
  });

  it('an envelope refused with another status fails the call, nothing read again', async () => {
    const fake = system(
      {},
      {
        envelope: (parts) => {
          if (parts.some((part) => keyOf(part.url) === 'PROGRAM ZPROG_A')) {
            throw statusError(503, 'Service Unavailable');
          }
        },
      },
    );
    const result = await search(fake);
    assert.equal(isError(result), true);
    assert.ok(
      !fake.directs.some((r) => keyOf(r.url, r.params) === 'PROGRAM ZPROG_A'),
    );
  });

  it('a 404 on a source the structure listed is skipped, as on the sequential path', async () => {
    const model = { refuse: { 'FINCLUDE ZFG_A/LZFG_ATOP': 404 } };
    const result = await search(system(model));
    assert.equal(payloadOf(result).failures, undefined);
    assert.ok(!hitNames(result).includes('LZFG_ATOP@ZFG_A'));
    const sequential = await search(system(model), {}, true);
    assert.equal(textOf(result), textOf(sequential));
  });

  it('a credential refusal ends the call as it came', async () => {
    const fake = system(
      {},
      {
        envelope: () => {
          throw credential();
        },
      },
    );
    const result = await search(fake);
    assert.equal(isError(result), true);
    assert.equal(fake.envelopes.length, 1);
    const sequential = system(
      {},
      {
        direct: () => {
          throw credential();
        },
      },
    );
    const answered = await search(sequential, {}, true);
    assert.equal(textOf(result), textOf(answered));
  });

  it('a 401 SAP answered for one source ends the call; nothing after it is read', async () => {
    const model = { refuse: { 'PROGRAM ZPROG_A': 401 } };
    const fake = system(model);
    const result = await search(fake);
    assert.equal(isError(result), true);
    // The function group's sources were never asked.
    assert.equal(fake.envelopes.length, 3);
    const sequential = await search(system(model), {}, true);
    assert.equal(textOf(result), textOf(sequential));
  });

  it('no communication batch: the sequential path', async () => {
    const fake = system();
    const result = await search(fake, {}, true);
    assert.equal(fake.envelopes.length, 0);
    assert.ok(fake.directs.length > 0);
    assert.equal(hitNames(result).length, 6);
  });

  it('an outer 404 to the first envelope: the sequential path runs', async () => {
    const fake = system(
      {},
      {
        envelope: () => {
          throw statusError(404, 'Not Found');
        },
      },
    );
    const result = await search(fake);
    assert.equal(fake.envelopes.length, 1);
    assert.ok(fake.directs.length > 0);
    assert.equal(textOf(result), textOf(await search(system(), {}, true)));
  });
});
