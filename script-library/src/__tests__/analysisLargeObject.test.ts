/**
 * What the corpus reads of one object in many includes, in each set, over the
 * served outline and parts reads: every unit with its code and its place,
 * each outline, source and position asked once, and as few requests one after
 * another for many includes as for few.
 *
 * Runs in the unit suite: the scripts in a real QuickJS, SAP played by a
 * connection in this process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
} from '../../../script-runs/src/runner/wire';
import { FixtureServer } from './fixtures/analysisCorpus';
import { largeGroup, requestsOf } from './fixtures/largeGroup';
import {
  codeOf,
  listOf,
  objectOf,
  resourceOf,
  SETS,
  type SetName,
} from './parallelFixture';
import { runScript, summaryOf } from './quickjsRun';

/** The lines a unit holds, as [first, last] of each segment. */
const linesOf = (unit: JsonObject): JsonValue[][] =>
  listOf(unit.segments)
    .map(objectOf)
    .map(({ first_line, last_line }) => [
      first_line ?? null,
      last_line ?? null,
    ]);

async function corpusOf(set: SetName, formIncludes: number, modules: number) {
  const group = largeGroup(formIncludes, modules);
  const server = new FixtureServer(group.connection);
  const answer = summaryOf(
    await runScript(
      codeOf(set, 'corpus'),
      { objects: [{ type: 'FUGR', name: 'ZBIG' }] },
      server,
    ),
  );
  const index = resourceOf(server, answer, 'index_uri');
  return { group, server, answer, index };
}

for (const set of SETS) {
  describe(`analysis/${set}: an object in many includes`, () => {
    it('every unit is stored with its code and its place; the one gap is the plug-ins of its includes', async () => {
      const { group, server, index } = await corpusOf(set, 24, 6);
      assert.deepEqual(
        listOf(index.gaps)
          .map(objectOf)
          .map((gap) => gap.code),
        ['include_enhancements_unread'],
      );
      const [entry] = listOf(index.objects).map(objectOf);
      assert.ok(entry !== undefined);
      const units = listOf(resourceOf(server, entry, 'uri').units).map(
        objectOf,
      );
      for (const played of group.units) {
        assert.equal(server.code(played.description), played.text);
        const unit = units.find(
          (each) => each.description === played.description,
        );
        assert.deepEqual(unit?.segments, [
          {
            include: played.include,
            first_line: played.firstLine,
            last_line: played.firstLine + played.text.split('\n').length - 1,
            unit_line: 1,
          },
        ]);
      }
      // What those leave out — the definitions of the local classes, the
      // lines around their methods — is in units of its own.
      assert.deepEqual(
        units
          .filter(
            (each) =>
              !group.units.some(
                (played) => played.description === each.description,
              ),
          )
          .map((each) => [each.unit, linesOf(each)]),
        [
          ['FUGR ZBIG / declarations SAPLZBIG', [[1, 1]]],
          ['FUGR ZBIG / declarations LZBIGD01', [[1, 4]]],
          [
            'FUGR ZBIG / declarations LZBIGP01',
            [
              [1, 1],
              [5, 5],
            ],
          ],
          ['FUGR ZBIG / declarations LZBIGD02', [[1, 4]]],
          [
            'FUGR ZBIG / declarations LZBIGP02',
            [
              [1, 1],
              [5, 5],
            ],
          ],
        ],
      );
    });

    it('no outline, source or position is asked twice, every source is read', async () => {
      const { group } = await corpusOf(set, 24, 6);
      const asked = group.connection.trace.map(
        (each) => `${each.method} ${each.url} ${each.body ?? ''}`,
      );
      assert.deepEqual(asked, [...new Set(asked)]);
      for (const include of group.includes)
        assert.ok(asked.includes(`GET ${include}?version=active `), include);
    });

    it('the requests one after another do not grow with the includes', async () => {
      const runs = [await corpusOf(set, 2, 2), await corpusOf(set, 60, 20)];
      // The includes the script reads itself are played one by one and go to
      // SAP in one request on each key it reads them on; the keys send theirs
      // side by side, so one key's are the requests one after another.
      const [few, many] = runs.map(({ group, server }) => {
        const keys = server.calls
          .filter(
            (call) =>
              call.name === 'CreateReadEnvelope' ||
              (call.name === 'HandlerBatch' &&
                objectOf(call.args).action === 'begin'),
          )
          .map((call) => call.session);
        const opened = Math.max(
          0,
          ...[...new Set(keys)].map(
            (key) => keys.filter((each) => each === key).length,
          ),
        );
        const byItself = group.connection.trace.filter((each) =>
          each.url.startsWith('/sap/bc/adt/programs/includes/lzbig')
            ? each.url.includes('/source/main')
            : each.url.startsWith(
                '/sap/bc/adt/functions/groups/zbig/source/main',
              ),
        ).length;
        return requestsOf(group.connection) - byItself + opened;
      });
      // The group's outline and its whole one, its includes, the positions,
      // the includes the methods of its local classes turned out to be in, and
      // the includes again for the code no unit holds.
      assert.deepEqual([few, many], [6, 6]);
    });
  });
}
