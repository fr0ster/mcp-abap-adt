/**
 * The partial update's sequence (spec §4) over a connection that answers by
 * request — real adt-clients code, no SAP, no analyzer.
 *
 * **The trace per row** is proven against the row's own `Update<Type>`
 * handler, run over the same kind of connection: its requests with the base
 * read(s) added after the `LOCK` and the read back before the `UNLOCK` (the
 * function module's own long-polling read moved there as that read back).
 * Any other request, or another order, fails. The class row's and the
 * function module's traces are also written out literally.
 *
 * Base and drift (spec §9), the chain, the read buffer ignored, the hash of
 * a non-ASCII include, a failure after the lock (`UNLOCK` sent),
 * `activate: true`, the model's lock (`updateUnderHandle`) and every refusal
 * of spec §6 with its code, its fields and its requests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import { handleUpdateClass } from '../../../handlers/class/high/handleUpdateClass';
import { handleUpdateLocalDefinitions } from '../../../handlers/class/high/handleUpdateLocalDefinitions';
import { handleUpdateLocalMacros } from '../../../handlers/class/high/handleUpdateLocalMacros';
import { handleUpdateLocalTestClass } from '../../../handlers/class/high/handleUpdateLocalTestClass';
import { handleUpdateLocalTypes } from '../../../handlers/class/high/handleUpdateLocalTypes';
import { handleUpdateFunctionModule } from '../../../handlers/function/high/handleUpdateFunctionModule';
import { handleUpdateFunctionInclude } from '../../../handlers/function_include/high/handleUpdateFunctionInclude';
import { handleUpdateInclude } from '../../../handlers/include/high/handleUpdateInclude';
import { handleUpdateInterface } from '../../../handlers/interface/high/handleUpdateInterface';
import { handleUpdateProgram } from '../../../handlers/program/high/handleUpdateProgram';
import type { McpResult } from '../../../lib/answer';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { codeAnalyzerOf } from '../../../lib/sourceParts/codeAnalyzer';
import * as merge from '../../../lib/sourceParts/merge';
import {
  type EditArg,
  type PartialUpdateInput,
  parsedEditsOf,
  updateOwnLocked,
  updateUnderHandle,
} from '../../../lib/sourceParts/partialUpdate';
import {
  InstanceReadBuffer,
  type ReadBufferScope,
} from '../../../lib/sourceParts/readBuffer';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import type {
  AnalyzerMembers,
  CodeAnalyzer,
  SourceObject,
} from '../../../lib/sourceParts/types';
import { resetSystemContextCache } from '../../../lib/systemContext';
import { declareSystemKind } from '../../../lib/systemKind';
import { moduleMetadataDocument } from '../../helpers/functionModuleMetadata';
import { setSystemContext } from '../../helpers/processSystemContext';
import {
  LOCK_SUCCESS_XML,
  RUNS_DISCOVERY,
} from '../../helpers/recordingConnection';

// ---------------------------------------------------------------------------
// The connection: answers by request, records every request.
// ---------------------------------------------------------------------------

interface Reply {
  data?: string;
  status?: number;
  headers?: Record<string, string>;
}

interface Sent {
  method: string;
  url: string;
  headers: Record<string, string>;
  data: unknown;
}

interface Routed {
  connection: IAbapConnection;
  sent: Sent[];
  /** Every request as `METHOD url`, in order. */
  trace(): string[];
}

/**
 * `replies['METHOD url']` answers that request, one reply per request in
 * order; once used up (or never given), a `LOCK` answers a lock handle, the
 * discovery the activation collections, anything else `200` empty.
 */
function routed(replies: Record<string, Reply[]> = {}): Routed {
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
    async makeAdtRequest<T = unknown, D = unknown>(
      options: IAbapRequestOptions,
    ): Promise<IAdtWireResponse<T, D>> {
      sent.push({
        method: options.method,
        url: options.url,
        headers: { ...(options.headers ?? {}) },
        data: options.data,
      });
      const reply = queues.get(`${options.method} ${options.url}`)?.shift();
      const data =
        reply?.data ??
        (options.url.includes('_action=LOCK')
          ? LOCK_SUCCESS_XML
          : options.url === '/sap/bc/adt/discovery'
            ? RUNS_DISCOVERY
            : '');
      const status = reply?.status ?? 200;
      if (status >= 400) {
        // What a transport rejects with on a non-2xx: an error carrying the response.
        throw Object.assign(new Error(`Request failed with status ${status}`), {
          response: {
            status,
            statusText: 'Error',
            data,
            headers: reply?.headers ?? {},
          },
        });
      }
      // A recorded body is text; `T` is the caller's view of it.
      return {
        data: data as T,
        status,
        statusText: 'OK',
        headers: reply?.headers ?? {},
      };
    },
  };
  declareSystemKind(connection, 'onprem');
  return {
    connection,
    sent,
    trace: () => sent.map((r) => `${r.method} ${r.url}`),
  };
}

function contextOver(
  connection: IAbapConnection,
  extra: Partial<HandlerContext> = {},
): HandlerContext {
  return { connection, logger: undefined, ...extra };
}

function payloadOf(result: McpResult): Record<string, unknown> {
  const text = result.content[0]?.text ?? '{}';
  return text.startsWith('{') ? JSON.parse(text) : { result: text };
}

before(() => {
  setSystemContext({ masterSystem: 'SID', responsible: 'SAPUSER01' });
});
after(() => resetSystemContextCache());

// ---------------------------------------------------------------------------
// The texts.
// ---------------------------------------------------------------------------

const T = 'L1\nL2\nL3\nL4\nL5\n';
/** T with line 3 changed: what one include edit makes of it. */
const M = 'L1\nL2\nX3\nL4\nL5\n';
const CHANGE_LINE_3: EditArg = {
  relative_to: 'include',
  diff: '@@ -3,1 +3,1 @@\n-L3\n+X3\n',
};

function edits(list: EditArg[] = [CHANGE_LINE_3]): merge.ParsedEdit[] {
  const parsed = parsedEditsOf(list);
  assert.ok(Array.isArray(parsed), JSON.stringify(parsed));
  return parsed;
}

// ---------------------------------------------------------------------------
// The rows of spec §3.
// ---------------------------------------------------------------------------

interface Row {
  name: string;
  object: SourceObject;
  include: string;
  /** The row's `Update<Type>` handler writing `source`. */
  handler: (
    context: HandlerContext,
    source: string,
    activate: boolean,
  ) => Promise<McpResult>;
  /** Replies the row's own requests need beyond the defaults (the group check). */
  replies?: Record<string, Reply[]>;
  /** The handler's long-polling read, moved before the unlock (function module). */
  longPolling?: true;
}

const CLASS: SourceObject = { type: 'CLAS/OC', name: 'ZCL_A' };
const CLASS_URL = '/sap/bc/adt/oo/classes/zcl_a';
const FM_URL = '/sap/bc/adt/functions/groups/zfg/fmodules/z_fm';
const FM_METADATA = `GET ${FM_URL}?version=workingArea`;
const FM_REPLIES = {
  [FM_METADATA]: [{ data: moduleMetadataDocument('Z_FM', 'ZFG') }],
};

const classLocal = (
  name: string,
  local: string,
  handler: (
    context: HandlerContext,
    source: string,
    activate: boolean,
  ) => Promise<McpResult>,
): Row => ({
  name,
  object: CLASS,
  include: `${CLASS_URL}/includes/${local}`,
  handler,
});

const ROWS: Row[] = [
  {
    name: 'class main',
    object: CLASS,
    include: `${CLASS_URL}/source/main`,
    handler: (c, source, activate) =>
      handleUpdateClass(c, {
        class_name: 'ZCL_A',
        source_code: source,
        activate,
      }),
  },
  classLocal('class implementations', 'implementations', (c, s, a) =>
    handleUpdateLocalTypes(c, {
      class_name: 'ZCL_A',
      local_types_code: s,
      activate_on_update: a,
    }),
  ),
  classLocal('class definitions', 'definitions', (c, s, a) =>
    handleUpdateLocalDefinitions(c, {
      class_name: 'ZCL_A',
      definitions_code: s,
      activate_on_update: a,
    }),
  ),
  classLocal('class macros', 'macros', (c, s, a) =>
    handleUpdateLocalMacros(c, {
      class_name: 'ZCL_A',
      macros_code: s,
      activate_on_update: a,
    }),
  ),
  classLocal('class test classes', 'testclasses', (c, s, a) =>
    handleUpdateLocalTestClass(c, {
      class_name: 'ZCL_A',
      test_class_code: s,
      activate_on_update: a,
    }),
  ),
  {
    name: 'interface',
    object: { type: 'INTF/OI', name: 'ZIF_A' },
    include: '/sap/bc/adt/oo/interfaces/zif_a/source/main',
    handler: (c, source, activate) =>
      handleUpdateInterface(c, {
        interface_name: 'ZIF_A',
        source_code: source,
        activate,
      }),
  },
  {
    name: 'program',
    object: { type: 'PROG/P', name: 'ZPROG' },
    include: '/sap/bc/adt/programs/programs/zprog/source/main',
    handler: (c, source, activate) =>
      handleUpdateProgram(c, {
        program_name: 'ZPROG',
        source_code: source,
        activate,
      }),
  },
  {
    name: "a program's include",
    object: { type: 'PROG/P', name: 'ZPROG' },
    include: '/sap/bc/adt/programs/includes/zprog_top/source/main',
    handler: (c, source, activate) =>
      handleUpdateInclude(c, {
        include_name: 'ZPROG_TOP',
        source_code: source,
        activate,
      }),
  },
  {
    name: 'include',
    object: { type: 'PROG/I', name: 'ZINC' },
    include: '/sap/bc/adt/programs/includes/zinc/source/main',
    handler: (c, source, activate) =>
      handleUpdateInclude(c, {
        include_name: 'ZINC',
        source_code: source,
        activate,
      }),
  },
  {
    name: 'function group include',
    object: { type: 'FUGR/F', name: 'ZFG' },
    include: '/sap/bc/adt/functions/groups/zfg/includes/lzfgtop/source/main',
    handler: (c, source, activate) =>
      handleUpdateFunctionInclude(c, {
        function_group_name: 'ZFG',
        include_name: 'LZFGTOP',
        source_code: source,
        activate,
      }),
  },
  {
    name: 'function module (FUGR/FF)',
    object: { type: 'FUGR/FF', name: 'Z_FM', group: 'ZFG' },
    include: `${FM_URL}/source/main`,
    handler: (c, source, activate) =>
      handleUpdateFunctionModule(c, {
        function_group_name: 'ZFG',
        function_module_name: 'Z_FM',
        source_code: source,
        activate,
      }),
    replies: FM_REPLIES,
    longPolling: true,
  },
  {
    name: 'function module (FUGR/F)',
    object: { type: 'FUGR/F', name: 'ZFG' },
    include: `${FM_URL}/source/main`,
    handler: (c, source, activate) =>
      handleUpdateFunctionModule(c, {
        function_group_name: 'ZFG',
        function_module_name: 'Z_FM',
        source_code: source,
        activate,
      }),
    replies: FM_REPLIES,
    longPolling: true,
  },
];

const read = (include: string, version: 'active' | 'inactive') =>
  `GET ${include}?version=${version}`;

/** The read back: the function module's is its long-polling read. */
const readBack = (row: Row) =>
  row.longPolling === true
    ? `${read(row.include, 'inactive')}&withLongPolling=true`
    : read(row.include, 'inactive');

/** The replies of a row whose active and inactive texts are `active` and `inactive`, read back `back`. */
function baseReplies(
  row: Row,
  active: string,
  inactive: string,
  back: string,
): Record<string, Reply[]> {
  const replies: Record<string, Reply[]> = {
    ...(row.replies ?? {}),
    [read(row.include, 'active')]: [{ data: active }],
    [read(row.include, 'inactive')]: [{ data: inactive }],
  };
  replies[readBack(row)] = [...(replies[readBack(row)] ?? []), { data: back }];
  return replies;
}

function inputOf(
  row: Row,
  overrides: Partial<PartialUpdateInput> = {},
): PartialUpdateInput {
  return {
    object: row.object,
    include: row.include,
    sourceHash: sourceHash(T),
    version: 'active',
    edits: edits(),
    ...overrides,
  };
}

/**
 * The handler's trace with the base reads after the `LOCK` and the read back
 * before the `UNLOCK`; a long-polling read after the unlock moved there.
 */
function expectedFrom(handler: string[], row: Row, bases: string[]): string[] {
  const lines = [...handler];
  let back = read(row.include, 'inactive');
  if (row.longPolling === true) {
    const unlock = lines.findIndex((l) => l.includes('_action=UNLOCK'));
    const at = lines.findIndex(
      (l, i) => i > unlock && l.startsWith(`GET ${row.include}`),
    );
    assert.ok(at > unlock, 'the handler reads after its unlock');
    back = lines[at] ?? '';
    lines.splice(at, 1);
  }
  const lock = lines.findIndex((l) => l.includes('_action=LOCK'));
  lines.splice(lock + 1, 0, ...bases);
  const unlock = lines.findIndex((l) => l.includes('_action=UNLOCK'));
  lines.splice(unlock, 0, back);
  return lines;
}

const isPut = (s: Sent) => s.method === 'PUT';
const isUnlock = (s: Sent) => s.url.includes('_action=UNLOCK');
const isLock = (s: Sent) =>
  s.url.includes('_action=LOCK') && !s.url.includes('_action=UNLOCK');

// ---------------------------------------------------------------------------
// The trace per row.
// ---------------------------------------------------------------------------

describe('the trace per row: the Update<Type> sequence plus the reads', () => {
  for (const row of ROWS) {
    it(`${row.name}: active base, own lock`, async () => {
      const handler = routed(row.replies);
      const handled = await row.handler(
        contextOver(handler.connection),
        M,
        false,
      );
      assert.equal(handled.isError, false, JSON.stringify(payloadOf(handled)));

      const ours = routed(baseReplies(row, T, T, M));
      const answer = await updateOwnLocked(
        contextOver(ours.connection),
        inputOf(row),
        false,
      );
      assert.equal(answer.isError, false, JSON.stringify(payloadOf(answer)));
      assert.deepStrictEqual(
        ours.trace(),
        expectedFrom(handler.trace(), row, [
          read(row.include, 'active'),
          read(row.include, 'inactive'),
        ]),
      );
      // The merged text is what the PUT carries.
      const put = ours.sent.find(isPut);
      assert.equal(put?.data, M);
      assert.deepStrictEqual(
        { ...payloadOf(answer) },
        {
          result: 'SUCCESS',
          include: row.include,
          edits: [{ first_line: 3, last_line: 3 }],
          source_hash: sourceHash(M),
        },
      );
    });

    it(`${row.name}: inactive base, own lock: one read`, async () => {
      const handler = routed(row.replies);
      await row.handler(contextOver(handler.connection), M, false);
      const ours = routed(baseReplies(row, 'unread', T, M));
      const answer = await updateOwnLocked(
        contextOver(ours.connection),
        inputOf(row, { version: 'inactive' }),
        false,
      );
      assert.equal(payloadOf(answer).source_hash, sourceHash(M));
      assert.equal(answer.isError, false, JSON.stringify(payloadOf(answer)));
      assert.deepStrictEqual(
        ours.trace(),
        expectedFrom(handler.trace(), row, [read(row.include, 'inactive')]),
      );
    });

    it(`${row.name}: the model's lock: the reads, the PUT with its handle, no LOCK or UNLOCK`, async () => {
      const ours = routed(baseReplies(row, T, T, M));
      const answer = await updateUnderHandle(
        contextOver(ours.connection),
        inputOf(row),
        'HANDLE-OF-THE-MODEL',
      );
      assert.equal(answer.isError, false, JSON.stringify(payloadOf(answer)));
      assert.equal(ours.sent.filter(isLock).length, 0);
      assert.equal(ours.sent.filter(isUnlock).length, 0);
      const puts = ours.sent.filter(isPut);
      assert.equal(puts.length, 1);
      assert.ok(
        puts[0]?.url.includes('lockHandle=HANDLE-OF-THE-MODEL'),
        puts[0]?.url,
      );
      const expected = [
        ...(row.longPolling === true ? [FM_METADATA] : []),
        read(row.include, 'active'),
        read(row.include, 'inactive'),
        puts[0] === undefined ? '' : `PUT ${puts[0].url}`,
        readBack(row),
      ];
      assert.deepStrictEqual(ours.trace(), expected);
      assert.equal(payloadOf(answer).source_hash, sourceHash(M));
    });
  }

  it('class main, written out', async () => {
    const row = ROWS[0];
    assert.ok(row !== undefined);
    const ours = routed(baseReplies(row, T, T, M));
    await updateOwnLocked(contextOver(ours.connection), inputOf(row), false);
    assert.deepStrictEqual(ours.trace(), [
      `POST ${CLASS_URL}?_action=LOCK&accessMode=MODIFY`,
      `GET ${CLASS_URL}/source/main?version=active`,
      `GET ${CLASS_URL}/source/main?version=inactive`,
      `PUT ${CLASS_URL}/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D`,
      `GET ${CLASS_URL}/source/main?version=inactive`,
      `POST ${CLASS_URL}?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D`,
    ]);
  });

  it('the function module, written out: group check, check after the PUT, the long-polling read back', async () => {
    const row = ROWS.find((r) => r.name === 'function module (FUGR/FF)');
    assert.ok(row !== undefined);
    const ours = routed(baseReplies(row, T, T, M));
    await updateOwnLocked(contextOver(ours.connection), inputOf(row), false);
    const HANDLE = 'B92E65858E83454C783181344F429D4BFD8E395D';
    assert.deepStrictEqual(ours.trace(), [
      FM_METADATA,
      `POST ${FM_URL}?_action=LOCK&accessMode=MODIFY`,
      `GET ${FM_URL}/source/main?version=active`,
      `GET ${FM_URL}/source/main?version=inactive`,
      `PUT ${FM_URL}/source/main?lockHandle=${HANDLE}`,
      'POST /sap/bc/adt/checkruns?reporters=abapCheckRun',
      `GET ${FM_URL}/source/main?version=inactive&withLongPolling=true`,
      `POST ${FM_URL}?_action=UNLOCK&lockHandle=${HANDLE}`,
    ]);
  });
});

// ---------------------------------------------------------------------------
// Base and drift.
// ---------------------------------------------------------------------------

const CLASS_ROW = ROWS[0] as Row;

describe('base and drift (spec §4 steps 3–4)', () => {
  it('active, no inactive version (inactive = active), hash equal: written', async () => {
    const ours = routed(baseReplies(CLASS_ROW, T, T, M));
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      false,
    );
    assert.equal(answer.isError, false);
    assert.equal(ours.sent.filter(isPut).length, 1);
  });

  it('active, hash different: source_changed with the current hash, nothing written, UNLOCK sent', async () => {
    const changed = 'L1\nL2\nL3\nL4\nL5 changed\n';
    const ours = routed(baseReplies(CLASS_ROW, changed, changed, M));
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      false,
    );
    assert.equal(answer.isError, true);
    const payload = payloadOf(answer);
    assert.equal(payload.code, 'source_changed');
    assert.equal(payload.version, 'active');
    assert.equal(payload.source_hash, sourceHash(changed));
    assert.equal(ours.sent.filter(isPut).length, 0);
    assert.deepStrictEqual(ours.trace(), [
      `POST ${CLASS_URL}?_action=LOCK&accessMode=MODIFY`,
      read(CLASS_ROW.include, 'active'),
      read(CLASS_ROW.include, 'inactive'),
      `POST ${CLASS_URL}?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D`,
    ]);
  });

  it('active, an inactive version that differs: inactive_version, nothing written, UNLOCK sent', async () => {
    const ours = routed(baseReplies(CLASS_ROW, T, M, M));
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      false,
    );
    assert.equal(answer.isError, true);
    const payload = payloadOf(answer);
    assert.equal(payload.code, 'inactive_version');
    assert.ok(String(payload.message).includes('version "inactive"'));
    assert.equal(ours.sent.filter(isPut).length, 0);
    assert.equal(ours.sent.filter(isUnlock).length, 1);
    assert.equal(ours.sent.length, 4);
  });

  it('active, an inactive version differing only in a line end: inactive_version (compared as received)', async () => {
    const ours = routed(
      baseReplies(CLASS_ROW, T, T.replace('L2\n', 'L2\r\n'), M),
    );
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      false,
    );
    assert.equal(payloadOf(answer).code, 'inactive_version');
    assert.equal(ours.sent.filter(isPut).length, 0);
  });

  it('inactive, hash equal to the inactive text: written over it', async () => {
    const inactive = 'L1\nL2\nL3\nL4\nL5\nL6 unactivated\n';
    const ours = routed({
      [read(CLASS_ROW.include, 'inactive')]: [
        { data: inactive },
        { data: 'whatever SAP stores' },
      ],
    });
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW, {
        version: 'inactive',
        sourceHash: sourceHash(inactive),
      }),
      false,
    );
    assert.equal(answer.isError, false, JSON.stringify(payloadOf(answer)));
    assert.equal(
      ours.sent.find(isPut)?.data,
      'L1\nL2\nX3\nL4\nL5\nL6 unactivated\n',
    );
    // The answer's hash is the read back's, not the text sent's.
    assert.equal(
      payloadOf(answer).source_hash,
      sourceHash('whatever SAP stores'),
    );
  });

  it('inactive, hash different: source_changed naming version inactive, nothing written', async () => {
    const inactive = 'L1\nL2\nL3\nL4\nL5\nL6\n';
    const ours = routed({
      [read(CLASS_ROW.include, 'inactive')]: [{ data: inactive }],
    });
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW, { version: 'inactive' }),
      false,
    );
    const payload = payloadOf(answer);
    assert.equal(payload.code, 'source_changed');
    assert.equal(payload.version, 'inactive');
    assert.equal(payload.source_hash, sourceHash(inactive));
    assert.equal(ours.sent.filter(isPut).length, 0);
    assert.equal(ours.sent.filter(isUnlock).length, 1);
    assert.equal(ours.sent.length, 3);
  });

  it('the chain: a second call with version inactive and the hash the first answered, no read between', async () => {
    const M2 = 'L1\nL2\nX3\nL4\nX5\n';
    const ours = routed({
      [read(CLASS_ROW.include, 'active')]: [{ data: T }],
      [read(CLASS_ROW.include, 'inactive')]: [
        { data: T },
        { data: M },
        { data: M },
        { data: M2 },
      ],
    });
    const first = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      false,
    );
    const hash = payloadOf(first).source_hash;
    assert.equal(typeof hash, 'string');
    const second = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW, {
        version: 'inactive',
        sourceHash: String(hash),
        edits: edits([
          { relative_to: 'include', diff: '@@ -5,1 +5,1 @@\n-L5\n+X5\n' },
        ]),
      }),
      false,
    );
    assert.equal(second.isError, false, JSON.stringify(payloadOf(second)));
    const puts = ours.sent.filter(isPut);
    assert.deepStrictEqual(
      puts.map((p) => p.data),
      [M, M2],
    );
    assert.equal(payloadOf(second).source_hash, sourceHash(M2));
  });

  it('hash of a non-ASCII include: the UTF-8 bytes as received', async () => {
    const text = 'L1 Ünïcödé\nL2 €\nL3\nL4 日本\nL5\n';
    const ours = routed(baseReplies(CLASS_ROW, text, text, text));
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW, { sourceHash: sourceHash(text) }),
      false,
    );
    assert.equal(answer.isError, false, JSON.stringify(payloadOf(answer)));
    assert.equal(
      ours.sent.find(isPut)?.data,
      'L1 Ünïcödé\nL2 €\nX3\nL4 日本\nL5\n',
    );
    assert.equal(payloadOf(answer).source_hash, sourceHash(text));
  });
});

// ---------------------------------------------------------------------------
// The read buffer is not the base.
// ---------------------------------------------------------------------------

const unused = async (): Promise<never> => {
  throw new Error('not called here');
};
const stubAnalyzer: CodeAnalyzer = {
  outline: unused,
  resolve: unused,
  part: unused,
  interfaces: unused,
};

/** A buffer scope holding `old` as the class's source, read through the analyzer's members. */
async function bufferHolding(old: string): Promise<ReadBufferScope> {
  const readBuffer = new InstanceReadBuffer({ maxMegabytes: 1 }).scope('I');
  const filler = routed({
    [`GET ${CLASS_URL}`]: [
      { data: '<class:abapClass/>', headers: { etag: 'm1' } },
    ],
    [`GET ${CLASS_URL}/source/main`]: [{ data: old, headers: { etag: 's1' } }],
  });
  let members: AnalyzerMembers | undefined;
  codeAnalyzerOf({
    connection: filler.connection,
    readBuffer,
    codeAnalyzer: (client) => {
      members = client(filler.connection);
      return stubAnalyzer;
    },
  });
  assert.ok(members !== undefined);
  const kept = await members.sources.class.read(
    { className: 'ZCL_A' },
    undefined,
  );
  assert.ok(kept.ok);
  // The buffer answers the next read of the class conditionally.
  assert.deepStrictEqual(filler.trace(), [
    `GET ${CLASS_URL}`,
    `GET ${CLASS_URL}/source/main`,
  ]);
  return readBuffer;
}

describe('the base read ignores the read buffer', () => {
  it("a buffer holding the old text: SAP's text is hashed, no If-None-Match sent", async () => {
    const readBuffer = await bufferHolding(T);
    const NEW = 'L1\nL2\nL3\nL4\nL5\nL6 new\n';
    const ours = routed(baseReplies(CLASS_ROW, NEW, NEW, NEW));
    const answer = await updateOwnLocked(
      contextOver(ours.connection, { readBuffer }),
      inputOf(CLASS_ROW),
      false,
    );
    const payload = payloadOf(answer);
    assert.equal(payload.code, 'source_changed');
    assert.equal(payload.source_hash, sourceHash(NEW));
    for (const request of ours.sent) {
      for (const name of Object.keys(request.headers)) {
        assert.notEqual(name.toLowerCase(), 'if-none-match', request.url);
      }
    }
    assert.equal(ours.sent.filter(isPut).length, 0);
  });

  it("a buffer holding the old text, the hash of SAP's text: written", async () => {
    const readBuffer = await bufferHolding('OLD\n');
    const ours = routed(baseReplies(CLASS_ROW, T, T, M));
    const answer = await updateOwnLocked(
      contextOver(ours.connection, { readBuffer }),
      inputOf(CLASS_ROW),
      false,
    );
    assert.equal(answer.isError, false, JSON.stringify(payloadOf(answer)));
    assert.equal(ours.sent.find(isPut)?.data, M);
  });
});

// ---------------------------------------------------------------------------
// Failure after the lock.
// ---------------------------------------------------------------------------

describe('a failure after the lock: UNLOCK sent', () => {
  it('SAP refuses the PUT: its refusal answered, UNLOCK sent, no read back', async () => {
    const ours = routed({
      ...baseReplies(CLASS_ROW, T, T, M),
      [`PUT ${CLASS_URL}/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D`]:
        [
          {
            status: 500,
            data: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt"/><type id="ExceptionResourceSaveFailure"/><message lang="EN">Saving failed</message></exc:exception>',
          },
        ],
    });
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      false,
    );
    assert.equal(answer.isError, true);
    assert.equal(payloadOf(answer).step, 'update');
    assert.deepStrictEqual(ours.trace(), [
      `POST ${CLASS_URL}?_action=LOCK&accessMode=MODIFY`,
      read(CLASS_ROW.include, 'active'),
      read(CLASS_ROW.include, 'inactive'),
      `PUT ${CLASS_URL}/source/main?lockHandle=B92E65858E83454C783181344F429D4BFD8E395D`,
      `POST ${CLASS_URL}?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D`,
    ]);
  });

  it('a throw in the merge: UNLOCK sent, nothing written', async (t) => {
    t.mock.method(merge, 'applyEdits', () => {
      throw new Error('merge defect');
    });
    const ours = routed(baseReplies(CLASS_ROW, T, T, M));
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      false,
    );
    assert.equal(answer.isError, true);
    assert.equal(ours.sent.filter(isPut).length, 0);
    assert.equal(ours.sent.filter(isUnlock).length, 1);
    assert.ok(ours.trace().at(-1)?.includes('_action=UNLOCK'));
  });

  for (const name of ['class main', 'function module (FUGR/FF)']) {
    it(`${name}: a read back SAP refuses after the PUT: the write's success, its edits, read_back failed, no hash, UNLOCK sent`, async () => {
      const row = ROWS.find((r) => r.name === name);
      assert.ok(row !== undefined);
      const replies = baseReplies(row, T, T, M);
      replies[readBack(row)] = [
        ...(row.longPolling === true ? [] : [{ data: T }]),
        { status: 500, data: '' },
      ];
      const ours = routed(replies);
      const answer = await updateOwnLocked(
        contextOver(ours.connection),
        inputOf(row),
        false,
      );
      assert.equal(answer.isError, false, JSON.stringify(payloadOf(answer)));
      const { read_back_error: error, ...rest } = payloadOf(answer);
      assert.deepStrictEqual(rest, {
        result: 'SUCCESS',
        include: row.include,
        edits: [{ first_line: 3, last_line: 3 }],
        read_back: 'failed',
      });
      assert.ok(typeof error === 'object' && error !== null);
      const entry = error as Record<string, unknown>;
      assert.equal(entry.step, 'read back', JSON.stringify(entry));
      assert.equal(entry.status, 500, JSON.stringify(entry));
      assert.equal(ours.sent.filter(isPut).length, 1);
      assert.ok(ours.trace().at(-1)?.includes('_action=UNLOCK'));
      assert.equal(ours.trace().at(-2), readBack(row));
    });
  }

  it("the function module's check SAP refuses after the PUT: the write's success, edits and source_hash, check failed, the read back and UNLOCK sent", async () => {
    const row = ROWS.find((r) => r.name === 'function module (FUGR/FF)');
    assert.ok(row !== undefined);
    const ours = routed({
      ...baseReplies(row, T, T, M),
      'POST /sap/bc/adt/checkruns?reporters=abapCheckRun': [
        { status: 500, data: '' },
      ],
    });
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(row),
      false,
    );
    assert.equal(answer.isError, false, JSON.stringify(payloadOf(answer)));
    const { check_error: error, ...rest } = payloadOf(answer);
    assert.deepStrictEqual(rest, {
      result: 'SUCCESS',
      include: row.include,
      edits: [{ first_line: 3, last_line: 3 }],
      check: 'failed',
      source_hash: sourceHash(M),
    });
    assert.ok(typeof error === 'object' && error !== null);
    const entry = error as Record<string, unknown>;
    assert.equal(entry.step, 'check', JSON.stringify(entry));
    assert.equal(entry.status, 500, JSON.stringify(entry));
    const trace = ours.trace();
    assert.equal(ours.sent.filter(isPut).length, 1);
    assert.equal(
      trace.at(-3),
      'POST /sap/bc/adt/checkruns?reporters=abapCheckRun',
    );
    assert.equal(trace.at(-2), readBack(row));
    assert.ok(trace.at(-1)?.includes('_action=UNLOCK'));
  });

  it('a failed activation after the write: the activation failure, with edits and source_hash beside it', async () => {
    const ours = routed({
      ...baseReplies(CLASS_ROW, T, T, M),
      'POST /sap/bc/adt/activation?method=activate&preauditRequested=true': [
        { status: 500, data: '' },
      ],
    });
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      true,
    );
    assert.equal(answer.isError, true);
    const payload = payloadOf(answer);
    assert.equal(payload.step, 'activate', JSON.stringify(payload));
    assert.deepStrictEqual(payload.edits, [{ first_line: 3, last_line: 3 }]);
    assert.equal(payload.source_hash, sourceHash(M));
    assert.equal(payload.include, CLASS_ROW.include);
  });

  it('a refusal whose UNLOCK SAP refuses: the refusal, with the lock left held beside it', async () => {
    const ours = routed({
      ...baseReplies(CLASS_ROW, M, M, M),
      [`POST ${CLASS_URL}?_action=UNLOCK&lockHandle=B92E65858E83454C783181344F429D4BFD8E395D`]:
        [{ status: 500, data: '' }],
    });
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      false,
    );
    assert.equal(answer.isError, true);
    const payload = payloadOf(answer);
    assert.equal(payload.code, 'source_changed');
    const cleanup = payload.cleanup;
    assert.ok(typeof cleanup === 'object' && cleanup !== null);
    assert.equal(
      (cleanup as Record<string, unknown>).left_locked,
      true,
      JSON.stringify(cleanup),
    );
    assert.equal(ours.sent.filter(isPut).length, 0);
  });
});

// ---------------------------------------------------------------------------
// activate: true.
// ---------------------------------------------------------------------------

describe('activate: true', () => {
  it('the class row: the check on M before the PUT, the activation after the UNLOCK, as UpdateClass', async () => {
    const handler = routed();
    await handleUpdateClass(contextOver(handler.connection), {
      class_name: 'ZCL_A',
      source_code: M,
      activate: true,
    });
    const ours = routed(baseReplies(CLASS_ROW, T, T, M));
    await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      true,
    );
    assert.deepStrictEqual(
      ours.trace(),
      expectedFrom(handler.trace(), CLASS_ROW, [
        read(CLASS_ROW.include, 'active'),
        read(CLASS_ROW.include, 'inactive'),
      ]),
    );
    const trace = ours.trace();
    const check = trace.findIndex((l) =>
      l.startsWith('POST /sap/bc/adt/checkruns'),
    );
    const put = trace.findIndex((l) => l.startsWith('PUT '));
    const unlock = trace.findIndex((l) => l.includes('_action=UNLOCK'));
    const activation = trace.findIndex((l) =>
      l.startsWith('POST /sap/bc/adt/activation'),
    );
    assert.ok(check >= 0 && check < put, 'the check before the PUT');
    assert.ok(activation > unlock, 'the activation after the UNLOCK');
    // The check carries M, the merged text.
    const checked = ours.sent[check]?.data;
    assert.equal(typeof checked, 'string');
    assert.ok(
      String(checked).includes(Buffer.from(M).toString('base64')) ||
        String(checked).includes(M),
      'the check is of the merged text',
    );
  });

  for (const row of ROWS.slice(1)) {
    it(`${row.name}: as its Update<Type> with activation`, async () => {
      const handler = routed(row.replies);
      await row.handler(contextOver(handler.connection), M, true);
      const ours = routed(baseReplies(row, T, T, M));
      await updateOwnLocked(contextOver(ours.connection), inputOf(row), true);
      assert.deepStrictEqual(
        ours.trace(),
        expectedFrom(handler.trace(), row, [
          read(row.include, 'active'),
          read(row.include, 'inactive'),
        ]),
      );
    });
  }

  it('a refusal under the lock: no activation', async () => {
    const ours = routed(baseReplies(CLASS_ROW, T, M, M));
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      true,
    );
    assert.equal(payloadOf(answer).code, 'inactive_version');
    assert.ok(
      !ours.trace().some((l) => l.startsWith('POST /sap/bc/adt/activation')),
    );
    assert.ok(
      !ours.trace().some((l) => l.startsWith('POST /sap/bc/adt/checkruns')),
    );
  });
});

// ---------------------------------------------------------------------------
// Refusals of spec §6.
// ---------------------------------------------------------------------------

describe('refusals before any request', () => {
  it('a program row on a cloud connection: answered, never rejected, nothing sent', async () => {
    const program = ROWS.find((row) => row.name === 'program');
    assert.ok(program !== undefined);
    for (const run of [
      (context: HandlerContext) =>
        updateOwnLocked(context, inputOf(program), false),
      (context: HandlerContext) =>
        updateUnderHandle(context, inputOf(program), 'HANDLE'),
    ]) {
      const ours = routed();
      declareSystemKind(ours.connection, 'cloud');
      const answer = await run(contextOver(ours.connection));
      assert.equal(answer.isError, true);
      assert.match(answer.content[0]?.text ?? '', /variant_not_served/);
      assert.deepStrictEqual(ours.sent, []);
    }
  });

  it('edits_empty: from parsedEditsOf, and from the sequence, nothing sent', async () => {
    assert.deepStrictEqual(parsedEditsOf([]), { code: 'edits_empty' });
    const ours = routed();
    const answer = await updateOwnLocked(
      contextOver(ours.connection),
      inputOf(CLASS_ROW, { edits: [] }),
      false,
    );
    assert.equal(payloadOf(answer).code, 'edits_empty');
    assert.deepStrictEqual(ours.sent, []);
  });

  for (const [name, diff, refusal] of [
    ['an empty diff', '', { code: 'diff_malformed', reason: 'empty' }],
    [
      'a file header',
      '--- a\n+++ b\n@@ -1,1 +1,1 @@\n-a\n+b\n',
      { code: 'diff_malformed', reason: 'header' },
    ],
    [
      'hunks out of order',
      '@@ -5,1 +5,1 @@\n-a\n+b\n@@ -1,1 +1,1 @@\n-c\n+d\n',
      { code: 'hunks_order', hunks: [0, 1] },
    ],
    [
      'overlapping hunks',
      '@@ -1,2 +1,2 @@\n-a\n-b\n+c\n+d\n@@ -2,1 +2,1 @@\n-b\n+e\n',
      { code: 'hunks_overlap', hunks: [0, 1] },
    ],
  ] as const) {
    it(`${name}: refused with the edit's index`, () => {
      const parsed = parsedEditsOf([
        CHANGE_LINE_3,
        { relative_to: 'include', diff },
      ]);
      assert.ok(!Array.isArray(parsed));
      assert.deepStrictEqual({ ...parsed }, { ...refusal, edit: 1 });
    });
  }

  it('a part edit carries its lines into the parsed edit', () => {
    assert.deepStrictEqual(
      parsedEditsOf([
        {
          relative_to: 'part',
          first_line: 3,
          last_line: 4,
          diff: '@@ -1,1 +1,1 @@\n-L3\n+X3\n',
        },
      ]),
      [
        {
          relativeTo: 'part',
          firstLine: 3,
          lastLine: 4,
          hunks: [
            {
              a: 1,
              b: 1,
              c: 1,
              d: 1,
              lines: [
                { kind: '-', text: 'L3' },
                { kind: '+', text: 'X3' },
              ],
            },
          ],
        },
      ],
    );
  });

  for (const [name, object, include, refusal] of [
    [
      'another class',
      CLASS,
      '/sap/bc/adt/oo/classes/zcl_b/source/main',
      {
        code: 'include_not_member',
        include: '/sap/bc/adt/oo/classes/zcl_b/source/main',
      },
    ],
    [
      "the function group's main source",
      { type: 'FUGR/F', name: 'ZFG' },
      '/sap/bc/adt/functions/groups/zfg/source/main',
      {
        code: 'not_writable',
        include: '/sap/bc/adt/functions/groups/zfg/source/main',
      },
    ],
  ] as const) {
    for (const path of ['own lock', "model's lock"] as const) {
      it(`${name} (${path}): ${refusal.code}, nothing sent`, async () => {
        const ours = routed();
        const input = inputOf(CLASS_ROW, { object, include });
        const answer: McpResult =
          path === 'own lock'
            ? await updateOwnLocked(contextOver(ours.connection), input, false)
            : await updateUnderHandle(contextOver(ours.connection), input, 'H');
        assert.equal(answer.isError, true);
        const { message, ...fields } = payloadOf(answer);
        assert.equal(typeof message, 'string');
        assert.deepStrictEqual(fields, refusal);
        assert.deepStrictEqual(ours.sent, []);
      });
    }
  }

  it('a stated legacy system: not_served_on_legacy, nothing sent', async () => {
    const ours = routed();
    for (const answer of [
      await updateOwnLocked(
        contextOver(ours.connection, { systemType: 'legacy' }),
        inputOf(CLASS_ROW),
        false,
      ),
      await updateUnderHandle(
        contextOver(ours.connection, { systemType: 'legacy' }),
        inputOf(CLASS_ROW),
        'H',
      ),
    ]) {
      assert.equal(payloadOf(answer).code, 'not_served_on_legacy');
    }
    assert.deepStrictEqual(ours.sent, []);
  });

  it('the function module in another group: the group check refuses, nothing else sent', async () => {
    const row = ROWS.find((r) => r.name === 'function module (FUGR/FF)');
    assert.ok(row !== undefined);
    for (const path of ['own lock', "model's lock"] as const) {
      const ours = routed({
        [FM_METADATA]: [{ data: moduleMetadataDocument('Z_FM', 'ZOTHER') }],
      });
      const answer: McpResult =
        path === 'own lock'
          ? await updateOwnLocked(
              contextOver(ours.connection),
              inputOf(row),
              false,
            )
          : await updateUnderHandle(
              contextOver(ours.connection),
              inputOf(row),
              'H',
            );
      assert.equal(answer.isError, true);
      assert.equal(payloadOf(answer).code, 'FUNCTION_GROUP_MISMATCH');
      assert.deepStrictEqual(ours.trace(), [FM_METADATA]);
    }
  });
});

describe('refusals under the lock: nothing written, UNLOCK sent', () => {
  const cases: [string, EditArg[], Record<string, unknown>][] = [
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
      'hunk_outside in a part numbered as the include',
      [
        {
          relative_to: 'part',
          first_line: 3,
          last_line: 5,
          diff: '@@ -3,3 +3,3 @@\n-L3\n+X3\n L4\n L5\n',
        },
      ],
      { code: 'hunk_outside', edit: 0, hunk: 0 },
    ],
    [
      'hunk_mismatch in a part',
      [
        {
          relative_to: 'part',
          first_line: 3,
          last_line: 5,
          diff: '@@ -1,1 +1,1 @@\n-L9\n+X3\n',
        },
      ],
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
  for (const [name, list, refusal] of cases) {
    it(`${name}: its code and fields`, async () => {
      const ours = routed(baseReplies(CLASS_ROW, T, T, M));
      const answer = await updateOwnLocked(
        contextOver(ours.connection),
        inputOf(CLASS_ROW, { edits: edits(list) }),
        false,
      );
      assert.equal(answer.isError, true);
      const { message, ...fields } = payloadOf(answer);
      assert.equal(typeof message, 'string');
      if (refusal.code === 'hunk_outside' || refusal.code === 'hunk_mismatch') {
        assert.match(
          String(message),
          /relative_to "part", hunk line numbers count within the part from 1 \(first_line\), never in the include/,
        );
        assert.match(
          String(message),
          /relative_to "include", line 1 is the include's first line/,
        );
      }
      assert.deepStrictEqual(fields, refusal);
      assert.equal(ours.sent.filter(isPut).length, 0);
      assert.equal(ours.sent.filter(isUnlock).length, 1);
      assert.equal(ours.sent.length, 4);
    });
  }

  it("the model's lock: source_changed, zero PUT, no UNLOCK", async () => {
    const ours = routed(baseReplies(CLASS_ROW, M, M, M));
    const answer = await updateUnderHandle(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      'H',
    );
    assert.equal(payloadOf(answer).code, 'source_changed');
    assert.deepStrictEqual(ours.trace(), [
      read(CLASS_ROW.include, 'active'),
      read(CLASS_ROW.include, 'inactive'),
    ]);
  });

  it("the model's lock: inactive_version, zero PUT", async () => {
    const ours = routed(baseReplies(CLASS_ROW, T, M, M));
    const answer = await updateUnderHandle(
      contextOver(ours.connection),
      inputOf(CLASS_ROW),
      'H',
    );
    assert.equal(payloadOf(answer).code, 'inactive_version');
    assert.equal(ours.sent.length, 2);
  });
});
