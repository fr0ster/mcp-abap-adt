/**
 * A batch records its calls in the order they come, whatever their session
 * kind (the owner, 2026-12-29): the server checks nothing between calls.
 * The batch end hands them to adt-clients' `execute()`, which sends
 * consecutive requests of one session type (LOCK, UNLOCK stateful, the rest
 * stateless) in one envelope and the next run in the next; `end` answers
 * `recorded` / `sent` / `received` summed over those envelopes, and every
 * number answers its own call.
 *
 * The batch connection is adt-clients' own `AdtBatchConnection`; every built
 * connection is a fake that answers envelopes part by part (`batchStand`).
 * Batch mode is the compact sets': a batch ends with `HandlerBatch`.
 */

// lib/connectionFactory's names replaced on the module that defines them
// (mock.method; their callers read them at call time); the names not replaced stay real.
// Every case restores every mock after it: they are replaced before each.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import * as z from 'zod';
import * as connectionFactory from '../../../lib/connectionFactory';
import type {
  HandlerContext,
  IHandlerGroup,
} from '../../../lib/handlers/interfaces';
import type { InnerRequest, PartAnswer } from '../../helpers/batchEnvelope';
import {
  batchStand,
  LOCK_HANDLE_OF_XML,
  LOCK_SUCCESS_XML,
  payloadOf,
  type Stand,
} from '../../helpers/batchStand';
import { holding } from '../../helpers/heldLocks';

beforeEach(() => {
  mock.method(connectionFactory, 'createAbapConnection', () => undefined);
});

// The process declares its system type, as every launcher requires: the ADT
// client is the declared variant's (`variantOf`), never a default.
process.env.SAP_SYSTEM_TYPE = 'onprem';

/** SAP: a lock answers its handle, an unlock nothing, any other read its address. */
function sap(inner: InnerRequest): PartAnswer {
  if (inner.url.includes('_action=LOCK')) {
    return {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/vnd.sap.as+xml' },
      body: LOCK_SUCCESS_XML,
    };
  }
  if (inner.url.includes('_action=UNLOCK')) {
    return { status: 200, statusText: 'OK' };
  }
  return {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'text/plain' },
    body: `source of ${inner.url}`,
  };
}

const TOOLS = ['HandlerRead', 'HandlerWrite'];

const lock = (name: string) => ({
  action: 'lock',
  object_type: 'CLASS',
  object_name: name,
});
const unlock = (name: string) => ({
  ...lock(name),
  action: 'unlock',
  lock_handle: LOCK_HANDLE_OF_XML,
});

/** Every envelope sent on every connection built: its session and its parts' methods. */
function envelopes(s: Stand) {
  return s.built.flatMap((b) =>
    b.envelopes.map((e) => ({
      session: e.session,
      parts: e.parts.map((p) => `${p.method} ${p.url}`),
    })),
  );
}

/** The two sets: how each begins, ends and reads a batch. */
const SETS = [
  {
    set: 'compact',
    begin: (s: Stand) => s.call('HandlerBatch', { action: 'begin' }),
    end: async (s: Stand) =>
      payloadOf(await s.call('HandlerBatch', { action: 'end' })),
    answers: async (s: Stand, numbers: number[]) =>
      payloadOf(await s.call('HandlerBatch', { action: 'answers', numbers })),
  },
] as const;

afterEach(() => mock.restoreAll());

const READ_PROG_A = { object_type: 'PROGRAM', object_name: 'PROG_A' };

for (const set of SETS) {
  describe(`a batch of calls of several session kinds (${set.set})`, () => {
    it('a LOCK of one object, a stateless read of another and the UNLOCK: recorded in order, one envelope per run of a kind, every number answered', async () => {
      const s = await batchStand({
        heldLocks: holding(LOCK_HANDLE_OF_XML),
        tools: TOOLS,
        part: sap,
      });
      await set.begin(s);
      assert.deepStrictEqual(await s.call('HandlerWrite', lock('CLAS_A')), {
        content: [],
      });
      assert.deepStrictEqual(await s.call('HandlerRead', READ_PROG_A), {
        content: [],
      });
      assert.deepStrictEqual(await s.call('HandlerWrite', unlock('CLAS_A')), {
        content: [],
      });
      assert.deepStrictEqual(await set.end(s), {
        recorded: 3,
        sent: 3,
        received: 3,
      });
      {
        // Each part matched by its pattern, then the envelopes compared whole.
        const sent = envelopes(s);
        const [locked, read, unlocked] = sent.map((e) => e.parts[0] ?? '');
        assert.match(locked ?? '', /^POST .*clas_a\?_action=LOCK/);
        assert.match(read ?? '', /^GET .*prog_a\/source\/main/);
        assert.match(unlocked ?? '', /^POST .*clas_a\?_action=UNLOCK/);
        assert.deepStrictEqual(sent, [
          { session: 'stateful', parts: [locked] },
          { session: 'stateless', parts: [read] },
          { session: 'stateful', parts: [unlocked] },
        ]);
      }
      const entries = await set.answers(s, [1, 2, 3]);
      assert.deepStrictEqual(
        (entries as Array<{ number: number }>).map((e) => e.number),
        [1, 2, 3],
      );
      assert.equal(
        payloadOf(entries[0] as never).lock_handle,
        LOCK_HANDLE_OF_XML,
      );
      assert.equal((entries[1] as { isError?: boolean }).isError, undefined);
      assert.equal((entries[2] as { isError?: boolean }).isError, undefined);
      await s.close();
    });

    it('consecutive calls of one kind share an envelope: two LOCKs, then two reads — two envelopes', async () => {
      const s = await batchStand({
        heldLocks: holding(LOCK_HANDLE_OF_XML),
        tools: TOOLS,
        part: sap,
      });
      await set.begin(s);
      await s.call('HandlerWrite', lock('CLAS_A'));
      await s.call('HandlerWrite', lock('CLAS_B'));
      await s.call('HandlerRead', READ_PROG_A);
      await s.call('HandlerRead', {
        object_type: 'CLASS',
        object_name: 'CLAS_C',
      });
      assert.deepStrictEqual(await set.end(s), {
        recorded: 4,
        sent: 4,
        received: 4,
      });
      assert.deepStrictEqual(
        envelopes(s).map((e) => [e.session, e.parts.length]),
        [
          ['stateful', 2],
          ['stateless', 2],
        ],
      );
      await s.close();
    });
  });
}

type Step = 'lock' | 'read' | 'stateful';

/**
 * `HandlerRun` served by a member of the test's own: it records its parts
 * in `steps` order, synchronously, before awaiting any answer — a `lock`
 * asks for stateful and records a LOCK, a `read` records a GET, and
 * `stateful` asks for stateful and records a LOCK without ever restoring.
 */
function memberOf(steps: Step[]): IHandlerGroup {
  return {
    getName: () => 'mixed-member',
    getHandlers: () => [
      {
        toolDefinition: {
          name: 'HandlerRun',
          description: 'HandlerRun',
          inputSchema: z.object({
            action: z.string().optional(),
            program_name: z.string().optional(),
          }),
        },
        call: async (context: HandlerContext, _args: unknown) => {
          const parts: Promise<unknown>[] = [];
          for (const step of steps) {
            if (step === 'read') {
              parts.push(
                context.connection.makeAdtRequest({
                  url: '/sap/bc/adt/programs/programs/prog_a/source/main',
                  method: 'GET',
                  timeout: 0,
                }),
              );
              continue;
            }
            context.connection.setSessionType('stateful');
            parts.push(
              context.connection.makeAdtRequest({
                url: '/sap/bc/adt/programs/programs/prog_a?_action=LOCK&accessMode=MODIFY',
                method: 'POST',
                timeout: 0,
              }),
            );
            if (step === 'lock') context.connection.setSessionType('stateless');
          }
          await Promise.allSettled(parts);
          return { isError: false, content: [{ type: 'text', text: 'a' }] };
        },
      },
    ],
    registerHandlers: () => {},
  } as unknown as IHandlerGroup;
}

describe('a call with parts of several kinds', () => {
  it('one number for the call; its parts go in the envelopes of their kinds, in order; the number answers its handler', async () => {
    const s = await batchStand({
      heldLocks: holding(LOCK_HANDLE_OF_XML),
      tools: ['HandlerRead'],
      part: sap,
      groups: [memberOf(['read', 'lock', 'read'])],
    });
    s.begin();
    assert.deepStrictEqual(
      await s.call('HandlerRun', { action: 'run', program_name: 'PROG_A' }),
      { content: [] },
    );
    assert.deepStrictEqual((await s.end()).summary, {
      recorded: 1,
      sent: 3,
      received: 3,
    });
    assert.deepStrictEqual(
      envelopes(s).map((e) => [e.session, e.parts.length]),
      [
        ['stateless', 1],
        ['stateful', 1],
        ['stateless', 1],
      ],
    );
    const [first] = await s.answers([1]);
    assert.deepStrictEqual(first, {
      number: 1,
      content: [{ type: 'text', text: 'a' }],
    });
    await s.close();
  });

  it("a member's stateful switch is scoped to its own request: the next call's read goes stateless", async () => {
    const s = await batchStand({
      heldLocks: holding(LOCK_HANDLE_OF_XML),
      tools: ['HandlerRead'],
      part: sap,
      groups: [memberOf(['stateful'])],
    });
    s.begin();
    await s.call('HandlerRun', { action: 'run', program_name: 'PROG_A' });
    await s.call('HandlerRead', {
      object_type: 'CLASS',
      object_name: 'CLAS_B',
    });
    assert.deepStrictEqual((await s.end()).summary, {
      recorded: 2,
      sent: 2,
      received: 2,
    });
    assert.deepStrictEqual(
      envelopes(s).map((e) => [e.session, e.parts.length]),
      [
        ['stateful', 1],
        ['stateless', 1],
      ],
    );
    await s.close();
  });
});
