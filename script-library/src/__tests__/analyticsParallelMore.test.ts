/**
 * The rest of the work corpus, development and impact run side by side, in
 * each set, against the fixture corpus (`fixtures/analyticsCorpus.ts`): an
 * object's TOP include, source parts and program metadata at once on spare
 * keys; a request's function search on the request's own key (core); the
 * E070 chunks of a hundred over the keys; a hop's where-used cut into one
 * call per key. Each answers as a run with one key does.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, the server a fake
 * in this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEVELOPMENT_TRANSPORT,
  FixtureServer,
  PACKAGE,
  TRANSPORT,
} from './fixtures/analyticsCorpus';
import {
  arg,
  type Call,
  hopWhereUsed,
  listOf,
  objectOf,
  ROOT,
  ran,
  SETS,
  sameAsOneKey,
  sqlOf,
  transportRead,
} from './parallelFixture';
import { inFlightTogether } from './quickjsRun';

/** Whether `call` reads the source parts of `name`. */
const partsOf =
  (name: string) =>
  (call: Call): boolean =>
    (call.name === 'GetSourcePart' || call.name === 'HandlerGetPartial') &&
    arg(call, 'targets') !== undefined &&
    arg(call, 'object_name') === name;

/** Whether `call` reads the metadata of program `name`. */
const metadataOf =
  (name: string) =>
  (call: Call): boolean =>
    (call.name === 'GetProgram' || call.name === 'HandlerGet') &&
    arg(call, 'part') === 'metadata' &&
    arg(call, 'program_name') === name;

/** Many requests: the development's, then 150 the system does not hold. */
const MANY = [
  DEVELOPMENT_TRANSPORT,
  ...Array.from(
    { length: 150 },
    (_, at) => `ZFXK8${String(at).padStart(5, '0')}`,
  ),
];

for (const set of SETS) {
  describe(`analytics/${set}: more reads side by side`, () => {
    it('corpus.js reads an object’s source parts and its program metadata at once, on spare keys', async () => {
      const { server } = await ran(set, 'corpus', { root: ROOT });
      assert.ok(
        inFlightTogether(server.calls, partsOf('ZROOT'), metadataOf('ZROOT')),
      );
    });

    if (set === 'core') {
      it('development.js searches a request’s function modules on the request’s own key, not key 0', async () => {
        const { server } = await ran(set, 'development', {
          packages: [PACKAGE],
          transports: [TRANSPORT],
        });
        const read = server.calls.find(transportRead);
        const search = server.calls.find(
          (call) =>
            call.name === 'DescribeByList' &&
            JSON.stringify(call.args).includes('"Z_FM"'),
        );
        assert.ok(read !== undefined && search !== undefined);
        assert.notEqual(read.session, 0);
        assert.equal(search.session, read.session);
      });
    }

    it('development.js checks the requests in E070 chunks of a hundred side by side', async () => {
      const server = new FixtureServer();
      server.sql = true;
      await ran(
        set,
        'development',
        { root: ROOT, transports: MANY },
        16,
        server,
      );
      const chunks = server.calls.filter(sqlOf('e070'));
      assert.equal(
        chunks.length,
        2,
        JSON.stringify(chunks.map((call) => call.args)),
      );
      assert.ok(
        inFlightTogether(
          chunks,
          () => true,
          () => true,
        ),
      );
    });

    it('impact.js cuts a hop’s where-used into one call per key, side by side', async () => {
      const { server } = await ran(set, 'impact', {
        targets: [
          { type: 'CLAS', name: 'ZCL_FIX_B' },
          { type: 'CLAS', name: 'ZCL_FIX_A' },
          { type: 'FUNC', name: 'Z_FM', group: 'ZFG' },
        ],
        depth: 1,
      });
      const hop = server.calls.filter(hopWhereUsed);
      assert.deepEqual(
        hop.map((call) =>
          listOf(arg(call, 'objects')).map(
            (each) => objectOf(each).object_name,
          ),
        ),
        [['ZCL_FIX_B'], ['ZCL_FIX_A'], ['ZFG|Z_FM']],
      );
      assert.ok(
        inFlightTogether(
          hop,
          () => true,
          () => true,
        ),
      );
    });

    it('answers as one key does', async () => {
      await sameAsOneKey(set, 'corpus', { root: ROOT }, false);
      await sameAsOneKey(set, 'corpus', { package: PACKAGE }, false);
      await sameAsOneKey(set, 'corpus', { transport: TRANSPORT }, false);
      await sameAsOneKey(
        set,
        'development',
        { root: ROOT, transports: MANY },
        true,
      );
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
  });
}
