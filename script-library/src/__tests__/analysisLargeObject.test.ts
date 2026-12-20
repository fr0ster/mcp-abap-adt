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
import { runScript } from './quickjsRun';

async function corpusOf(set: SetName, formIncludes: number, modules: number) {
  const group = largeGroup(formIncludes, modules);
  const server = new FixtureServer(group.connection);
  const answer = objectOf(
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
    it('every unit is stored with its code and its place, and no gap', async () => {
      const { group, server, answer, index } = await corpusOf(set, 24, 6);
      assert.equal(answer.gaps, 0);
      const [entry] = listOf(index.objects).map(objectOf);
      assert.ok(entry !== undefined);
      const units = listOf(resourceOf(server, entry, 'uri').units).map(
        objectOf,
      );
      assert.equal(units.length, group.units.length);
      for (const played of group.units) {
        assert.equal(server.described(played.description)?.text, played.text);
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
      const few = requestsOf((await corpusOf(set, 2, 2)).group.connection);
      const many = requestsOf((await corpusOf(set, 60, 20)).group.connection);
      // The group's outline and its whole one, its includes, the positions,
      // and the includes the methods of its local classes turned out to be in.
      assert.deepEqual([few, many], [5, 5]);
    });
  });
}
