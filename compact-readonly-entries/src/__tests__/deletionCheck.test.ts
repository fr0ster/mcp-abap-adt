/**
 * Compact `HandlerWrite` `delete_check`: the deletion check alone, one request
 * (`POST /sap/bc/adt/deletion/check`, adt-clients' `checkDeletion`), read by
 * `analyseDeletion` — SAP's verdict as it came. It asks about exactly the
 * object `HandlerWrite` `delete` removes, for every type a deletion request removes.
 * Served by compact's two sets: it changes nothing.
 *
 * Real adt-clients code runs over a recording connection.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format, isDeepStrictEqual } from 'node:util';
import { compactRunEntries } from '@mcp-abap-adt/compact-modify';
import { memberTokens, writeTypesOf } from '@mcp-abap-adt/lib/compact-shared';
import { defineTool, type HandlerContext } from '@mcp-abap-adt/lib/handlers';
import { handleDeletionCheck } from '@mcp-abap-adt/lib/handlers/read';
import { corpusBody } from '../../../src/__tests__/helpers/adtCorpus';
import { moduleMetadataDocument } from '../../../src/__tests__/helpers/functionModuleMetadata';
import { DELETION_TYPES } from '../../../src/handlers/common/low/deletionTargets';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
} from '../../../src/lib/toolSet';
import { compactDataEntries, compactReadOnlyEntries } from '../group';
import {
  handleHandlerWriteReads,
  TOOL_DEFINITION,
} from '../handlers/handleHandlerWriteReads';

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

type Sent = { method: string; url: string; data?: unknown };
type Answer = { isError?: boolean; content?: Array<{ text?: string }> };
type Reply = { status: number; data: string } | 'pending';

const ALLOWS = corpusBody('deletion-check-allows--01-deletion-check');
const REFUSES = corpusBody('refusal-deletion-check-refuses--01-deletion-check');
const ABSENT =
  '<?xml version="1.0" encoding="utf-8"?><del:checkResponse xmlns:del="http://www.sap.com/adt/deletion" xmlns:adtcore="http://www.sap.com/adt/core">' +
  '<del:object adtcore:name="ZCL_GONE" adtcore:uri="/sap/bc/adt/oo/classes/zcl_gone" del:isDeletable="true">' +
  '<del:message del:type="W"><del:text>ZCL_GONE does not exist</del:text></del:message>' +
  '</del:object></del:checkResponse>';

/** The function module's metadata read at its group, before its check (#2). */
const MODULE_METADATA =
  '/sap/bc/adt/functions/groups/zfg_a/fmodules/z_fm_a?version=workingArea';

function recording(reply: Reply) {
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
      if (reply === 'pending') return new Promise<never>(() => {});
      // The function module's metadata names its group (#2).
      if (reply.status < 400 && String(options.url) === MODULE_METADATA) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          data: moduleMetadataDocument('Z_FM_A', 'ZFG_A'),
        };
      }
      if (reply.status >= 400) {
        const error = new Error(
          `Request failed with status code ${reply.status}`,
        ) as Error & { response?: unknown };
        error.response = {
          status: reply.status,
          statusText: 'Not Found',
          data: reply.data,
          headers: {},
        };
        throw error;
      }
      return {
        status: reply.status,
        statusText: 'OK',
        headers: {},
        data: reply.data,
      };
    },
  };
  return { connection, sent };
}

const silent = { debug() {}, info() {}, warn() {}, error() {} };

async function settle(): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/** HandlerWrite's reads, as a call reaches them: parsed by the group's contract first. */
const WRITE_READS = defineTool(TOOL_DEFINITION, handleHandlerWriteReads);

/** `args` sent through HandlerWrite `delete_check`, or (`direct`) to the deletion check itself. */
async function check(
  reply: Reply,
  args: Record<string, unknown>,
  direct = false,
): Promise<{ sent: Sent[]; answer?: Answer }> {
  const { connection, sent } = recording(reply);
  const context = { connection, logger: silent } as unknown as HandlerContext;
  const pending = (
    direct
      ? handleDeletionCheck(context, args as never)
      : WRITE_READS.call(context, { action: 'delete_check', ...args })
  ) as Promise<Answer>;
  if (reply === 'pending') {
    pending.catch(() => undefined);
    await settle();
    return { sent: [...sent] };
  }
  return { sent, answer: await pending };
}

const textOf = (answer?: Answer) => answer?.content?.[0]?.text ?? '';

/** Per type, the name the check takes and the object address it asks about. */
const TYPES: Array<[string, string, string]> = [
  ['PACKAGE', 'ZPKG_A', '/sap/bc/adt/packages/zpkg_a'],
  ['DOMAIN', 'ZDOM_A', '/sap/bc/adt/ddic/domains/zdom_a'],
  ['DATA_ELEMENT', 'ZDTEL_A', '/sap/bc/adt/ddic/dataelements/zdtel_a'],
  ['TABLE', 'ZTAB_A', '/sap/bc/adt/ddic/tables/ztab_a'],
  ['STRUCTURE', 'ZSTRU_A', '/sap/bc/adt/ddic/structures/zstru_a'],
  ['DDL', 'ZDDL_A', '/sap/bc/adt/ddic/ddl/sources/zddl_a'],
  ['SERVICE_DEFINITION', 'ZSRVD_A', '/sap/bc/adt/ddic/srvd/sources/zsrvd_a'],
  [
    'SERVICE_BINDING',
    'ZSRVB_A',
    '/sap/bc/adt/businessservices/bindings/zsrvb_a',
  ],
  ['CLASS', 'ZCL_A', '/sap/bc/adt/oo/classes/zcl_a'],
  ['CDS_UNIT_TEST', 'ZCL_T', '/sap/bc/adt/oo/classes/zcl_t'],
  ['PROGRAM', 'ZPROG_A', '/sap/bc/adt/programs/programs/zprog_a'],
  ['INTERFACE', 'ZIF_A', '/sap/bc/adt/oo/interfaces/zif_a'],
  ['FUNCTION_GROUP', 'ZFG_A', '/sap/bc/adt/functions/groups/zfg_a'],
  [
    'FUNCTION_MODULE',
    'Z_FM_A',
    '/sap/bc/adt/functions/groups/zfg_a/fmodules/z_fm_a',
  ],
  [
    'BEHAVIOR_DEFINITION',
    'ZBDEF_A',
    '/sap/bc/adt/bo/behaviordefinitions/zbdef_a',
  ],
  ['BEHAVIOR_IMPLEMENTATION', 'ZBP_A', '/sap/bc/adt/oo/classes/zbp_a'],
  ['METADATA_EXTENSION', 'ZDDLX_A', '/sap/bc/adt/ddic/ddlx/sources/zddlx_a'],
  ['INCLUDE', 'ZINCL_A', '/sap/bc/adt/programs/includes/zincl_a'],
  ['TABLE_TYPE', 'ZTTYP_A', '/sap/bc/adt/ddic/tabletypes/zttyp_a'],
  ['MESSAGE_CLASS', 'ZMSAG_A', '/sap/bc/adt/messageclass/zmsag_a'],
];

describe('HandlerWrite delete_check is the one deletion check', () => {
  it('covers every type a deletion request removes, and only those', () => {
    assert.deepStrictEqual(
      TYPES.map(([t]) => t).sort(),
      [...DELETION_TYPES].sort(),
    );
    assert.deepStrictEqual(
      [...writeTypesOf('delete_check', 'onprem')].sort(),
      [...DELETION_TYPES].sort(),
    );
  });

  for (const [object_type, object_name, uri] of TYPES) {
    it(
      format(
        '%s: exactly one request, the deletion check of the object, the same held, answered or 404 (a function module: its metadata read first)',
        object_type,
      ),
      async () => {
        // A function module is named alone, its group in parent_name (SC2).
        const args =
          object_type === 'FUNCTION_MODULE'
            ? { object_type, object_name, parent_name: 'ZFG_A' }
            : { object_type, object_name };
        const held = await check('pending', args);
        const answered = await check({ status: 200, data: ALLOWS }, args);
        const notFound = await check({ status: 404, data: '' }, args);

        // A function module's metadata is read at the group given, and the
        // check sent only when that group holds it (#2).
        const checked = object_type === 'FUNCTION_MODULE';
        const first = checked
          ? [{ method: 'GET', url: MODULE_METADATA, data: undefined }]
          : [];
        const [request, ...more] = answered.sent.slice(first.length);
        if (request === undefined)
          throw new Error('no deletion check was sent');
        assert.deepStrictEqual(more, []);
        assert.deepStrictEqual(answered.sent.slice(0, first.length), first);
        assert.equal(request.method, 'POST');
        assert.equal(request.url, '/sap/bc/adt/deletion/check');
        assert.ok(
          String(request.data).toLowerCase().includes(`adtcore:uri="${uri}"`),
        );
        assert.deepStrictEqual(held.sent, checked ? first : [request]);
        assert.deepStrictEqual(notFound.sent, held.sent);
        assert.notEqual(answered.answer?.isError, true);
        assert.equal(notFound.answer?.isError, true);
      },
    );
  }

  it('answers deletable as SAP permitted it', async () => {
    const answered = await check(
      { status: 200, data: ALLOWS },
      { object_type: 'CLASS', object_name: 'ZMCP_BLD_ANSCH01' },
    );
    assert.notEqual(answered.answer?.isError, true);
    assert.deepStrictEqual(JSON.parse(textOf(answered.answer)), {
      deletable: true,
      object: 'ZMCP_BLD_ANSCH01',
    });
  });

  it('answers a refusal with SAP’s words', async () => {
    const answered = await check(
      { status: 200, data: REFUSES },
      { object_type: 'CLASS', object_name: 'ZMCP_BLD_ANSCH01' },
    );
    assert.equal(answered.sent.length, 1);
    assert.equal(answered.answer?.isError, true);
    assert.ok(
      textOf(answered.answer).includes(
        'You are already editing ZMCP_BLD_ANSCH01',
      ),
    );
  });

  it('a permitted check saying the object does not exist is SAP’s answer, as it came', async () => {
    const answered = await check(
      { status: 200, data: ABSENT },
      { object_type: 'CLASS', object_name: 'ZCL_GONE' },
    );
    assert.notEqual(answered.answer?.isError, true);
    assert.deepStrictEqual(JSON.parse(textOf(answered.answer)), {
      deletable: true,
      object: 'ZCL_GONE',
      message: { type: 'W', text: 'ZCL_GONE does not exist' },
    });
  });

  for (const [args, words] of [
    [{ object_type: 'CLASS', object_name: '  ' }, 'object_name is required'],
    [
      {
        object_type: 'FUNCTION_MODULE',
        object_name: 'Z_FM_A',
        parent_name: '',
      },
      'GROUP|MODULE',
    ],
    [
      { object_type: 'FUNCTION_MODULE', object_name: 'ZFG_A|Z_FM_A' },
      'object_name names the function module alone; its function group goes in parent_name; nothing was sent',
    ],
  ] satisfies [Record<string, unknown>, string][]) {
    it(format('%j: refused before any request', args), async () => {
      const answered = await check({ status: 200, data: ALLOWS }, args);
      assert.deepStrictEqual(answered.sent, []);
      assert.equal(answered.answer?.isError, true);
      assert.ok(textOf(answered.answer).includes(words));
    });
  }

  for (const [args, words] of [
    [
      { object_type: 'CLASS' },
      'Input validation error: Invalid arguments for tool HandlerWrite: object_name is required for delete_check at object_name',
    ],
    [
      { object_type: 'LOCAL_TYPES', object_name: 'ZCL_A' },
      'Invalid arguments for tool HandlerWrite: Invalid option: expected one of "PACKAGE"|',
    ],
  ] satisfies [Record<string, unknown>, string][]) {
    it(
      format('%j: refused by the group contract, nothing sent', args),
      async () => {
        const { connection, sent } = recording({ status: 200, data: ALLOWS });
        await assert.rejects(
          WRITE_READS.call(
            { connection, logger: silent } as unknown as HandlerContext,
            { action: 'delete_check', ...args },
          ),
          (error: Error) => error.message.includes(words),
        );
        assert.deepStrictEqual(sent, []);
      },
    );
  }

  it('a type outside the deletion check is refused by the check itself, before any request', async () => {
    const answered = await check(
      { status: 200, data: ALLOWS },
      { object_type: 'LOCAL_TYPES', object_name: 'ZCL_A' },
      true,
    );
    assert.deepStrictEqual(answered.sent, []);
    assert.equal(answered.answer?.isError, true);
    assert.ok(
      textOf(answered.answer).includes(
        'Unsupported deletion check for object_type: LOCAL_TYPES',
      ),
    );
  });

  it('a function module named alone: the repository search for its group first', async () => {
    const answered = await check('pending', {
      object_type: 'FUNCTION_MODULE',
      object_name: 'Z_FM_A',
    });
    assert.equal(
      answered.sent[0]?.url,
      '/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&query=Z_FM_A&objectType=FUNC',
    );
  });

  it('names no other tool', () => {
    assert.doesNotMatch(TOOL_DEFINITION.description, /Handler[A-Z]/);
  });

  it('asks about an include and a table type on ABAP cloud too', () => {
    const named = writeTypesOf('delete_check', 'cloud');
    for (const type of ['INCLUDE', 'TABLE_TYPE']) {
      assert.ok(named.some((e) => isDeepStrictEqual(e, type)));
    }
    assert.ok(
      memberTokens('HandlerDeletionCheck', 'cloud').includes('INCLUDE'),
    );
  });
});

describe('HandlerWrite delete_check is served by compact’s two sets', () => {
  const context = {
    connection: null,
    logger: silent,
  } as unknown as HandlerContext;
  const namesOf = (
    groups: Array<{
      getHandlers(): Array<{ toolDefinition: { name: string } }>;
    }>,
  ) => groups.flatMap((g) => g.getHandlers().map((e) => e.toolDefinition.name));

  it('the read-only half carries it', () => {
    const read = compactReadOnlyEntries().map((e) => e.toolDefinition.name);
    assert.ok(read.includes('HandlerWrite'));
  });

  for (const [_kind, set] of [
    [
      'compact',
      // The modifying half is not this package's to import; the read-only
      // half is what serves the check in both sets.
      compactToolSetOf({
        readOnly: compactReadOnlyEntries,
        data: compactDataEntries,
        modify: () => [],
      }),
    ],
    [
      'ro',
      compactReadOnlyToolSetOf({
        readOnly: compactReadOnlyEntries,
        data: compactDataEntries,
        run: compactRunEntries,
      }),
    ],
  ] satisfies [string, ReturnType<typeof compactToolSetOf>][]) {
    it(format('%s serves it', _kind), () => {
      assert.ok(
        namesOf(
          set.groups(context, 'stdio', { dataTools: false }) as never,
        ).includes('HandlerWrite'),
      );
    });
  }
});
