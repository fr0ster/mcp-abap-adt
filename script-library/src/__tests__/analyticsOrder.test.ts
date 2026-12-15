/**
 * What corpus.js, development.js and impact.js list in an order of their
 * own — gaps, the requests' entries — does not follow the order their reads
 * end in, in each set, against the fixture corpus
 * (`fixtures/analyticsCorpus.ts`): a read made to answer late changes no
 * list, and a run with sixteen keys answers as a run with one key does.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the server a fake
 * in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEVELOPMENT_TRANSPORT,
  NOTE_TRANSPORT,
  PACKAGE,
} from './fixtures/analyticsCorpus';
import {
  arg,
  DEVELOPMENT,
  listOf,
  objectOf,
  packageRead,
  ROOT,
  ran,
  resourceOf,
  SETS,
  SlowServer,
  sameAsOneKey,
  transportRead,
} from './parallelFixture';

for (const set of SETS) {
  describe(`analytics/${set}: lists in their own order, not the order reads end in`, () => {
    it('corpus.js from a root with SQL answers as one key does: its enhancement gaps in the names’ order', async () => {
      await sameAsOneKey(set, 'corpus', { root: ROOT, ...DEVELOPMENT }, true);
      await sameAsOneKey(
        set,
        'corpus',
        { root: ROOT, ...DEVELOPMENT, depth: 1 },
        true,
      );
    });

    it('development.js lists the requests’ entries in the requests’ order when the first answers last', async () => {
      const server = new SlowServer(
        (call) =>
          transportRead(call) &&
          arg(call, 'transport_number') === DEVELOPMENT_TRANSPORT,
      );
      server.sql = true;
      const { answer } = await ran(
        set,
        'development',
        { root: ROOT, transports: [DEVELOPMENT_TRANSPORT, NOTE_TRANSPORT] },
        16,
        server,
      );
      const requests = listOf(
        resourceOf(server, answer, 'development_uri').request_entries,
      ).map((entry) => objectOf(entry).request);
      assert.ok(requests.length > 1, JSON.stringify(requests));
      // Every entry of the first request before any of the second.
      assert.deepEqual(requests, [...requests].sort());
      assert.equal(requests[0], DEVELOPMENT_TRANSPORT);
    });

    it('development.js lists the packages’ gaps in the packages’ order when the first answers last', async () => {
      const server = new SlowServer(
        (call) =>
          packageRead(call) && JSON.stringify(call.args).includes('ZNO_PKG_A'),
      );
      const { answer } = await ran(
        set,
        'development',
        { packages: [PACKAGE, 'ZNO_PKG_A', 'ZNO_PKG_B'] },
        16,
        server,
      );
      const unread = listOf(resourceOf(server, answer, 'development_uri').gaps)
        .map(objectOf)
        .filter((gap) => gap.code === 'package_unread')
        .map((gap) => gap.package);
      assert.deepEqual(unread, ['ZNO_PKG_A', 'ZNO_PKG_B']);
    });
  });
}
