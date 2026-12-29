/**
 * GetATCResult's own chain in a read envelope and HandlerTest atc_result's in
 * batch mode (#497): the result, the worklist created and loaded, the
 * worklist and its set of kind ALL each go in a later envelope, and the
 * answer is the one a direct call gives — the ALL set's full texts and the
 * objects the loaded set left out, not the result's short texts.
 * `ownChains.test.ts` proves the answers equal for the same case; this proves
 * what that answer is.
 *
 * SAP is the corpus `atc-result-texts-left-out` (SAP_BASIS 816, trimmed).
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { InstanceEnvelopes } from '../../../lib/batch/InstanceEnvelopes';
import * as connectionFactory from '../../../lib/connectionFactory';
import { corpusBody, corpusSidecar } from '../../helpers/adtCorpus';
import type { InnerRequest, PartAnswer } from '../../helpers/batchEnvelope';
import { type Answer, batchStand, payloadOf } from '../../helpers/batchStand';

beforeEach(() => {
  mock.method(connectionFactory, 'systemKindOf', () => 'onprem');
  mock.method(connectionFactory, 'withSystemKindOf', (view: object) => view);
});
afterEach(() => mock.restoreAll());

process.env.SAP_SYSTEM_TYPE = 'onprem';

const ID = '0CC47A1E68C11FE1BDF34303C57655CB';
const WORKLIST = '0cc47a1e68c11fe280e75eab7a1635ce';
const CASE = 'atc-result-texts-left-out';
const EXCHANGES: Readonly<Record<string, string>> = {
  [`GET /sap/bc/adt/atc/results/${ID.toLowerCase()}`]: `${CASE}--01-results-${ID.toLowerCase()}`,
  'POST /sap/bc/adt/atc/worklists': `${CASE}--02-atc-worklists`,
  [`PUT /sap/bc/adt/atc/result/worklist/${WORKLIST}/${ID.toLowerCase()}`]: `${CASE}--03-result-worklist-${WORKLIST}`,
  [`GET /sap/bc/adt/atc/worklists/${WORKLIST}`]: `${CASE}--04-worklists-${WORKLIST}`,
  [`GET /sap/bc/adt/atc/worklists/${WORKLIST}/00000000000000000000000000000000`]: `${CASE}--05-worklists-${WORKLIST}-all`,
};

/** SAP: each step its recorded exchange; anything else unanswered here. */
function sap(inner: InnerRequest): PartAnswer {
  const path = (inner.url.split('?')[0] ?? '').toLowerCase();
  const exchange = EXCHANGES[`${inner.method.toUpperCase()} ${path}`];
  if (exchange === undefined) return { status: 404, statusText: 'Not Found' };
  const sidecar = corpusSidecar(exchange);
  return {
    status: Number(sidecar.response.status),
    statusText: 'OK',
    headers: sidecar.response.headers,
    body: sidecar.response.bodyFile === null ? '' : corpusBody(exchange),
  };
}

const LEFT_OUT = [
  { object: 'ZLC_S4_REMEDIATION_2_8', object_type: 'CLAS', finding_count: 2 },
  {
    object: 'ZQM_S4_REMEDIATION_TEST_8',
    object_type: 'ENHO',
    finding_count: 1,
  },
];

/** What a full answer says of the texts: where they came from. */
const textsOf = (answer: Answer | undefined) => {
  const text = answer?.content?.[0]?.text ?? '';
  const parsed = JSON.parse(text);
  return {
    note: parsed.note,
    no_longer_reported: parsed.no_longer_reported,
    finding_count: parsed.finding_count,
  };
};

describe('GetATCResult in a read envelope, HandlerTest atc_result in batch mode (#497)', () => {
  it('GetATCResult: each step in a later envelope; the ALL set answered, the objects left out named', async () => {
    const s = await batchStand({
      tools: ['GetATCResult'],
      part: sap,
      freshConnections: true,
      envelopes: new InstanceEnvelopes({ keepRawParts: false }),
    });
    const handle: string = payloadOf(
      await s.call('CreateReadEnvelope'),
    ).envelope_handle;
    await s.call('GetATCResult', {
      display_id: ID,
      detail: 'full',
      envelope_handle: handle,
    });
    const [entry]: Answer[] = payloadOf(
      await s.call('ExecuteReadEnvelope', { envelope_handle: handle }),
    );
    const envelopes = s.built.flatMap((b) => b.envelopes).length;
    await s.close();
    assert.deepStrictEqual(textsOf(entry), {
      note: undefined,
      no_longer_reported: LEFT_OUT,
      finding_count: 5,
    });
    assert.equal(envelopes, 5);
  });

  it('HandlerTest atc_result: recorded, the ALL set answered at the batch end', async () => {
    const s = await batchStand({
      tools: ['HandlerTest'],
      part: sap,
      freshConnections: true,
    });
    s.begin();
    await s.call('HandlerTest', {
      action: 'atc_result',
      display_id: ID,
      detail: 'full',
    });
    await s.end();
    const [entry] = await s.answers([1]);
    await s.close();
    assert.deepStrictEqual(textsOf(entry as Answer), {
      note: undefined,
      no_longer_reported: LEFT_OUT,
      finding_count: 5,
    });
  });
});
