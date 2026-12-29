/**
 * The server keeps every ADT batch envelope at most `partsPerEnvelope` parts
 * (the owner, 2026-12-29: large envelopes load the system) — 100 when the
 * consumer sets none. This packs; it refuses nothing between calls: a batch
 * end (`HandlerBatch` `end`) and `ExecuteReadEnvelope` pack the recorded
 * calls' parts into consecutive envelopes of at most the bound, each call's
 * parts together, in the order recorded, balanced as a phase's are
 * (`packByParts`: 101 at 100 are 51 and 50), and answer by number. A call
 * that alone needs more parts than the bound is sent nothing and answers the
 * words naming both numbers.
 *
 * Every built connection is a fake that answers envelopes part by part
 * (`batchStand`); the batch connections are adt-clients' own.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import * as z from 'zod';
import { InstanceEnvelopes } from '../../../lib/batch/InstanceEnvelopes';
import { envelopeBound, oversizedReadWords } from '../../../lib/batch/phases';
import {
  DEFAULT_PARTS_PER_ENVELOPE,
  partsPerEnvelopeStartLine,
} from '../../../lib/config/authParameters';
import * as connectionFactory from '../../../lib/connectionFactory';
import type {
  HandlerContext,
  IHandlerGroup,
} from '../../../lib/handlers/interfaces';
import type { InnerRequest, PartAnswer } from '../../helpers/batchEnvelope';
import { batchStand, payloadOf, type Stand } from '../../helpers/batchStand';

beforeEach(() => {
  mock.method(connectionFactory, 'createAbapConnection', () => undefined);
});
afterEach(() => mock.restoreAll());

process.env.SAP_SYSTEM_TYPE = 'onprem';

/** SAP: every read answers its address. */
const sap = (inner: InnerRequest): PartAnswer => ({
  status: 200,
  statusText: 'OK',
  headers: { 'content-type': 'text/plain' },
  body: `source of ${inner.url}`,
});

/** The parts of every envelope sent, per envelope. */
const sizes = (s: Stand) =>
  s.built.flatMap((b) => b.envelopes.map((e) => e.parts.length));

/** `count` one-part reads: programs PROG_1 … PROG_<count>. */
const programs = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    object_type: 'PROGRAM',
    object_name: `PROG_${i + 1}`,
  }));

/** `HandlerRun` of the test's own: records two parts at once, then answers. */
const twoParts: IHandlerGroup = {
  getName: () => 'two-parts',
  getHandlers: () => [
    {
      toolDefinition: {
        name: 'HandlerRun',
        description: 'HandlerRun',
        inputSchema: z.object({ action: z.string().optional() }),
      },
      call: async (context: HandlerContext) => {
        const parts = ['prog_x', 'prog_y'].map((name) =>
          context.connection.makeAdtRequest({
            url: `/sap/bc/adt/programs/programs/${name}/source/main`,
            method: 'GET',
            timeout: 0,
          }),
        );
        await Promise.all(parts);
        return { isError: false, content: [{ type: 'text', text: 'both' }] };
      },
    },
  ],
  registerHandlers: () => {},
} as unknown as IHandlerGroup;

describe('the parts per envelope', () => {
  it('is 100 when the consumer sets none, and the start log says so and why', () => {
    assert.equal(DEFAULT_PARTS_PER_ENVELOPE, 100);
    assert.equal(envelopeBound({}), 100);
    assert.equal(envelopeBound({ partsPerEnvelope: 40 }), 40);
    assert.equal(
      partsPerEnvelopeStartLine(undefined),
      '[MCP] ADT batch envelopes: at most 100 parts each (the default: large envelopes load the system; --batch-parts-per-envelope sets another)',
    );
    assert.equal(
      partsPerEnvelopeStartLine(40),
      '[MCP] ADT batch envelopes: at most 40 parts each (--batch-parts-per-envelope)',
    );
  });
});

describe('a batch end packs by the parts per envelope', () => {
  it('101 one-part calls, no option: two envelopes of 51 and 50, every number its own answer', async () => {
    const s = await batchStand({ tools: ['HandlerRead'], part: sap });
    await s.call('HandlerBatch', { action: 'begin' });
    for (const read of programs(101)) {
      assert.deepStrictEqual(await s.call('HandlerRead', read), {
        content: [],
      });
    }
    assert.deepStrictEqual(
      payloadOf(await s.call('HandlerBatch', { action: 'end' })),
      { recorded: 101, sent: 101, received: 101 },
    );
    assert.deepStrictEqual(sizes(s), [51, 50]);
    const numbers = Array.from({ length: 101 }, (_, i) => i + 1);
    const answers = await s.answers(numbers);
    assert.deepStrictEqual(
      answers.map((a) => a.number),
      numbers,
    );
    for (const [at, answer] of answers.entries()) {
      assert.ok(
        JSON.stringify(answer).includes(`prog_${at + 1}/source/main`),
        `number ${at + 1}`,
      );
    }
    await s.close();
  });

  it("the consumer's bound of 40: 101 one-part calls in balanced envelopes of 34, 34 and 33", async () => {
    const s = await batchStand({
      tools: ['HandlerRead'],
      part: sap,
      partsPerEnvelope: 40,
    });
    await s.call('HandlerBatch', { action: 'begin' });
    for (const read of programs(101)) await s.call('HandlerRead', read);
    assert.deepStrictEqual(
      payloadOf(await s.call('HandlerBatch', { action: 'end' })),
      { recorded: 101, sent: 101, received: 101 },
    );
    assert.deepStrictEqual(sizes(s), [34, 34, 33]);
    await s.close();
  });

  it("a call's parts stay together: at a bound of 2, a two-part call goes alone, beside the one-part reads", async () => {
    const s = await batchStand({
      tools: ['HandlerRead'],
      part: sap,
      partsPerEnvelope: 2,
      groups: [twoParts],
    });
    await s.call('HandlerBatch', { action: 'begin' });
    await s.call('HandlerRead', programs(1)[0]);
    await s.call('HandlerRun', { action: 'run' });
    await s.call('HandlerRead', programs(2)[1]);
    assert.deepStrictEqual(
      payloadOf(await s.call('HandlerBatch', { action: 'end' })),
      { recorded: 3, sent: 4, received: 4 },
    );
    assert.deepStrictEqual(sizes(s), [1, 2, 1]);
    const [, both] = await s.answers([1, 2, 3]);
    assert.deepStrictEqual(both, {
      number: 2,
      content: [{ type: 'text', text: 'both' }],
    });
    await s.close();
  });

  it('a call needing more parts than the bound is sent nothing and answers both numbers; the others go', async () => {
    const s = await batchStand({
      tools: ['HandlerRead'],
      part: sap,
      partsPerEnvelope: 1,
      groups: [twoParts],
    });
    await s.call('HandlerBatch', { action: 'begin' });
    await s.call('HandlerRead', programs(1)[0]);
    await s.call('HandlerRun', { action: 'run' });
    assert.deepStrictEqual(
      payloadOf(await s.call('HandlerBatch', { action: 'end' })),
      { recorded: 2, sent: 1, received: 1 },
    );
    assert.deepStrictEqual(sizes(s), [1]);
    const [, over] = await s.answers([1, 2]);
    assert.ok(
      JSON.stringify(over).includes(oversizedReadWords(2, 1)),
      JSON.stringify(over),
    );
    await s.close();
  });
});

describe('ExecuteReadEnvelope packs by the parts per envelope', () => {
  it('101 one-part reads, no option: two envelopes of 51 and 50, answered by number', async () => {
    const owner = new InstanceEnvelopes({ keepRawParts: false });
    const s = await batchStand({
      tools: ['GetClass'],
      part: sap,
      envelopes: owner,
    });
    const handle = payloadOf(await s.call('CreateReadEnvelope'))
      .envelope_handle as string;
    for (let i = 1; i <= 101; i++) {
      await s.call('GetClass', {
        class_name: `CLAS_${i}`,
        envelope_handle: handle,
      });
    }
    const executed = payloadOf(
      await s.call('ExecuteReadEnvelope', { envelope_handle: handle }),
    ) as Array<{ number: number; content: unknown }>;
    assert.deepStrictEqual(sizes(s), [51, 50]);
    assert.deepStrictEqual(
      executed.map((a) => a.number),
      Array.from({ length: 101 }, (_, i) => i + 1),
    );
    for (const answer of executed) {
      assert.ok(
        JSON.stringify(answer.content).includes(`clas_${answer.number}`),
        `number ${answer.number}`,
      );
    }
    await s.close();
  });
});
