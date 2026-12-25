/**
 * Compact `HandlerDelete` is one ADT request (spec §4.6, the owner's rule:
 * compact is one request per tool call) — a function module's after its
 * metadata read at the group given (#2: SAP ignores the group of a module's
 * address):
 *
 * - every type a deletion request removes: that request alone — no lock (a
 *   held lock is what makes ADT refuse a deletion), no deletion check (its own
 *   tool, `HandlerDeletionCheck`);
 * - LOCAL_TEST_CLASS, LOCAL_TYPES, LOCAL_DEFINITIONS, LOCAL_MACROS and
 *   UNIT_TEST: one `PUT` of empty content under the caller's `lock_handle`
 *   (a `DELETE` on an include answers `405`, measured on premise) — no lock or
 *   unlock of its own, no activation.
 *
 * Real adt-clients code runs over a recording connection; nothing of it is
 * doubled. Each case runs held open, answered and answered `404`: the same
 * one request in all three.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format, isDeepStrictEqual } from 'node:util';
import {
  compactDeleteSchema,
  memberTokens,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { HeldLocks } from '@mcp-abap-adt/lib/state';
import { corpusBody } from '../../../src/__tests__/helpers/adtCorpus';
import { assertMatchObject } from '../../../src/__tests__/helpers/assertions';
import { moduleMetadataDocument } from '../../../src/__tests__/helpers/functionModuleMetadata';
import { holdingLockOf } from '../../../src/__tests__/helpers/heldLocks';
import { jsonAt, listedJson } from '../../../src/__tests__/helpers/listedJson';
import { DELETION_TYPES } from '../../../src/handlers/common/low/deletionTargets';
import { compactWriteRouterMap } from '../handlers/compactWriteRoutes';
import {
  handleHandlerDelete,
  TOOL_DEFINITION,
} from '../handlers/handleHandlerDelete';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

type Sent = { method: string; url: string; data?: unknown };
type Mode = 'pending' | 'answered' | 'not-found';
type Answer = { isError?: boolean; content?: Array<{ text?: string }> };

const LOCK = 'LOCK_HANDLE_PLACEHOLDER';
const TRANSPORT = 'XXXK900001';
const DELETED = corpusBody('delete-success--01-deletion-delete');

/** A connection that records every request and answers per `mode`. */
function recording(mode: Mode) {
  const sent: Sent[] = [];
  const connection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    async makeAdtRequest(options: Sent) {
      sent.push({
        method: options.method,
        url: String(options.url),
        data: options.data,
      });
      if (mode === 'pending') return new Promise<never>(() => {});
      if (mode === 'not-found') {
        return { status: 404, statusText: 'Not Found', headers: {}, data: '' };
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        data: String(options.url).startsWith('/sap/bc/adt/deletion/delete')
          ? DELETED
          : String(options.url) === MODULE_METADATA
            ? moduleMetadataDocument('Z_FM_A', 'ZFG_A')
            : '',
      };
    },
  };
  return { connection, sent };
}

/** The function module's metadata read at its group, before its deletion (#2). */
const MODULE_METADATA =
  '/sap/bc/adt/functions/groups/zfg_a/fmodules/z_fm_a?version=workingArea';

const silent = { debug() {}, info() {}, warn() {}, error() {} };

const contextOver = (connection: unknown, heldLocks?: HeldLocks) =>
  ({
    connection,
    logger: silent,
    ...(heldLocks ? { heldLocks } : {}),
  }) as unknown as HandlerContext;

/** Lets every queued callback and immediate run, so a held handler sends all it can. */
async function settle(): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

type Run = { sent: Sent[]; answer?: Answer };

async function run(
  mode: Mode,
  args: Record<string, unknown>,
  heldLocks?: HeldLocks,
): Promise<Run> {
  const { connection, sent } = recording(mode);
  const pending = handleHandlerDelete(
    // Unless a case gives its own, the instance locked what it writes under.
    contextOver(connection, heldLocks ?? holdingLockOf(args)),
    args as never,
  ) as Promise<Answer>;
  if (mode === 'pending') {
    pending.catch(() => undefined);
    await settle();
    return { sent: [...sent] };
  }
  const answer = await pending.catch((thrown: unknown) => ({
    isError: true,
    content: [{ text: String(thrown) }],
  }));
  return { sent, answer };
}

const textOf = (answer?: Answer) => answer?.content?.[0]?.text ?? '';

/** The types a deletion request removes, and the object's address in it. */
const DELETIONS: Array<[string, Record<string, unknown>, string]> = [
  ['PACKAGE', { package_name: 'ZPKG_A' }, '/sap/bc/adt/packages/zpkg_a'],
  ['DOMAIN', { domain_name: 'ZDOM_A' }, '/sap/bc/adt/ddic/domains/zdom_a'],
  [
    'DATA_ELEMENT',
    { data_element_name: 'ZDTEL_A' },
    '/sap/bc/adt/ddic/dataelements/zdtel_a',
  ],
  ['TABLE', { table_name: 'ZTAB_A' }, '/sap/bc/adt/ddic/tables/ztab_a'],
  [
    'STRUCTURE',
    { structure_name: 'ZSTRU_A' },
    '/sap/bc/adt/ddic/structures/zstru_a',
  ],
  ['DDL', { ddl_name: 'ZDDL_A' }, '/sap/bc/adt/ddic/ddl/sources/zddl_a'],
  [
    'SERVICE_DEFINITION',
    { service_definition_name: 'ZSRVD_A' },
    '/sap/bc/adt/ddic/srvd/sources/zsrvd_a',
  ],
  [
    'SERVICE_BINDING',
    { service_binding_name: 'ZSRVB_A' },
    '/sap/bc/adt/businessservices/bindings/zsrvb_a',
  ],
  ['CLASS', { class_name: 'ZCL_A' }, '/sap/bc/adt/oo/classes/zcl_a'],
  ['CDS_UNIT_TEST', { class_name: 'ZCL_T' }, '/sap/bc/adt/oo/classes/zcl_t'],
  [
    'PROGRAM',
    { program_name: 'ZPROG_A' },
    '/sap/bc/adt/programs/programs/zprog_a',
  ],
  ['INTERFACE', { interface_name: 'ZIF_A' }, '/sap/bc/adt/oo/interfaces/zif_a'],
  [
    'FUNCTION_GROUP',
    { function_group_name: 'ZFG_A' },
    '/sap/bc/adt/functions/groups/zfg_a',
  ],
  [
    'FUNCTION_MODULE',
    { function_module_name: 'Z_FM_A', function_group_name: 'ZFG_A' },
    '/sap/bc/adt/functions/groups/zfg_a/fmodules/z_fm_a',
  ],
  [
    'BEHAVIOR_DEFINITION',
    { behavior_definition_name: 'ZBDEF_A' },
    '/sap/bc/adt/bo/behaviordefinitions/zbdef_a',
  ],
  [
    'BEHAVIOR_IMPLEMENTATION',
    { behavior_implementation_name: 'ZBP_A' },
    '/sap/bc/adt/oo/classes/zbp_a',
  ],
  [
    'METADATA_EXTENSION',
    { metadata_extension_name: 'ZDDLX_A' },
    '/sap/bc/adt/ddic/ddlx/sources/zddlx_a',
  ],
  [
    'INCLUDE',
    { include_name: 'ZINCL_A' },
    '/sap/bc/adt/programs/includes/zincl_a',
  ],
  [
    'TABLE_TYPE',
    { table_type_name: 'ZTTYP_A' },
    '/sap/bc/adt/ddic/tabletypes/zttyp_a',
  ],
];

/** The class includes removed by an empty write, and the include each writes. */
const INCLUDES: Array<[string, string]> = [
  ['LOCAL_TEST_CLASS', 'testclasses'],
  ['LOCAL_TYPES', 'implementations'],
  ['LOCAL_DEFINITIONS', 'definitions'],
  ['LOCAL_MACROS', 'macros'],
  ['UNIT_TEST', 'testclasses'],
];

/**
 * The message class and its messages run their core tools' chains, held to
 * them in `src/__tests__/unit/compact/messageClasses.test.ts`.
 */
const CORE_CHAINS = ['MESSAGE_CLASS', 'MESSAGE_CLASS_MESSAGE'];

const ALL_TYPES = [
  ...CORE_CHAINS,
  ...DELETIONS.map(([t]) => t),
  ...INCLUDES.map(([t]) => t),
  'TYPE_GROUP',
  'ADOBE_FORM',
];

describe('HandlerDelete is one request', () => {
  it('covers every type of the delete route', () => {
    const withDelete = Object.entries(compactWriteRouterMap)
      .filter(([, routes]) => routes.delete !== undefined)
      .map(([type]) => type)
      .sort();
    assert.deepStrictEqual(withDelete, [...ALL_TYPES].sort());
  });

  it('deletes by the deletion request exactly the types the deletion check asks about', () => {
    assert.deepStrictEqual(
      // A message class's delete makes its deletion check itself.
      [...DELETIONS.map(([t]) => t), 'MESSAGE_CLASS'].sort(),
      [...DELETION_TYPES].sort(),
    );
  });

  for (const [objectType, fields, uri] of DELETIONS) {
    it(
      format(
        '%s: exactly one request, the deletion — no lock, no check — the same held, answered or 404 (a function module: its metadata read first)',
        objectType,
      ),
      async () => {
        const args = {
          object_type: objectType,
          ...fields,
          transport_request: TRANSPORT,
        };
        const held = await run('pending', args);
        const answered = await run('answered', args);
        const notFound = await run('not-found', args);

        // A function module's metadata is read at the group given, and the
        // deletion sent only when that group holds it (#2).
        const checked = objectType === 'FUNCTION_MODULE';
        if (checked) {
          assert.deepStrictEqual(held.sent, [
            { method: 'GET', url: MODULE_METADATA, data: undefined },
          ]);
          assert.equal(answered.sent.length, 2);
          assert.deepStrictEqual(answered.sent[0], held.sent[0]);
        } else {
          assert.equal(held.sent.length, 1);
          assert.deepStrictEqual(answered.sent, held.sent);
        }
        const deletion = checked ? answered.sent[1] : held.sent[0];
        if (deletion === undefined) throw new Error('no deletion was sent');
        if (objectType === 'METADATA_EXTENSION') {
          // Its deletion is a DELETE on its own URL.
          assert.equal(deletion.method, 'DELETE');
          assert.ok(deletion.url.toLowerCase().includes(uri));
          assert.ok(deletion.url.includes(`corrNr=${TRANSPORT}`));
        } else {
          assert.equal(deletion.method, 'POST');
          assert.equal(deletion.url, '/sap/bc/adt/deletion/delete');
          assert.ok(String(deletion.data).toLowerCase().includes(uri));
          assert.ok(String(deletion.data).includes(TRANSPORT));
        }
        assert.ok(!deletion.url.includes('_action='));
        assert.ok(!deletion.url.includes('/deletion/check'));

        assert.deepStrictEqual(notFound.sent, held.sent);
        assert.notEqual(answered.answer?.isError, true);
        assert.equal(notFound.answer?.isError, true);
      },
    );
  }

  it('answers the deletion result as SAP gave it', async () => {
    const answered = await run('answered', {
      object_type: 'CLASS',
      class_name: 'ZCL_A',
    });
    assertMatchObject(JSON.parse(textOf(answered.answer)), {
      deleted: true,
    });
  });

  for (const [objectType, include] of INCLUDES) {
    it(
      format(
        '%s: exactly one PUT, empty body, under the given lock_handle — no lock, unlock or activation — the same held, answered or 404',
        objectType,
      ),
      async () => {
        const args = {
          object_type: objectType,
          class_name: 'ZCL_A',
          lock_handle: LOCK,
          transport_request: TRANSPORT,
        };
        const held = await run('pending', args);
        const answered = await run('answered', args);
        const notFound = await run('not-found', args);

        assert.equal(held.sent.length, 1);
        const [write] = held.sent;
        assert.equal(write.method, 'PUT');
        assert.ok(
          write.url.includes(
            `/sap/bc/adt/oo/classes/zcl_a/includes/${include}`,
          ),
        );
        assert.ok(write.url.includes(`lockHandle=${LOCK}`));
        assert.ok(write.url.includes(`corrNr=${TRANSPORT}`));
        assert.equal(write.data, '');

        assert.deepStrictEqual(answered.sent, held.sent);
        assert.deepStrictEqual(notFound.sent, held.sent);
        assert.notEqual(answered.answer?.isError, true);
        assert.equal(notFound.answer?.isError, true);
      },
    );
  }

  it('TYPE_GROUP: exactly one DELETE on its address under the given lock_handle — no lock, unlock or check — the same held, answered or 404', async () => {
    const args = {
      object_type: 'TYPE_GROUP',
      type_group_name: 'ztg_a',
      lock_handle: LOCK,
      transport_request: TRANSPORT,
    };
    const held = await run('pending', args);
    const answered = await run('answered', args);
    const notFound = await run('not-found', args);

    assert.equal(held.sent.length, 1);
    const [removal] = held.sent;
    assert.equal(removal.method, 'DELETE');
    assert.ok(removal.url.startsWith('/sap/bc/adt/ddic/typegroups/ZTG_A?'));
    assert.ok(removal.url.includes(`lockHandle=${LOCK}`));
    assert.ok(removal.url.includes(`corrNr=${TRANSPORT}`));

    assert.deepStrictEqual(answered.sent, held.sent);
    assert.deepStrictEqual(notFound.sent, held.sent);
    assert.notEqual(answered.answer?.isError, true);
    assert.equal(notFound.answer?.isError, true);
  });

  it('ADOBE_FORM: exactly one DELETE on its address under the given lock_handle — no lock, unlock or check — the same held, answered or 404', async () => {
    const args = {
      object_type: 'ADOBE_FORM',
      adobe_form_name: 'zaf_a',
      lock_handle: LOCK,
      transport_request: TRANSPORT,
    };
    const held = await run('pending', args);
    const answered = await run('answered', args);
    const notFound = await run('not-found', args);

    assert.equal(held.sent.length, 1);
    const [removal] = held.sent;
    assert.equal(removal.method, 'DELETE');
    assert.ok(
      removal.url.startsWith('/sap/bc/adt/formobjects/sfpf5f/zaf_a?'),
      removal.url,
    );
    assert.ok(removal.url.includes(`lockHandle=${LOCK}`));
    assert.ok(removal.url.includes(`corrNr=${TRANSPORT}`));

    assert.deepStrictEqual(answered.sent, held.sent);
    assert.deepStrictEqual(notFound.sent, held.sent);
    assert.notEqual(answered.answer?.isError, true);
    assert.equal(notFound.answer?.isError, true);
  });

  it('ADOBE_FORM: without lock_handle or its name refused before any request', async () => {
    for (const args of [
      { adobe_form_name: 'ZAF_A' },
      { adobe_form_name: 'ZAF_A', lock_handle: '  ' },
      { lock_handle: LOCK },
    ]) {
      const answered = await run('answered', {
        object_type: 'ADOBE_FORM',
        ...args,
      });
      assert.deepStrictEqual(answered.sent, []);
      assert.equal(answered.answer?.isError, true);
    }
  });

  it('TYPE_GROUP: without lock_handle or its name refused before any request', async () => {
    for (const args of [
      { type_group_name: 'ZTG_A' },
      { type_group_name: 'ZTG_A', lock_handle: '  ' },
      { lock_handle: LOCK },
    ]) {
      const answered = await run('answered', {
        object_type: 'TYPE_GROUP',
        ...args,
      });
      assert.deepStrictEqual(answered.sent, []);
      assert.equal(answered.answer?.isError, true);
    }
  });

  for (const [objectType] of INCLUDES) {
    it(
      format('%s: without lock_handle refused before any request', objectType),
      async () => {
        for (const lock_handle of [undefined, '', '  ']) {
          const answered = await run('answered', {
            object_type: objectType,
            class_name: 'ZCL_A',
            lock_handle,
          });
          assert.deepStrictEqual(answered.sent, []);
          assert.equal(answered.answer?.isError, true);
          assert.ok(
            textOf(answered.answer).includes('lock_handle is required'),
          );
        }
      },
    );
  }

  for (const [objectType] of INCLUDES) {
    it(
      format(
        '%s: under a lock_handle the instance does not hold (Streamable HTTP), refused before any request',
        objectType,
      ),
      async () => {
        const answered = await run(
          'answered',
          { object_type: objectType, class_name: 'ZCL_A', lock_handle: LOCK },
          new HeldLocks(),
        );
        assert.deepStrictEqual(answered.sent, []);
        assert.ok(textOf(answered.answer).includes('lock_handle is not held'));
      },
    );
  }

  for (const [objectType] of INCLUDES) {
    it(
      format('%s: without class_name refused before any request', objectType),
      async () => {
        for (const class_name of [undefined, '', '  ']) {
          const answered = await run('answered', {
            object_type: objectType,
            class_name,
            lock_handle: LOCK,
          });
          assert.deepStrictEqual(answered.sent, []);
          assert.equal(answered.answer?.isError, true);
          assert.ok(textOf(answered.answer).includes('class_name is required'));
        }
      },
    );
  }

  it('FUNCTION_MODULE: without function_group_name refused before any request', async () => {
    for (const function_group_name of [undefined, '', '  ']) {
      const answered = await run('answered', {
        object_type: 'FUNCTION_MODULE',
        function_module_name: 'Z_FM_A',
        function_group_name,
      });
      assert.deepStrictEqual(answered.sent, []);
      assert.equal(answered.answer?.isError, true);
      assert.ok(
        textOf(answered.answer).includes('function_group_name is required'),
      );
    }
  });

  for (const [objectType, fields] of DELETIONS) {
    it(
      format('%s: without its name refused before any request', objectType),
      async () => {
        const [field] = Object.keys(fields);
        const answered = await run('answered', {
          object_type: objectType,
          ...fields,
          [field]: undefined,
        });
        assert.deepStrictEqual(answered.sent, []);
        assert.ok(textOf(answered.answer).includes(`${field} is required`));
      },
    );
  }

  for (const objectType of ['TRANSPORT', 'RUNTIME_DUMP', 'NO_SUCH_TYPE']) {
    it(
      format(
        '%s: a type with no delete answers in the delete route’s words',
        objectType,
      ),
      async () => {
        const answered = await run('answered', { object_type: objectType });
        assert.deepStrictEqual(answered.sent, []);
        assert.ok(
          textOf(answered.answer).includes(
            `Unsupported delete for object_type: ${objectType}`,
          ),
        );
      },
    );
  }
});

const schemaProperties = listedJson(compactDeleteSchema).properties ?? {};

describe('the HandlerDelete schema and description', () => {
  for (const name of [
    'activate_on_delete',
    'force_new_connection',
    'activate',
  ]) {
    it(format('%s is not in the schema', name), () => {
      assert.ok(!Object.keys(schemaProperties).includes(name));
    });
  }

  it('object_type names exactly the types with a delete route', () => {
    const withDelete = Object.entries(compactWriteRouterMap)
      .filter(([, routes]) => routes.delete !== undefined)
      .map(([type]) => type)
      .sort();
    assert.deepStrictEqual(
      [
        ...(jsonAt(listedJson(compactDeleteSchema), 'object_type').enum ?? []),
      ].sort(),
      withDelete,
    );
  });

  it('deletes a table type on ABAP cloud, and no include there', () => {
    const members =
      jsonAt(
        listedJson(TOOL_DEFINITION.variants.cloud.inputSchema),
        'object_type',
      ).enum ?? [];
    assert.ok(members.includes('TABLE_TYPE'));
    assert.ok(!members.includes('INCLUDE'));
  });

  it('lock_handle and transport_request are in the schema', () => {
    const keys = Object.keys(schemaProperties);
    for (const key of ['lock_handle', 'transport_request']) {
      assert.ok(keys.some((e) => isDeepStrictEqual(e, key)));
    }
  });

  it('names no other tool', () => {
    assert.doesNotMatch(TOOL_DEFINITION.description, /Handler[A-Z]/);
  });

  it('advertises every type it deletes, with only schema arguments; lock_handle for the includes and the type group alone', () => {
    const description: string = memberTokens('HandlerDelete', 'onprem');
    const start = description.indexOf('object_type required:');
    assert.ok(start >= 0);
    const tail = description.slice(start);
    const segment = tail.slice(0, tail.indexOf('. '));
    const advertised = [...segment.matchAll(/([A-Z_]+)\(([^)]*)\)/g)].map(
      ([, type, args]) => [
        type,
        args
          .split(',')
          .map((arg) => arg.trim().replace(/\*$/, ''))
          .filter((arg) => arg.length > 0),
      ],
    ) as Array<[string, string[]]>;
    assert.deepStrictEqual(
      advertised.map(([type]) => type).sort(),
      [...ALL_TYPES].sort(),
    );
    // A type group and an Adobe form are deleted under their own lock
    // (`handleDeleteOnly`).
    const includeTypes = [
      ...INCLUDES.map(([t]) => t),
      'TYPE_GROUP',
      'ADOBE_FORM',
    ];
    for (const [type, args] of advertised) {
      assert.deepStrictEqual(
        {
          type,
          foreign: args.filter((arg) => !(arg in schemaProperties)),
          lock: args.includes('lock_handle'),
        },
        { type, foreign: [], lock: includeTypes.includes(type) },
      );
    }
  });
});
