/**
 * A call with its own chain — a request built from an earlier answer of the
 * same call — is recorded in batch mode (the owner, 2026-12-29): its handler
 * goes on inside adt-clients' `execute()` at `HandlerBatch` `end`, and each
 * follow-up request it records there goes in the batch connection's next
 * envelope. The same call answers the same in and out of batch mode, for
 * the same SAP answers.
 *
 * SAP is the captured corpus (`tests/fixtures/adt`): a request is answered
 * by the exchange recorded for its method and path (`CORPUS`), else `200`
 * with an empty body — in an envelope and outside one alike (`batchStand`).
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { format } from 'node:util';
import { eligible } from '../../../lib/batch/eligibility';
import * as connectionFactory from '../../../lib/connectionFactory';
import { corpusBody, corpusSidecar } from '../../helpers/adtCorpus';
import {
  BATCH_ENTRY_CASES,
  type BatchEntryCase,
} from '../../helpers/batchEntryCases';
import type { InnerRequest, PartAnswer } from '../../helpers/batchEnvelope';
import {
  type Answer,
  batchStand,
  beyondLogon,
  LOCK_HANDLE_OF_XML,
  LOCK_SUCCESS_XML,
} from '../../helpers/batchStand';
import { holding } from '../../helpers/heldLocks';

beforeEach(() => {
  mock.method(connectionFactory, 'systemKindOf', () => 'onprem');
  mock.method(connectionFactory, 'withSystemKindOf', (view: object) => view);
});
afterEach(() => mock.restoreAll());

// The process declares its system type, as every launcher requires.
process.env.SAP_SYSTEM_TYPE = 'onprem';

type ChainCase = BatchEntryCase;

/** SAP for one case: a lock its handle, a listed path its exchange, any other `200` empty. */
function sapOf(c: ChainCase): (inner: InnerRequest) => PartAnswer {
  return (inner) => {
    if (inner.url.includes('_action=LOCK')) {
      return {
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/vnd.sap.as+xml' },
        body: LOCK_SUCCESS_XML,
      };
    }
    const path = inner.url.split('?')[0] ?? '';
    const exchange =
      c.corpus?.[`${inner.method.toUpperCase()} ${path.toLowerCase()}`];
    if (exchange === undefined) return { status: 200, statusText: 'OK' };
    const sidecar = corpusSidecar(exchange);
    return {
      status: Number(sidecar.response.status),
      statusText: 'OK',
      headers: sidecar.response.headers,
      body: sidecar.response.bodyFile === null ? '' : corpusBody(exchange),
    };
  };
}

/** The answer as a tool answers it: its content and whether it failed. */
const asAnswer = (answer: Answer | { content?: unknown; isError?: boolean }) =>
  answer.isError === true
    ? { content: answer.content, isError: true }
    : { content: answer.content };

/** The case run outside batch mode: its answer and the requests it sent. */
async function outside(c: ChainCase) {
  const s = await batchStand({
    tools: [c.tool],
    part: sapOf(c),
    heldLocks: holding(LOCK_HANDLE_OF_XML),
    freshConnections: true,
  });
  const answer = await s.call(c.tool, c.args);
  const directs = s.built.flatMap((b) => beyondLogon(b.directs));
  // Outside batch mode a phase of independent reads goes in an envelope of its own.
  const sent =
    directs.length +
    s.built.flatMap((b) => b.envelopes).reduce((n, e) => n + e.parts.length, 0);
  await s.close();
  return { answer: asAnswer(answer), sent };
}

/** The case recorded in a batch: what recording answered, the end's summary, its number's answer, the envelopes. */
async function inBatch(c: ChainCase) {
  const s = await batchStand({
    tools: [c.tool],
    part: sapOf(c),
    heldLocks: holding(LOCK_HANDLE_OF_XML),
    freshConnections: true,
  });
  s.begin();
  const recorded = await s.call(c.tool, c.args);
  const { summary } = await s.end();
  const [entry] = await s.answers([1]);
  const envelopes = s.built.flatMap((b) => b.envelopes).length;
  await s.close();
  return {
    recorded,
    summary,
    answer: entry === undefined ? undefined : asAnswer(entry as Answer),
    envelopes,
  };
}

describe('a call with its own chain, in and out of batch mode', () => {
  for (const c of BATCH_ENTRY_CASES.filter((c) => c.chained === true)) {
    const name = `${c.tool} ${JSON.stringify(c.args)}`;
    it(format('%s: the table admits it', name), () => {
      assert.deepStrictEqual(eligible(c.tool, c.args, 'http', 'compact'), {
        ok: true,
      });
    });
    it(
      format(
        '%s: recorded, its later steps in later envelopes, the same answer as outside batch mode',
        name,
      ),
      async () => {
        const alone = await outside(c);
        const batched = await inBatch(c);
        // How many requests go out may differ (a long read outside batch
        // mode opens a session of its own and reads what it needs there);
        // the answer may not.
        const sent = Number(batched.summary.sent);
        assert.deepStrictEqual(
          {
            recorded: batched.recorded,
            summary: batched.summary,
            answer: batched.answer,
            outside: alone.sent >= 1,
          },
          {
            recorded: { content: [] },
            summary: { recorded: 1, sent, received: sent },
            answer: alone.answer,
            outside: true,
          },
        );
        assert.ok(sent >= 1);
      },
    );
  }
});
