/**
 * HandlerRead's trace view (a RUNTIME_PROFILE's part `hitlist`) hands the
 * window of a trace view (`entry_name`, `limit`, `offset`) on to
 * RuntimeGetProfilerTraceData: the page is cut from the view
 * SAP answered whole, one request each.
 *
 * Each case runs the handler over a recording connection — real
 * adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  handleHandlerRead,
  TOOL_DEFINITION as ReadTool,
} from '../../../compact-readonly-entries/src/handlers/handleHandlerRead';
import { defineTool } from '../../lib/handlers';
import { declareSystemKind } from '../../lib/systemKind';
import { recordingConnection } from '../helpers/recordingConnection';

const HITLIST = `<?xml version="1.0" encoding="utf-8"?><trc:hitlist xmlns:trc="http://www.sap.com/adt/runtime/traces/abaptraces">${[
  'Load Report ZREPORT',
  'Call M. ZCL_A=>RUN',
  'Call M. ZCL_B=>GO',
  'Call M. zcl_a=>stop',
]
  .map(
    (description, at) =>
      `<trc:entry trc:index="${at + 1}" trc:description="${description}"/>`,
  )
  .join('')}</trc:hitlist>`;

async function view(args: Record<string, unknown>) {
  const connection = recordingConnection([{ data: HITLIST }]);
  declareSystemKind(connection, 'onprem');
  const result = await defineTool(ReadTool, handleHandlerRead).call(
    { connection },
    {
      object_type: 'RUNTIME_PROFILE',
      object_name: 'PINTRACE',
      part: 'hitlist',
      ...args,
    },
  );
  assert.equal(result.isError, false);
  return {
    answer: JSON.parse(
      (result.content ?? []).map((part) => String(part.text)).join(''),
    ),
    requests: connection.requests.length,
  };
}

const indexes = (answer: any): number[] =>
  answer.payload.entries.map((entry: any) => entry.index);

describe('HandlerRead hitlist: the window of a trace view', () => {
  it('without a window: the whole view, its total beside', async () => {
    const { answer, requests } = await view({});
    assert.deepEqual(indexes(answer), [1, 2, 3, 4]);
    assert.equal(answer.total, 4);
    assert.equal(requests, 1);
  });

  it('entry_name, then a page of what it keeps, and where the next begins', async () => {
    const { answer } = await view({ entry_name: 'ZCL_A', limit: 1 });
    assert.deepEqual(indexes(answer), [2]);
    assert.equal(answer.total, 2);
    assert.equal(answer.next_offset, 1);
    const next = await view({ entry_name: 'ZCL_A', limit: 1, offset: 1 });
    assert.deepEqual(indexes(next.answer), [4]);
    assert.equal(next.answer.next_offset, undefined);
  });
});

describe('HandlerRead of a RUNTIME_PROFILE: refused before anything is sent', () => {
  async function refused(args: Record<string, unknown>, words: string) {
    const connection = recordingConnection([]);
    declareSystemKind(connection, 'onprem');
    const result = await defineTool(ReadTool, handleHandlerRead)
      .call({ connection }, { object_type: 'RUNTIME_PROFILE', ...args })
      .then(
        (answer) =>
          (answer.content ?? []).map((part) => String(part.text)).join(''),
        (thrown: unknown) =>
          thrown instanceof Error ? thrown.message : String(thrown),
      );
    assert.ok(result.includes(words), result);
    assert.equal(connection.requests.length, 0);
  }

  it('the trace list names no trace', async () => {
    await refused(
      { part: 'traces', object_name: 'PINTRACE' },
      'object_name is not an argument of part traces',
    );
  });

  it('a trace view needs the trace', async () => {
    await refused({ part: 'hitlist' }, 'object_name is required for hitlist');
  });
});
