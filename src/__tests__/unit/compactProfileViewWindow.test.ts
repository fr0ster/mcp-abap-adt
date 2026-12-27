/**
 * HandlerProfile's view hands the window of a trace view (`name`, `limit`,
 * `offset`) on to RuntimeGetProfilerTraceData: the page is cut from the view
 * SAP answered whole, one request each.
 *
 * Each case runs the handler over a recording connection — real
 * adt-clients code, no SAP.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleHandlerProfileReads } from '../../../compact-readonly-entries/src/handlers/handleHandlerProfileReads';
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
  const result = await handleHandlerProfileReads(
    { connection },
    { action: 'view', trace_id_or_uri: 'PINTRACE', view: 'hitlist', ...args },
  );
  assert.equal(result.isError, false);
  return {
    answer: JSON.parse(result.content.map((part) => part.text).join('')),
    requests: connection.requests.length,
  };
}

const indexes = (answer: any): number[] =>
  answer.payload.entries.map((entry: any) => entry.index);

describe('HandlerProfile view: the window of a trace view', () => {
  it('without a window: the whole view, its total beside', async () => {
    const { answer, requests } = await view({});
    assert.deepEqual(indexes(answer), [1, 2, 3, 4]);
    assert.equal(answer.total, 4);
    assert.equal(requests, 1);
  });

  it('name, then a page of what it keeps, and where the next begins', async () => {
    const { answer } = await view({ name: 'ZCL_A', limit: 1 });
    assert.deepEqual(indexes(answer), [2]);
    assert.equal(answer.total, 2);
    assert.equal(answer.next_offset, 1);
    const next = await view({ name: 'ZCL_A', limit: 1, offset: 1 });
    assert.deepEqual(indexes(next.answer), [4]);
    assert.equal(next.answer.next_offset, undefined);
  });
});
