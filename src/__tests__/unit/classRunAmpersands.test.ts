/**
 * A class run's console output reaches the tool as the class wrote it.
 *
 * Measured on premise (SAP_BASIS 816, 2026-12-14, raw body): `POST
 * /sap/bc/adt/oo/classrun/{name}` answers `text/plain` with every `&` sent as
 * `&amp;` and nothing else escaped. `RAW_BODY` below is that answer, byte for
 * byte, for a class writing `&`, `&&`, `<`, `>`, `"`, `'`, a literal `&amp;`
 * and all of them on one line. It is replayed over a connection that answers
 * by request — real adt-clients code (`ClassExecutor`), no SAP — so what is
 * pinned is the server's reading of the run (`ourClassExecutor.run`).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  IAbapConnection,
  IAbapRequestOptions,
  IAdtWireResponse,
} from '@mcp-abap-adt/interfaces-adt-connection';
import {
  handleRuntimeRunClass,
  handleRuntimeRunClassUnderProfiler,
} from '../../handlers/system/high/handleRuntimeRunClass';
import type { HandlerContext } from '../../lib/handlers/interfaces';
import {
  classRunOutput,
  decodeClassRunAmpersands,
} from '../../lib/strategies/resultSets';
import { declareSystemKind } from '../../lib/systemKind';

const RAW_BODY =
  'amp=[&amp;]\namp2=[&amp;&amp;]\nlt=[<]\ngt=[>]\nquot=["]\napos=[\']\npre=[&amp;amp;]\nall=[a &amp; b &amp;&amp; c < d > e " f \' g]\n\n';
const WRITTEN =
  'amp=[&]\namp2=[&&]\nlt=[<]\ngt=[>]\nquot=["]\napos=[\']\npre=[&amp;]\nall=[a & b && c < d > e " f \' g]\n\n';

/** A connection answering every request `200` with `body`, recording each. */
function answering(body: string) {
  const requests: string[] = [];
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
      requests.push(`${options.method} ${options.url}`);
      // The body is text; `T` is the caller's view of it, which a replay does
      // not narrow — the assertion every fake connection makes.
      return {
        data: body as T,
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'text/plain' },
      };
    },
  };
  return { connection, requests };
}

function contextOver(connection: IAbapConnection): HandlerContext {
  declareSystemKind(connection, 'onprem');
  return { connection, logger: undefined };
}

/** The JSON payload a tool answered. */
function payloadOf(result: object): Record<string, unknown> {
  const content = 'content' in result ? result.content : undefined;
  const first = Array.isArray(content) ? content[0] : undefined;
  const text =
    typeof first === 'object' &&
    first !== null &&
    'text' in first &&
    typeof first.text === 'string'
      ? first.text
      : '{}';
  return JSON.parse(text);
}

describe('decodeClassRunAmpersands', () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    ['&amp;', '&'],
    ['&amp;&amp;', '&&'],
    ['&amp;amp;', '&amp;'],
    ['&amp;lt;', '&lt;'],
    ['<>"\'', '<>"\''],
    ['&lt;&gt;&quot;&apos;', '&lt;&gt;&quot;&apos;'],
    ['&am', '&am'],
    ['', ''],
  ];
  for (const [sent, written] of cases) {
    it(`${JSON.stringify(sent)} is ${JSON.stringify(written)}`, () => {
      assert.equal(decodeClassRunAmpersands(sent), written);
    });
  }

  it('the measured body is what the class wrote', () => {
    assert.equal(decodeClassRunAmpersands(RAW_BODY), WRITTEN);
  });

  it('classRunOutput reads a Buffer body as its UTF-8, decoded', () => {
    const answer: IAdtWireResponse = {
      data: Buffer.from(RAW_BODY, 'utf8'),
      status: 200,
      statusText: 'OK',
      headers: {},
    };
    assert.equal(classRunOutput(answer), WRITTEN);
  });
});

describe('the class run tools answer the output as written', () => {
  it('RuntimeRunClass', async () => {
    const { connection, requests } = answering(RAW_BODY);
    const result = await handleRuntimeRunClass(contextOver(connection), {
      class_name: 'zcl_probe',
    });
    assert.deepEqual(requests, ['POST /sap/bc/adt/oo/classrun/ZCL_PROBE']);
    assert.equal(payloadOf(result).output, WRITTEN);
  });

  it('the one-request run (compact HandlerProfileRun), plain', async () => {
    const { connection, requests } = answering(RAW_BODY);
    const result = await handleRuntimeRunClassUnderProfiler(
      contextOver(connection),
      { class_name: 'ZCL_PROBE' },
      'HandlerProfileRun',
    );
    assert.deepEqual(requests, ['POST /sap/bc/adt/oo/classrun/ZCL_PROBE']);
    assert.equal(payloadOf(result).output, WRITTEN);
  });

  it('the one-request run under a profiler id', async () => {
    const { connection, requests } = answering(RAW_BODY);
    const result = await handleRuntimeRunClassUnderProfiler(
      contextOver(connection),
      { class_name: 'ZCL_PROBE', profiler_id: 'P1' },
      'HandlerProfileRun',
    );
    assert.deepEqual(requests, [
      'POST /sap/bc/adt/oo/classrun/ZCL_PROBE?profilerId=P1',
    ]);
    assert.equal(payloadOf(result).output, WRITTEN);
  });
});
