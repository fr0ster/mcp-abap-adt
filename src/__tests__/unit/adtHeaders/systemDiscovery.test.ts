/**
 * What a system's discovery, read at logon, decides (`discoveredPairs.ts`)
 * and how every tool uses it through the system's header port
 * (`AdtHeaderPairs.adopt`):
 * - the class type: the newest of v1 … v4 named, else the unversioned type,
 *   which is what a 7.40 discovery leads to (measured). Sent by the class
 *   creates as Accept and Content-Type, and by the class metadata read as
 *   Accept;
 * - the deletion framework: a delete on a system whose discovery does not
 *   list `/sap/bc/adt/deletion/delete` is refused, with nothing sent.
 *
 * No tool reads the discovery: each create sends exactly its one POST. The
 * creates and reads run through the real `AdtClient` on a connection that
 * records what it is sent.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { handleCreateBehaviorImplementation } from '../../../handlers/behavior_implementation/high/handleCreateBehaviorImplementation';
import { handleCreateClass } from '../../../handlers/class/high/handleCreateClass';
import { handleDeleteClass } from '../../../handlers/class/high/handleDeleteClass';
import { handleGetClass } from '../../../handlers/class/high/handleGetClass';
import { handleCreateOnly as handleHandlerCreate } from '../../../handlers/common/low/handleCreateOnly';
import {
  AdtHeaderPairs,
  type AdtHeaderPort,
} from '../../../lib/adtHeaders/AdtHeaderPairs';
import { DEFAULT_ADT_HEADERS } from '../../../lib/adtHeaders/defaultPairs';
import {
  CLASSES_COLLECTION,
  classTypeOf,
  discoveredPairs,
  type SystemDiscovery,
  UNVERSIONED_CLASS_TYPE,
  WRITTEN_CLASS_TYPES,
} from '../../../lib/adtHeaders/discoveredPairs';
import { stepTagged } from '../../../lib/readings/__tests__/corpus';
import { utilDiscoveryAccepts } from '../../../lib/readings/results/utils';
import { setSystemContext } from '../../helpers/processSystemContext';

process.env.SAP_SYSTEM_TYPE = 'onprem';

const V1 = 'application/vnd.sap.adt.oo.classes.v1+xml';
const V2 = 'application/vnd.sap.adt.oo.classes.v2+xml';
const V3 = 'application/vnd.sap.adt.oo.classes.v3+xml';
const V4 = 'application/vnd.sap.adt.oo.classes.v4+xml';
const V5 = 'application/vnd.sap.adt.oo.classes.v5+xml';

/** The deletion framework's collection, as the recorded discoveries list it. */
const DELETION_COLLECTION = '/sap/bc/adt/deletion/delete';

/** A discovery listing the classes collection with `accepts` (absent: not listed), and `extra` collections. */
function discoveryOf(
  accepts: readonly string[] | undefined,
  extra: readonly string[] = [],
): SystemDiscovery {
  const map = new Map<string, readonly string[]>();
  map.set('/sap/bc/adt/packages', []);
  for (const href of extra) map.set(href, []);
  if (accepts !== undefined) map.set(CLASSES_COLLECTION, accepts);
  return { accepts: map, workspaces: new Set(), templates: new Map() };
}

/** The port of a system that adopted `discovery`. */
function portOf(discovery: SystemDiscovery): AdtHeaderPort {
  const pairs = new AdtHeaderPairs();
  pairs.adopt('S1', discovery);
  return pairs.forSystem('S1');
}

interface Sent {
  readonly method: string;
  readonly url: string;
  readonly data: unknown;
  readonly headers: Record<string, string>;
}

/** A connection answering 200 empty to everything (a lock its handle), recording what it is sent. */
function recording(): IAbapConnection & { readonly sent: Sent[] } {
  const sent: Sent[] = [];
  return {
    sent,
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      sent.push({
        method: options.method,
        url: options.url,
        data: options.data,
        headers: { ...(options.headers ?? {}) },
      });
      return {
        data: '',
        status: 200,
        statusText: 'OK',
        headers: {},
      } as IAdtWireResponse<T, D>;
    },
  };
}

/** A header of a recorded request, by name without case. */
function header(request: Sent | undefined, name: string): string | undefined {
  assert.ok(request);
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(request.headers)) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

describe('classTypeOf: the class type by what the discovery names', () => {
  const cases: Array<
    [string, readonly string[] | undefined, string | undefined]
  > = [
    ['v4 alone (S/4HANA, ABAP cloud)', [V4], V4],
    ['v1 to v3: the newest', [V1, V3, V2], V3],
    ['v2 alone', [V2], V2],
    ['v1 alone', [V1], V1],
    ['v4 among others', [V2, V4, V3], V4],
    [
      'the unversioned type alone',
      [UNVERSIONED_CLASS_TYPE],
      UNVERSIONED_CLASS_TYPE,
    ],
    ['the collection with no type (7.40): undecided', [], undefined],
    ['no classes collection: undecided', undefined, undefined],
    ['only a version this server does not write: undecided', [V5], undefined],
    ['a newer and a written one: the written one', [V5, V2], V2],
  ];
  for (const [what, accepts, expected] of cases) {
    it(what, () => {
      assert.equal(classTypeOf(accepts), expected);
    });
  }

  it('writes v1 to v4, today’s default the newest', () => {
    assert.deepEqual([...WRITTEN_CLASS_TYPES], [V1, V2, V3, V4]);
    assert.equal(DEFAULT_ADT_HEADERS['class.create'].contentType, V4);
  });

  it('decides the two class creates, both headers the class type', () => {
    const pairs = discoveredPairs(discoveryOf([V2]));
    assert.deepEqual([...pairs.keys()].sort(), [
      'behaviorImplementation.create',
      'class.create',
    ]);
    assert.deepEqual(pairs.get('class.create'), {
      accept: V2,
      contentType: V2,
    });
    assert.equal(discoveredPairs(discoveryOf([V5])).size, 0);
  });
});

describe('utilDiscoveryAccepts: the classes collection in the recorded discoveries', () => {
  const read = (caseName: string) =>
    utilDiscoveryAccepts(stepTagged(caseName, 'discovery'));

  it('S/4HANA 2025 and ABAP cloud name v4 and list the deletion framework', () => {
    for (const caseName of [
      'system-description-s4-2025',
      'system-description-abap-cloud',
    ]) {
      const accepts = read(caseName);
      assert.deepEqual(accepts?.get(CLASSES_COLLECTION), [V4]);
      assert.equal(accepts?.has(DELETION_COLLECTION), true);
    }
  });

  it('7.40 lists the classes collection with no type, and no deletion framework', () => {
    const accepts = read('system-description-basis-740');
    assert.deepEqual(accepts?.get(CLASSES_COLLECTION), []);
    assert.equal(accepts?.has(DELETION_COLLECTION), false);
  });

  it('an answer that is no service document reads as undefined', () => {
    assert.equal(
      utilDiscoveryAccepts({
        status: 200,
        statusText: 'OK',
        headers: {},
        data: '<html>Logon</html>',
      } as IAdtWireResponse),
      undefined,
    );
  });
});

describe('the port: a kept correction, then the discovered pair, then the default', () => {
  it('before a discovery: the default, no class type', () => {
    const port = new AdtHeaderPairs().forSystem('S1');
    assert.deepEqual(
      port.pairFor('class.create'),
      DEFAULT_ADT_HEADERS['class.create'],
    );
    assert.equal(port.classType(), undefined);
  });

  it('a discovery naming no class type decides nothing: today’s default', () => {
    const pairs = new AdtHeaderPairs();
    pairs.adopt('S1', discoveryOf([]));
    const port = pairs.forSystem('S1');
    assert.deepEqual(
      port.pairFor('class.create'),
      DEFAULT_ADT_HEADERS['class.create'],
    );
    assert.equal(port.classType(), undefined);
  });

  it('after it: the discovered pair; a correction comes first', () => {
    const pairs = new AdtHeaderPairs();
    pairs.adopt('S1', discoveryOf([UNVERSIONED_CLASS_TYPE]));
    const port = pairs.forSystem('S1');
    assert.equal(
      port.pairFor('class.create').contentType,
      UNVERSIONED_CLASS_TYPE,
    );
    assert.equal(port.classType(), UNVERSIONED_CLASS_TYPE);
    assert.equal(pairs.listed('S1', '/sap/bc/adt/packages'), true);
    assert.equal(pairs.listed('S1', DELETION_COLLECTION), false);
    assert.equal(pairs.listed('S2', DELETION_COLLECTION), undefined);
    assert.equal(pairs.discovered('S1'), true);
    assert.equal(pairs.discovered('S2'), false);
    port.remember('class.create', { accept: V2, contentType: V2 });
    assert.equal(pairs.forSystem('S1').pairFor('class.create').contentType, V2);
    assert.deepEqual(
      pairs.forSystem('S2').pairFor('class.create'),
      DEFAULT_ADT_HEADERS['class.create'],
    );
  });
});

describe('the class creates send the discovered type, one POST and nothing else', () => {
  const cases: Array<[string, readonly string[] | undefined, string]> = [
    ['v4 named: v4', [V4], V4],
    ['only v1 to v3 named: v3', [V1, V2, V3], V3],
    ['no type named (7.40): today’s v4', [], V4],
    ['no classes collection: today’s v4', undefined, V4],
    [
      'the unversioned type named: the unversioned type',
      [UNVERSIONED_CLASS_TYPE],
      UNVERSIONED_CLASS_TYPE,
    ],
  ];
  for (const [what, accepts, expected] of cases) {
    it(`CreateClass, ${what}`, async () => {
      const connection = recording();
      await handleCreateClass(
        {
          connection,
          logger: undefined,
          adtHeaders: portOf(discoveryOf(accepts)),
        },
        { class_name: 'ZCL_PAIR_PROBE', package_name: '$TMP' },
      );
      assert.equal(connection.sent.length, 1);
      const [post] = connection.sent;
      assert.equal(post?.method, 'POST');
      assert.equal(header(post, 'Content-Type'), expected);
      assert.equal(header(post, 'Accept'), expected);
    });
  }

  it('no discovery adopted: today’s v4', async () => {
    const connection = recording();
    await handleCreateClass(
      { connection, logger: undefined },
      { class_name: 'ZCL_PAIR_PROBE', package_name: '$TMP' },
    );
    assert.equal(header(connection.sent[0], 'Content-Type'), V4);
  });

  it('the body is the same whatever the version', async () => {
    const bodies: unknown[] = [];
    for (const accepts of [[V4], [V3], [UNVERSIONED_CLASS_TYPE]]) {
      const connection = recording();
      await handleCreateClass(
        {
          connection,
          logger: undefined,
          adtHeaders: portOf(discoveryOf(accepts)),
        },
        { class_name: 'ZCL_PAIR_PROBE', package_name: '$TMP' },
      );
      bodies.push(connection.sent[0]?.data);
    }
    assert.ok(String(bodies[0]).includes('<class:abapClass'));
    assert.equal(bodies[1], bodies[0]);
    assert.equal(bodies[2], bodies[0]);
  });

  it('compact HandlerCreate CLASS and BEHAVIOR_IMPLEMENTATION: one POST of the unversioned type, where named', async () => {
    setSystemContext({ responsible: 'DEVELOPER', masterSystem: 'DEV' });
    for (const args of [
      {
        object_type: 'CLASS',
        class_name: 'ZCL_PAIR_PROBE',
        package_name: '$TMP',
      },
      {
        object_type: 'BEHAVIOR_IMPLEMENTATION',
        class_name: 'ZBP_PAIR_PROBE',
        behavior_definition: 'ZI_PAIR_PROBE',
        package_name: '$TMP',
      },
    ]) {
      const connection = recording();
      await handleHandlerCreate(
        {
          connection,
          logger: undefined,
          adtHeaders: portOf(discoveryOf([UNVERSIONED_CLASS_TYPE])),
        },
        args as never,
      );
      assert.equal(connection.sent.length, 1, args.object_type);
      assert.equal(connection.sent[0]?.method, 'POST');
      assert.equal(
        header(connection.sent[0], 'Content-Type'),
        UNVERSIONED_CLASS_TYPE,
      );
    }
  });

  it('CreateBehaviorImplementation: the unversioned type named, it; v4 named or none, v4', async () => {
    setSystemContext({ responsible: 'DEVELOPER', masterSystem: 'DEV' });
    for (const [accepts, expected] of [
      [[UNVERSIONED_CLASS_TYPE], UNVERSIONED_CLASS_TYPE],
      [[V4], V4],
      [[], V4],
    ] as const) {
      const connection = recording();
      await handleCreateBehaviorImplementation(
        {
          connection,
          logger: undefined,
          adtHeaders: portOf(discoveryOf(accepts)),
        },
        {
          class_name: 'ZBP_PAIR_PROBE',
          behavior_definition: 'ZI_PAIR_PROBE',
          package_name: '$TMP',
        },
      );
      assert.equal(connection.sent.length, 1);
      assert.equal(header(connection.sent[0], 'Content-Type'), expected);
    }
  });
});

describe('the class metadata read sends the discovered class type as its Accept', () => {
  it('discovered: the class type alone; none decided: adt-clients’ own Accept', async () => {
    const discovered = recording();
    await handleGetClass(
      {
        connection: discovered,
        logger: undefined,
        adtHeaders: portOf(discoveryOf([UNVERSIONED_CLASS_TYPE])),
      },
      { class_name: 'ZCL_PAIR_PROBE', part: 'metadata' } as never,
    );
    assert.equal(discovered.sent.length, 1);
    assert.equal(header(discovered.sent[0], 'Accept'), UNVERSIONED_CLASS_TYPE);

    for (const adtHeaders of [portOf(discoveryOf([])), undefined]) {
      const plain = recording();
      await handleGetClass(
        {
          connection: plain,
          logger: undefined,
          ...(adtHeaders === undefined ? {} : { adtHeaders }),
        },
        { class_name: 'ZCL_PAIR_PROBE', part: 'metadata' } as never,
      );
      assert.ok(header(plain.sent[0], 'Accept')?.startsWith(V4));
    }
  });
});

describe('a delete is not decided by the discovery', () => {
  it('listed or not, or no discovery adopted: the deletion check and the delete go as before', async () => {
    for (const adtHeaders of [
      portOf(discoveryOf([V4], [DELETION_COLLECTION])),
      portOf(discoveryOf([])),
      undefined,
    ]) {
      const connection = recording();
      await handleDeleteClass(
        {
          connection,
          logger: undefined,
          ...(adtHeaders === undefined ? {} : { adtHeaders }),
        },
        { class_name: 'ZCL_PAIR_PROBE' },
      );
      assert.ok(connection.sent.length > 0);
      assert.ok(
        connection.sent.every((r) => r.url.startsWith('/sap/bc/adt/deletion/')),
      );
    }
  });
});
