/**
 * A call with its own chain — a request built from an earlier answer of the
 * same call — is recorded in batch mode (the owner, 2026-12-29): its handler
 * goes on inside adt-clients' `execute()` at `HandlerBatch` `end`, and each
 * follow-up request it records there goes in the batch connection's next
 * envelope. The same call answers the same in and out of batch mode, for
 * the same SAP answers. A core read with its own chain is recorded into a
 * read envelope the same way (the owner, 2026-12-29): its later steps go in
 * later envelopes of `ExecuteReadEnvelope`, and it answers there what it
 * answers called directly.
 *
 * SAP is the captured corpus (`tests/fixtures/adt`): a request is answered
 * by the exchange recorded for its method and path (`CORPUS`), else `200`
 * with an empty body — in an envelope and outside one alike (`batchStand`).
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { format } from 'node:util';
import {
  type BatchSet,
  batchEntries,
  eligible,
} from '../../../lib/batch/eligibility';
import { InstanceEnvelopes } from '../../../lib/batch/InstanceEnvelopes';
import * as connectionFactory from '../../../lib/connectionFactory';
import { runWithRequestContext } from '../../../lib/requestContext';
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
  payloadOf,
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

/** SAP for one case: a lock its handle, a listed path its exchange or document, any other `200` empty. */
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
    if (exchange === undefined) {
      const body =
        c.documents?.[`${inner.method.toUpperCase()} ${path.toLowerCase()}`];
      return {
        status: 200,
        statusText: 'OK',
        ...(body === undefined ? {} : { body }),
      };
    }
    const sidecar = corpusSidecar(exchange);
    return {
      status: Number(sidecar.response.status),
      statusText: 'OK',
      headers: sidecar.response.headers,
      body: sidecar.response.bodyFile === null ? '' : corpusBody(exchange),
    };
  };
}

/** The instance's locks: the one a lock of the case answers, and the one it names. */
const heldFor = (c: ChainCase) =>
  typeof c.args.lock_handle === 'string'
    ? holding(LOCK_HANDLE_OF_XML, c.args.lock_handle)
    : holding(LOCK_HANDLE_OF_XML);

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
    heldLocks: heldFor(c),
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
    heldLocks: heldFor(c),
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

/** The set whose entries name `tool`: a tool is served by one set alone. */
const setOf = (tool: string): BatchSet =>
  batchEntries().find((entry) => entry.tool === tool)?.set ?? 'compact';

/** The case recorded into a read envelope: what recording answered, its number's answer, the envelopes sent. */
async function inEnvelope(c: ChainCase) {
  const s = await batchStand({
    tools: [c.tool],
    part: sapOf(c),
    heldLocks: heldFor(c),
    freshConnections: true,
    envelopes: new InstanceEnvelopes({ keepRawParts: false }),
  });
  const handle: string = payloadOf(
    await s.call('CreateReadEnvelope'),
  ).envelope_handle;
  const recorded = asAnswer(
    await s.call(c.tool, { ...c.args, envelope_handle: handle }),
  );
  const executed: Array<Answer & { number: number }> = payloadOf(
    await s.call('ExecuteReadEnvelope', { envelope_handle: handle }),
  );
  const envelopes = s.built.flatMap((b) => b.envelopes).length;
  await s.close();
  const [entry] = executed;
  return {
    handle,
    recorded,
    numbers: executed.map((answer) => answer.number),
    answer: entry === undefined ? undefined : asAnswer(entry),
    envelopes,
  };
}

describe('a core read with its own chain, called directly and in a read envelope', () => {
  for (const c of BATCH_ENTRY_CASES.filter(
    (c) => c.chained === true && setOf(c.tool) === 'core',
  )) {
    const name = `${c.tool} ${JSON.stringify(c.args)}`;
    it(format('%s: the table admits it', name), () => {
      assert.deepStrictEqual(eligible(c.tool, c.args, 'http', 'core'), {
        ok: true,
      });
    });
    it(
      format(
        '%s: recorded, its later steps in later envelopes, the same answer as called directly',
        name,
      ),
      async () => {
        const alone = await outside(c);
        const enveloped = await inEnvelope(c);
        assert.deepStrictEqual(
          {
            recorded: enveloped.recorded,
            numbers: enveloped.numbers,
            answer: enveloped.answer,
            // A chain of two requests or more needs as many envelopes:
            // each later step in a later one.
            chained: enveloped.envelopes >= Math.min(alone.sent, 2),
          },
          {
            recorded: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    envelope_handle: enveloped.handle,
                    number: 1,
                  }),
                },
              ],
            },
            numbers: [1],
            answer: alone.answer,
            chained: true,
          },
        );
      },
    );
  }
});

describe('a call with its own chain, in and out of batch mode', () => {
  for (const c of BATCH_ENTRY_CASES.filter(
    (c) => c.chained === true && setOf(c.tool) === 'compact',
  )) {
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
        const scope = c.login === undefined ? {} : { login: c.login };
        const alone = await runWithRequestContext(scope, () => outside(c));
        const batched = await runWithRequestContext(scope, () => inBatch(c));
        // A call that names its user is that user's own: answered, not refused.
        if (c.login !== undefined) {
          assert.notEqual(
            alone.answer.isError,
            true,
            JSON.stringify(alone.answer),
          );
        }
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
