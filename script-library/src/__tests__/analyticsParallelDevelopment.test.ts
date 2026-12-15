/**
 * The development's two branches side by side, in each set, against the
 * fixture corpus (`fixtures/analyticsCorpus.ts`): development.js reads the
 * package hierarchy while it reads the requests, corpus.js from a root reads
 * the root while the development is worked out; both answer as a run with
 * one key does, and the packages' gaps come before the requests' whichever
 * branch ends first.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the server a fake
 * in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEVELOPMENT_TRANSPORT, PACKAGE } from './fixtures/analyticsCorpus';
import {
  DEVELOPMENT,
  developmentRead,
  listOf,
  objectOf,
  outlineOf,
  packageRead,
  ROOT,
  ran,
  resourceOf,
  SETS,
  SlowServer,
  sameAsOneKey,
  transportRead,
} from './parallelFixture';
import { inFlightTogether } from './quickjsRun';

for (const set of SETS) {
  describe(`analytics/${set}: the development's two branches side by side`, () => {
    it('development.js reads the package hierarchy while it reads the requests', async () => {
      const { server } = await ran(set, 'development', {
        packages: [PACKAGE],
        ...DEVELOPMENT,
      });
      assert.ok(inFlightTogether(server.calls, packageRead, transportRead));
    });

    it('corpus.js reads the root while the development is worked out', async () => {
      const { server } = await ran(set, 'corpus', {
        root: ROOT,
        ...DEVELOPMENT,
      });
      assert.ok(
        inFlightTogether(server.calls, outlineOf('ZROOT'), developmentRead),
        JSON.stringify(
          server.calls.map(({ name, session, start, end }) => ({
            name,
            session,
            start,
            end,
          })),
        ),
      );
    });

    it('answers as one key does: development.js and corpus.js from a root', async () => {
      await sameAsOneKey(
        set,
        'development',
        { packages: [PACKAGE], ...DEVELOPMENT },
        false,
      );
      await sameAsOneKey(
        set,
        'development',
        { root: ROOT, ...DEVELOPMENT },
        true,
      );
      await sameAsOneKey(set, 'corpus', { root: ROOT, ...DEVELOPMENT }, false);
      await sameAsOneKey(set, 'corpus', { root: ROOT }, false);
    });

    it('lists the packages’ gaps before the requests’, whichever branch ends first', async () => {
      // The package reads answer late: the requests' gap comes first in time.
      const server = new SlowServer(packageRead);
      const { answer } = await ran(
        set,
        'development',
        {
          packages: [PACKAGE, 'ZNO_SUCH_PKG'],
          transports: [DEVELOPMENT_TRANSPORT, 'ZFXK999999'],
        },
        16,
        server,
      );
      const gaps = listOf(resourceOf(server, answer, 'development_uri').gaps)
        .map(objectOf)
        .map((gap) => gap.code);
      assert.deepEqual(gaps.slice(0, 2), [
        'package_unread',
        'transport_unread',
      ]);
    });
  });
}
