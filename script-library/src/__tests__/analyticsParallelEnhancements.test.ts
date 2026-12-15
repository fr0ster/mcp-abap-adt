/**
 * The enhancements and modifications corpus.js and development.js read side
 * by side, in each set, against the fixture corpus
 * (`fixtures/analyticsCorpus.ts`): the three enhancement SQL reads at once,
 * the modifications beside the enhancements and the package contents; the
 * answer as a run with one key gives; a failed contents read fails the run
 * as before.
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
import { FixtureServer } from './fixtures/analyticsCorpus';
import {
  codeOf,
  contentsRead,
  DEVELOPMENT,
  modifiedRead,
  ROOT,
  ran,
  SETS,
  sameAsOneKey,
  sqlOf,
} from './parallelFixture';
import { inFlightTogether, runScript } from './quickjsRun';

for (const set of SETS) {
  describe(`analytics/${set}: enhancements and modifications side by side`, () => {
    it('development.js sends the three enhancement SQL reads at once', async () => {
      const server = new FixtureServer();
      server.sql = true;
      await ran(set, 'development', { root: ROOT, ...DEVELOPMENT }, 16, server);
      assert.ok(
        inFlightTogether(server.calls, sqlOf('enhheader'), sqlOf('enhobj')),
      );
      assert.ok(
        inFlightTogether(server.calls, sqlOf('enhobj'), sqlOf('badi_impl')),
      );
    });

    it('development.js reads the modifications while it lists the package contents', async () => {
      const { server } = await ran(set, 'development', {
        root: ROOT,
        ...DEVELOPMENT,
      });
      assert.ok(inFlightTogether(server.calls, contentsRead, modifiedRead));
    });

    it('corpus.js reads the modifications beside the enhancements and the package contents', async () => {
      const server = new FixtureServer();
      server.sql = true;
      await ran(
        set,
        'corpus',
        { root: ROOT, ...DEVELOPMENT, depth: 1 },
        16,
        server,
      );
      assert.ok(inFlightTogether(server.calls, contentsRead, modifiedRead));
      if (set === 'core') {
        assert.ok(
          inFlightTogether(
            server.calls,
            (call) => call.name === 'GetEnhancements',
            modifiedRead,
          ),
        );
      }
      assert.ok(
        inFlightTogether(server.calls, sqlOf('enhheader'), sqlOf('enhobj')),
      );
    });

    it('answers as one key does', async () => {
      await sameAsOneKey(
        set,
        'corpus',
        { root: ROOT, ...DEVELOPMENT, depth: 1 },
        false,
      );
      await sameAsOneKey(
        set,
        'development',
        { root: ROOT, ...DEVELOPMENT },
        true,
      );
    });

    it('development.js fails as before when the contents read fails, though the modifications were read', async () => {
      class ContentsFail extends FixtureServer {
        override async answer(
          name: string,
          args: JsonValue,
        ): Promise<McpResult> {
          if (contentsRead({ name, args })) {
            return {
              content: [
                { type: 'text', text: 'the contents failed in the fixture' },
              ],
              isError: true,
            };
          }
          return super.answer(name, args);
        }
      }
      const server = new ContentsFail();
      const failed = assert.rejects(
        runScript(
          codeOf(set, 'development'),
          { root: ROOT, ...DEVELOPMENT },
          server,
        ),
        (thrown: unknown) => {
          assert.ok(thrown instanceof Error);
          assert.ok(
            thrown.message.includes('the contents failed in the fixture'),
            thrown.message,
          );
          return true;
        },
      );
      await failed;
      assert.ok(server.calls.some(modifiedRead));
      assert.equal(
        server.calls.some((call) => call.name === 'WriteResource'),
        false,
      );
    });
  });
}
