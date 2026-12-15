/**
 * impact.js asks the next hop's users while this hop's lines are read, and
 * hop 1's users while the development is worked out, in each set, against
 * the fixture corpus (`fixtures/analyticsCorpus.ts`); it answers as a run
 * with one key does, its gaps in hop order whichever call fails first.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the server a fake
 * in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import {
  codeOf,
  developmentRead,
  linesRead,
  listOf,
  objectOf,
  ran,
  resourceOf,
  SETS,
  SlowServer,
  sameAsOneKey,
  whereUsedFor,
} from './parallelFixture';
import { inFlightTogether, runScript } from './quickjsRun';

for (const set of SETS) {
  describe(`analytics/${set}/impact.js: the next hop asked while this one's lines are read`, () => {
    const TARGETS = { targets: [{ type: 'CLAS', name: 'ZCL_FIX_B' }] };

    it('sends hop 2’s where-used while hop 1’s lines are read', async () => {
      const { server } = await ran(set, 'impact', TARGETS);
      assert.ok(
        inFlightTogether(server.calls, whereUsedFor('ZCL_FIX_A'), linesRead),
        JSON.stringify(
          server.calls.map(({ name, args, session, start, end }) => ({
            name,
            args,
            session,
            start,
            end,
          })),
        ),
      );
    });

    it('works out the development while hop 1’s where-used runs', async () => {
      const { server } = await ran(set, 'impact', TARGETS);
      assert.ok(
        inFlightTogether(
          server.calls,
          whereUsedFor('ZCL_FIX_B'),
          developmentRead,
        ),
      );
    });

    it('answers as one key does', async () => {
      await sameAsOneKey(set, 'impact', TARGETS, false);
      await sameAsOneKey(
        set,
        'impact',
        {
          targets: [
            { type: 'CLAS', name: 'ZCL_FIX_B' },
            { type: 'CLAS', name: 'ZCL_FIX_A' },
            { type: 'FUNC', name: 'Z_FM', group: 'ZFG' },
          ],
        },
        false,
      );
    });

    it('keeps the gaps in hop order: hop 1’s line read before hop 2’s where-used, whichever fails first', async () => {
      // Hop 1's line read fails late; hop 2's where-used fails at once.
      class Failing extends SlowServer {
        override async answer(
          name: string,
          args: JsonValue,
        ): Promise<McpResult> {
          const call = { name, args };
          if (linesRead(call) || whereUsedFor('ZCL_FIX_A')(call)) {
            if (linesRead(call)) {
              for (let at = 0; at < 40; at += 1) {
                await new Promise((resolve) => setImmediate(resolve));
              }
            }
            return {
              content: [
                { type: 'text', text: `${name} failed in the fixture` },
              ],
              isError: true,
            };
          }
          return super.answer(name, args);
        }
      }
      const server = new Failing(() => false);
      const { answer } = await ran(set, 'impact', TARGETS, 16, server);
      const gaps = listOf(resourceOf(server, answer, 'graph_uri').gaps)
        .map(objectOf)
        .map((gap) => `${String(gap.code)} ${String(gap.target)}`);
      assert.deepEqual(gaps, [
        'in_object_failed CLAS/OC ZCL_FIX_B',
        'where_used_failed CLAS/OC ZCL_FIX_A',
      ]);
    });

    it('fails the run on a where-used answer without its queries, as before: only a failed call is a gap', async () => {
      class Malformed extends SlowServer {
        override async answer(
          name: string,
          args: JsonValue,
        ): Promise<McpResult> {
          if (whereUsedFor('ZCL_FIX_B')({ name, args })) {
            const empty = { success: true };
            return {
              content: [{ type: 'text', text: JSON.stringify(empty) }],
              structuredContent: {
                answer: { kind: 'answer', detail: 'medium', data: empty },
              },
            };
          }
          return super.answer(name, args);
        }
      }
      const server = new Malformed(() => false);
      const failed = assert.rejects(
        runScript(codeOf(set, 'impact'), TARGETS, server),
        (thrown: unknown) => {
          assert.ok(thrown instanceof Error);
          assert.ok(
            thrown.message.startsWith('the script failed: '),
            thrown.message,
          );
          return true;
        },
      );
      await failed;
      assert.equal(
        server.calls.some((call) => call.name === 'WriteResource'),
        false,
      );
    });
  });
}
