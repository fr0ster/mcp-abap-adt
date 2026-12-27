/**
 * Compact `HandlerUpdatePartial` (spec §8): one operation, the update of a
 * part under the lock the model holds. Its requests are the base read(s),
 * the `PUT` under the given handle and the read back — no lock, no unlock,
 * no check, no activation. Real adt-clients code runs over a recording
 * connection; nothing of it is doubled.
 *
 * Pinned: the trace per row of spec §3 with the given handle; a handle the
 * instance does not hold refused before any request (the server's
 * `heldLockOf`, and the handler's own check); drift and every refusal with
 * zero `PUT`; the schema (`lock_handle` required, no `activate`, no program
 * or include on the cloud); the tool in every compact write set and in no
 * compact `-ro` set.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { moduleMetadataDocument } from '../../../src/__tests__/helpers/functionModuleMetadata';
import { holding } from '../../../src/__tests__/helpers/heldLocks';
import {
  declaredRequired,
  listedJson,
} from '../../../src/__tests__/helpers/listedJson';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import {
  LOCK_SUCCESS_XML,
  recordingConnection,
} from '../../../src/__tests__/helpers/recordingConnection';
import { TestMcpServer } from '../../../src/__tests__/helpers/TestMcpServer';
import { COMPACT_READ_ONLY_TOOL_NAMES } from '../../../src/lib/access/compactReadOnlyTools';
import { noopLogger } from '../../../src/lib/handlerLogger';
import {
  defineTool,
  type HandlerContext,
  schemaOn,
  type ToolArgs,
} from '../../../src/lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../src/lib/handlers/registry/CompositeHandlersRegistry';
import { noConnectionContext } from '../../../src/lib/handlers/registry/expositionRegistry';
import { sourceHash } from '../../../src/lib/sourceParts/sourceHash';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { compactToolSetOf, readOnlyToolNames } from '../../../src/lib/toolSet';
import { CompactModifyHandlersGroup, compactModifyEntries } from '../group';
import {
  handleHandlerUpdatePartial,
  TOOL_DEFINITION,
} from '../handlers/handleHandlerUpdatePartial';

const TOOL = 'HandlerUpdatePartial';
const HANDLE = 'HANDLE-OF-THE-MODEL';
/** The handle the recording connection's every LOCK answers. */
const ISSUED = 'B92E65858E83454C783181344F429D4BFD8E395D';
const TRANSPORT = 'A4HK900123';

const T = 'L1\nL2\nL3\nL4\nL5\n';
/** T with line 3 changed: what the one include edit makes of it. */
const M = 'L1\nL2\nX3\nL4\nL5\n';
const CHANGE_LINE_3 = {
  relative_to: 'include',
  diff: '@@ -3,1 +3,1 @@\n-L3\n+X3\n',
} as const;

const CLASS_URL = '/sap/bc/adt/oo/classes/zcl_a';
const FM_URL = '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm';
const FM_METADATA = `GET ${FM_URL}?version=workingArea`;

before(() => {
  setSystemContext({ masterSystem: 'SID', responsible: 'SAPUSER01' });
});
after(() => resetSystemContextCache());

// ---------------------------------------------------------------------------
// A connection answering by request.
// ---------------------------------------------------------------------------

interface Reply {
  data?: string;
  status?: number;
}

interface Sent {
  method: string;
  url: string;
  data: unknown;
}

/**
 * `replies['METHOD url']` answers that request, one reply per request in
 * order; once used up (or never given), a `LOCK` answers a lock handle,
 * anything else `200` empty.
 */
function routed(replies: Record<string, Reply[]> = {}) {
  const sent: Sent[] = [];
  const queues = new Map(
    Object.entries(replies).map(([key, list]) => [key, [...list]]),
  );
  const connection: IAbapConnection = {
    async connect() {},
    async getBaseUrl() {
      return 'https://example.com';
    },
    getSessionId() {
      return null;
    },
    setSessionType() {},
    async makeAdtRequest<R = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<R, D>> {
      sent.push({
        method: options.method,
        url: options.url,
        data: options.data,
      });
      const reply = queues.get(`${options.method} ${options.url}`)?.shift();
      const data =
        reply?.data ??
        (options.url.includes('_action=LOCK') ? LOCK_SUCCESS_XML : '');
      const status = reply?.status ?? 200;
      if (status >= 400) {
        throw Object.assign(new Error(`Request failed with status ${status}`), {
          response: { status, statusText: 'Error', data, headers: {} },
        });
      }
      // A recorded body is text; `R` is the caller's view of it.
      return { data: data as R, status, statusText: 'OK', headers: {} };
    },
  };
  declareSystemKind(connection, 'onprem');
  return {
    connection,
    sent,
    trace: () => sent.map((r) => `${r.method} ${r.url}`),
  };
}

function payloadOf(answer: object): Record<string, unknown> {
  const listed: unknown = Reflect.get(answer, 'content');
  const content: unknown[] = Array.isArray(listed) ? listed : [];
  const first: unknown = content[0];
  const text =
    typeof first === 'object' &&
    first !== null &&
    'text' in first &&
    typeof first.text === 'string'
      ? first.text
      : '{}';
  return text.startsWith('{') ? JSON.parse(text) : { message: text };
}

const read = (include: string, version: 'active' | 'inactive') =>
  `GET ${include}?version=${version}`;

// ---------------------------------------------------------------------------
// The rows of spec §3, as the compact tool names them.
// ---------------------------------------------------------------------------

interface Row {
  name: string;
  args: {
    object_type: string;
    object_name: string;
    function_group_name?: string;
  };
  include: string;
  /** The function module: its group check first, its long-polling read back. */
  module?: true;
}

const ROWS: Row[] = [
  {
    name: 'CLASS main',
    args: { object_type: 'CLASS', object_name: 'zcl_a' },
    include: `${CLASS_URL}/source/main`,
  },
  ...['implementations', 'definitions', 'macros', 'testclasses'].map(
    (local): Row => ({
      name: `CLASS ${local}`,
      args: { object_type: 'CLASS', object_name: 'zcl_a' },
      include: `${CLASS_URL}/includes/${local}`,
    }),
  ),
  {
    name: 'INTERFACE',
    args: { object_type: 'INTERFACE', object_name: 'zif_a' },
    include: '/sap/bc/adt/oo/interfaces/zif_a/source/main',
  },
  {
    name: 'PROGRAM main',
    args: { object_type: 'PROGRAM', object_name: 'zprog' },
    include: '/sap/bc/adt/programs/programs/zprog/source/main',
  },
  {
    name: 'INCLUDE',
    args: { object_type: 'INCLUDE', object_name: 'zinc' },
    include: '/sap/bc/adt/programs/includes/zinc/source/main',
  },
  {
    name: "FUNCTION_GROUP's include",
    args: { object_type: 'FUNCTION_GROUP', object_name: 'zfg' },
    include: '/sap/bc/adt/functions/groups/zfg/includes/lzfgtop/source/main',
  },
  {
    name: 'FUNCTION_MODULE',
    args: {
      object_type: 'FUNCTION_MODULE',
      object_name: 'z_fm',
      function_group_name: 'zfg',
    },
    include: `${FM_URL}/source/main`,
    module: true,
  },
];

const CLASS_ROW = ROWS[0] as Row;

const readBack = (row: Row) =>
  row.module === true
    ? `${read(row.include, 'inactive')}&withLongPolling=true`
    : read(row.include, 'inactive');

/** The replies of a row: `active` and `inactive` its base texts, `back` its read back. */
function repliesOf(
  row: Row,
  active: string,
  inactive: string,
  back: string,
): Record<string, Reply[]> {
  const replies: Record<string, Reply[]> = {
    ...(row.module === true
      ? { [FM_METADATA]: [{ data: moduleMetadataDocument('Z_FM', 'ZFG') }] }
      : {}),
    [read(row.include, 'active')]: [{ data: active }],
    [read(row.include, 'inactive')]: [{ data: inactive }],
  };
  replies[readBack(row)] = [...(replies[readBack(row)] ?? []), { data: back }];
  return replies;
}

function callOf(row: Row, extra: ToolArgs = {}): ToolArgs {
  return {
    ...row.args,
    include: row.include,
    source_hash: sourceHash(T),
    edits: [CHANGE_LINE_3],
    lock_handle: HANDLE,
    ...extra,
  };
}

/** The same edit as HandlerWrite takes it: the class's own source, no link. */
function writeCallOf(row: Row, extra: ToolArgs = {}): ToolArgs {
  return {
    action: 'update',
    part: 'edits',
    ...row.args,
    source_hash: sourceHash(T),
    edits: [CHANGE_LINE_3],
    lock_handle: HANDLE,
    ...extra,
  };
}

/** The served entry, its schema parsed for the connection's variant. */
const entry = defineTool(TOOL_DEFINITION, handleHandlerUpdatePartial);

/** A call of the served entry with `HANDLE` held by the instance. */
async function call(
  connection: IAbapConnection,
  args: ToolArgs,
  extra: Partial<HandlerContext> = {},
) {
  const context: HandlerContext = {
    connection,
    heldLocks: holding(HANDLE),
    ...extra,
  };
  const answer = await entry.call(context, args);
  return { isError: answer.isError === true, payload: payloadOf(answer) };
}

const isPut = (s: Sent) => s.method === 'PUT';
const isLockOrUnlock = (s: Sent) => s.url.includes('_action=');

// ---------------------------------------------------------------------------
// The trace per row.
// ---------------------------------------------------------------------------

describe('HandlerUpdatePartial: the trace per row under the given handle', () => {
  for (const row of ROWS) {
    it(`${row.name}: the base reads, the PUT with the handle, the read back; no lock, unlock or check`, async () => {
      const ours = routed(repliesOf(row, T, T, M));
      const answer = await call(ours.connection, callOf(row));
      assert.equal(answer.isError, false, JSON.stringify(answer.payload));
      const put = ours.sent.find(isPut);
      assert.ok(put !== undefined);
      assert.ok(put.url.startsWith(`${row.include}?lockHandle=${HANDLE}`));
      assert.equal(put.data, M);
      assert.deepStrictEqual(ours.trace(), [
        ...(row.module === true ? [FM_METADATA] : []),
        read(row.include, 'active'),
        read(row.include, 'inactive'),
        `PUT ${put.url}`,
        readBack(row),
      ]);
      assert.equal(ours.sent.filter(isLockOrUnlock).length, 0);
      assert.deepStrictEqual(answer.payload, {
        result: 'SUCCESS',
        include: row.include,
        edits: [{ first_line: 3, last_line: 3 }],
        source_hash: sourceHash(M),
      });
    });
  }

  it('CLASS main, written out: the transport request on the PUT; version inactive reads once', async () => {
    const ours = routed(repliesOf(CLASS_ROW, T, T, M));
    const answer = await call(
      ours.connection,
      callOf(CLASS_ROW, {
        version: 'inactive',
        transport_request: TRANSPORT,
        edits: [
          {
            relative_to: 'part',
            first_line: 3,
            last_line: 4,
            diff: '@@ -1,1 +1,1 @@\n-L3\n+X3\n',
          },
        ],
      }),
    );
    assert.equal(answer.isError, false, JSON.stringify(answer.payload));
    assert.deepStrictEqual(ours.trace(), [
      `GET ${CLASS_URL}/source/main?version=inactive`,
      `PUT ${CLASS_URL}/source/main?lockHandle=${HANDLE}&corrNr=${TRANSPORT}`,
      `GET ${CLASS_URL}/source/main?version=inactive`,
    ]);
    assert.deepStrictEqual(answer.payload.edits, [
      { first_line: 3, last_line: 4 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// A handle the instance does not hold.
// ---------------------------------------------------------------------------

describe('HandlerUpdatePartial: a handle the instance does not hold', () => {
  it('called directly: refused, nothing sent', async () => {
    const ours = routed(repliesOf(CLASS_ROW, T, T, M));
    for (const context of [
      { connection: ours.connection },
      { connection: ours.connection, heldLocks: holding('ANOTHER-HANDLE') },
    ]) {
      const answer = await entry.call(context, callOf(CLASS_ROW));
      assert.equal(answer.isError, true);
      assert.ok(
        JSON.stringify(payloadOf(answer)).includes(
          'lock_handle is not held by this instance',
        ),
        JSON.stringify(payloadOf(answer)),
      );
    }
    assert.deepStrictEqual(ours.sent, []);
  });

  /** A client of a server instance serving the compact write tools. */
  async function instance() {
    const connection = recordingConnection([
      undefined,
      { data: T },
      { data: T },
      undefined,
      { data: M },
    ]);
    declareSystemKind(connection, 'onprem');
    const connect = mock.method(connection, 'connect');
    const context = { connection, logger: noopLogger, systemType: 'onprem' };
    const server = new TestMcpServer({
      connection,
      systemType: 'onprem',
      logger: noopLogger,
      handlersRegistry: new CompositeHandlersRegistry([
        new CompactModifyHandlersGroup(context),
      ]),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'partial', version: '1' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    return {
      connection,
      connect,
      call: async (name: string, args: ToolArgs) => {
        const answer = await client.callTool({ name, arguments: args });
        return {
          isError: answer.isError === true,
          payload: payloadOf(answer),
        };
      },
      close: () => client.close(),
    };
  }

  it('through a server instance: refused before a connection is taken, nothing sent', async () => {
    const server = await instance();
    const answer = await server.call('HandlerWrite', writeCallOf(CLASS_ROW));
    await server.close();
    assert.equal(answer.isError, true);
    assert.ok(
      JSON.stringify(answer.payload).includes(
        'lock_handle is not held by this instance',
      ),
    );
    assert.deepStrictEqual(server.connection.requests, []);
    assert.equal(server.connect.mock.callCount(), 0);
  });

  it("through a server instance: under the handle the instance's own lock gave, written", async () => {
    const server = await instance();
    const locked = await server.call('HandlerWrite', {
      action: 'lock',
      object_type: 'CLASS',
      object_name: 'ZCL_A',
    });
    assert.equal(locked.payload.lock_handle, ISSUED);
    const answer = await server.call(
      'HandlerWrite',
      writeCallOf(CLASS_ROW, { lock_handle: ISSUED }),
    );
    await server.close();
    assert.equal(answer.isError, false, JSON.stringify(answer.payload));
    assert.deepStrictEqual(
      server.connection.requests.map((r) => `${r.method} ${r.url}`),
      [
        `POST ${CLASS_URL}?_action=LOCK&accessMode=MODIFY`,
        `GET ${CLASS_URL}/source/main?version=active`,
        `GET ${CLASS_URL}/source/main?version=inactive`,
        `PUT ${CLASS_URL}/source/main?lockHandle=${ISSUED}`,
        `GET ${CLASS_URL}/source/main?version=inactive`,
      ],
    );
    assert.equal(answer.payload.source_hash, sourceHash(M));
  });
});

// ---------------------------------------------------------------------------
// Drift and the refusals: zero PUT.
// ---------------------------------------------------------------------------

describe('HandlerUpdatePartial: drift and every refusal, zero PUT', () => {
  it('source_changed: the current hash, the base reads only', async () => {
    const ours = routed(repliesOf(CLASS_ROW, M, M, M));
    const answer = await call(ours.connection, callOf(CLASS_ROW));
    assert.equal(answer.isError, true);
    assert.equal(answer.payload.code, 'source_changed');
    assert.equal(answer.payload.source_hash, sourceHash(M));
    assert.equal(answer.payload.version, 'active');
    assert.deepStrictEqual(ours.trace(), [
      read(CLASS_ROW.include, 'active'),
      read(CLASS_ROW.include, 'inactive'),
    ]);
  });

  it('inactive_version: the base reads only', async () => {
    const ours = routed(repliesOf(CLASS_ROW, T, M, M));
    const answer = await call(ours.connection, callOf(CLASS_ROW));
    assert.equal(answer.payload.code, 'inactive_version');
    assert.equal(ours.sent.length, 2);
    assert.equal(ours.sent.filter(isPut).length, 0);
  });

  const UNDER_THE_LOCK: [string, ToolArgs['edits'], Record<string, unknown>][] =
    [
      [
        'part_outside',
        [
          {
            relative_to: 'part',
            first_line: 4,
            last_line: 9,
            diff: '@@ -1,1 +1,1 @@\n-L4\n+X4\n',
          },
        ],
        { code: 'part_outside', edit: 0, lines: 5 },
      ],
      [
        'hunk_outside',
        [{ relative_to: 'include', diff: '@@ -7,1 +7,1 @@\n-L7\n+X7\n' }],
        { code: 'hunk_outside', edit: 0, hunk: 0 },
      ],
      [
        'hunk_mismatch',
        [{ relative_to: 'include', diff: '@@ -3,1 +3,1 @@\n-L9\n+X3\n' }],
        { code: 'hunk_mismatch', edit: 0, hunk: 0, line: 3, expected: 'L9' },
      ],
      [
        'edits_overlap',
        [
          CHANGE_LINE_3,
          { relative_to: 'include', diff: '@@ -3,1 +3,1 @@\n-L3\n+Y3\n' },
        ],
        { code: 'edits_overlap', edits: [0, 1] },
      ],
    ];
  for (const [name, edits, refusal] of UNDER_THE_LOCK) {
    it(`${name}: its code and fields, the base reads only`, async () => {
      const ours = routed(repliesOf(CLASS_ROW, T, T, M));
      const answer = await call(ours.connection, callOf(CLASS_ROW, { edits }));
      assert.equal(answer.isError, true);
      const { message, ...fields } = answer.payload;
      assert.equal(typeof message, 'string');
      assert.deepStrictEqual(fields, refusal);
      assert.equal(ours.sent.filter(isPut).length, 0);
      assert.equal(ours.sent.filter(isLockOrUnlock).length, 0);
      assert.equal(ours.sent.length, 2);
    });
  }

  const BEFORE_ANY_REQUEST: [string, ToolArgs, Record<string, unknown>][] = [
    // Each object under its own compact type: a program's include is
    // INCLUDE, a function module FUNCTION_MODULE (the full tool takes both).
    [
      "include_not_member: a program's include under PROGRAM",
      callOf(CLASS_ROW, {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        include: '/sap/bc/adt/programs/includes/zprog_top/source/main',
      }),
      {
        code: 'include_not_member',
        include: '/sap/bc/adt/programs/includes/zprog_top/source/main',
        write_as: 'INCLUDE',
        message:
          'The include is not written as PROGRAM: write it with object_type INCLUDE, nothing was sent.',
      },
    ],
    [
      'include_not_member: a function module under FUNCTION_GROUP',
      callOf(CLASS_ROW, {
        object_type: 'FUNCTION_GROUP',
        object_name: 'zfg',
        include: `${FM_URL}/source/main`,
      }),
      {
        code: 'include_not_member',
        include: `${FM_URL}/source/main`,
        write_as: 'FUNCTION_MODULE',
        message:
          'The include is not written as FUNCTION_GROUP: write it with object_type FUNCTION_MODULE, nothing was sent.',
      },
    ],
    ['edits_empty', callOf(CLASS_ROW, { edits: [] }), { code: 'edits_empty' }],
    [
      'diff_malformed',
      callOf(CLASS_ROW, {
        edits: [CHANGE_LINE_3, { relative_to: 'include', diff: 'no hunk' }],
      }),
      { code: 'diff_malformed', edit: 1 },
    ],
    [
      'include_not_member',
      callOf(CLASS_ROW, {
        include: '/sap/bc/adt/oo/classes/zcl_b/source/main',
      }),
      { code: 'include_not_member', write_as: undefined },
    ],
    [
      'not_writable',
      callOf(CLASS_ROW, {
        object_type: 'FUNCTION_GROUP',
        object_name: 'zfg',
        include: '/sap/bc/adt/functions/groups/zfg/source/main',
      }),
      { code: 'not_writable' },
    ],
  ];
  for (const [name, args, expected] of BEFORE_ANY_REQUEST) {
    it(`${name}: refused, nothing sent`, async () => {
      const ours = routed(repliesOf(CLASS_ROW, T, T, M));
      const answer = await call(ours.connection, args);
      assert.equal(answer.isError, true);
      for (const [key, value] of Object.entries(expected)) {
        assert.deepStrictEqual(answer.payload[key], value, key);
      }
      assert.deepStrictEqual(ours.sent, []);
    });
  }

  it('a stated legacy system: not_served_on_legacy, nothing sent', async () => {
    const ours = routed(repliesOf(CLASS_ROW, T, T, M));
    const answer = await call(ours.connection, callOf(CLASS_ROW), {
      systemType: 'legacy',
    });
    assert.equal(answer.payload.code, 'not_served_on_legacy');
    assert.deepStrictEqual(ours.sent, []);
  });

  it('a function module in another group: the group check alone, nothing written', async () => {
    const row = ROWS.find((r) => r.name === 'FUNCTION_MODULE') as Row;
    const ours = routed({
      [FM_METADATA]: [{ data: moduleMetadataDocument('Z_FM', 'ZOTHER') }],
    });
    const answer = await call(ours.connection, callOf(row));
    assert.equal(answer.isError, true);
    assert.deepStrictEqual(ours.trace(), [FM_METADATA]);
  });

  it('SAP refuses the PUT: its refusal answered, no read back', async () => {
    const ours = routed({
      ...repliesOf(CLASS_ROW, T, T, M),
      [`PUT ${CLASS_URL}/source/main?lockHandle=${HANDLE}`]: [{ status: 403 }],
    });
    const answer = await call(ours.connection, callOf(CLASS_ROW));
    assert.equal(answer.isError, true);
    assert.deepStrictEqual(ours.trace(), [
      read(CLASS_ROW.include, 'active'),
      read(CLASS_ROW.include, 'inactive'),
      `PUT ${CLASS_URL}/source/main?lockHandle=${HANDLE}`,
    ]);
  });
});

// ---------------------------------------------------------------------------
// The schema.
// ---------------------------------------------------------------------------

describe('HandlerUpdatePartial: the schema', () => {
  const members = (variant: 'onprem' | 'cloud') => {
    const shape = schemaOn(TOOL_DEFINITION, variant).shape;
    return Reflect.get(shape.object_type, 'options');
  };

  it('on premise every type read in parts; on the cloud no PROGRAM or INCLUDE', () => {
    assert.deepStrictEqual(members('onprem'), [
      'CLASS',
      'INTERFACE',
      'PROGRAM',
      'INCLUDE',
      'FUNCTION_GROUP',
      'FUNCTION_MODULE',
    ]);
    assert.deepStrictEqual(members('cloud'), [
      'CLASS',
      'INTERFACE',
      'FUNCTION_GROUP',
      'FUNCTION_MODULE',
    ]);
  });

  it('on the cloud a call naming PROGRAM or INCLUDE is refused, nothing sent', async () => {
    for (const row of ROWS.filter(
      (r) =>
        r.args.object_type === 'PROGRAM' || r.args.object_type === 'INCLUDE',
    )) {
      const ours = routed();
      declareSystemKind(ours.connection, 'cloud');
      await assert.rejects(
        call(ours.connection, callOf(row)),
        /Invalid arguments for tool HandlerUpdatePartial/,
      );
      assert.deepStrictEqual(ours.sent, []);
    }
  });

  for (const [what, args] of [
    ['without lock_handle', { lock_handle: undefined }],
    ['with a blank lock_handle', { lock_handle: '  ' }],
    [
      'a part edit without its lines',
      { edits: [{ relative_to: 'part', diff: CHANGE_LINE_3.diff }] },
    ],
    ['version workingArea', { version: 'workingArea' }],
  ] as const) {
    it(`a call ${what}: refused by the schema, nothing sent`, async () => {
      const ours = routed();
      const base = callOf(CLASS_ROW, args);
      const sent = Object.fromEntries(
        Object.entries(base).filter(([, value]) => value !== undefined),
      );
      await assert.rejects(
        call(ours.connection, sent),
        /Invalid arguments for tool HandlerUpdatePartial/,
      );
      assert.deepStrictEqual(ours.sent, []);
    });
  }

  it('a function module without function_group_name passes the schema: its group comes from the repository search', () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      const schema = schemaOn(TOOL_DEFINITION, variant);
      const parsed = schema.safeParse(
        callOf(CLASS_ROW, {
          object_type: 'FUNCTION_MODULE',
          object_name: 'z_fm',
          include: `${FM_URL}/source/main`,
        }),
      );
      assert.equal(parsed.success, true, variant);
    }
  });

  it('names lock_handle required and takes no activate, on both variants', () => {
    for (const variant of ['onprem', 'cloud'] as const) {
      const schema = schemaOn(TOOL_DEFINITION, variant);
      assert.deepStrictEqual(declaredRequired(schema), [
        'object_type',
        'object_name',
        'include',
        'source_hash',
        'edits',
        'lock_handle',
      ]);
      assert.equal(listedJson(schema).properties?.activate, undefined, variant);
    }
  });

  it('the object_type words name the lock each type writes under', () => {
    const text =
      TOOL_DEFINITION.inputSchema.shape.object_type.description ?? '';
    for (const words of [
      'CLASS: a class or its local includes, under the lock of the class.',
      'FUNCTION_GROUP: an include of the group, under the lock of that include, locked as FUNCTION_INCLUDE.',
    ]) {
      assert.ok(text.includes(words), `${words}\n${text}`);
    }
  });
});

// ---------------------------------------------------------------------------
// The sets.
// ---------------------------------------------------------------------------

describe('HandlerUpdatePartial: the sets', () => {
  it("in the modify half as HandlerWrite's update, with the server-side held-lock reader", () => {
    const found = compactModifyEntries().find(
      (each) => each.toolDefinition.name === 'HandlerWrite',
    );
    assert.ok(found !== undefined);
    assert.equal(
      found.heldLockOf?.({
        action: 'update',
        part: 'edits',
        object_type: 'CLASS',
        lock_handle: HANDLE,
      }),
      HANDLE,
    );
  });

  it('HandlerWrite in every compact write set, on every transport', () => {
    const set = compactToolSetOf({
      readOnly: () => [],
      data: () => [],
      modify: compactModifyEntries,
    });
    for (const transport of ['stdio', 'http'] as const) {
      const names = set
        .groups(noConnectionContext(), transport, { dataTools: true })
        .flatMap((group) => group.getHandlers())
        .map((each) => each.toolDefinition.name);
      assert.ok(names.includes('HandlerWrite'), transport);
    }
  });

  it('in no compact -ro set', () => {
    assert.equal(readOnlyToolNames().has(TOOL), false);
    // The constant pinned against the read-only half's builders.
    assert.equal(COMPACT_READ_ONLY_TOOL_NAMES.includes(TOOL), false);
  });
});
