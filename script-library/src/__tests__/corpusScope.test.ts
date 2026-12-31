/**
 * What of a development's changes `analysis/corpus.js` reads with a root, in
 * both families: worked out from the root alone, the development bounds the
 * walk, and only a change of an object the walk read is part of the corpus;
 * given by the caller, all its changes are.
 *
 * Runs in the unit suite: the script in a real QuickJS, the server a fake in
 * this process; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { FixtureServer } from './fixtures/analysisCorpus';
import {
  codeOf,
  contentsRead,
  DEVELOPMENT,
  listOf,
  objectOf,
  ROOT,
  resourceOf,
  SETS,
  type SetName,
} from './parallelFixture';
import { runScript } from './quickjsRun';

/** The index of a corpus of the root, one hop, with `scope` beside the root. */
async function indexOf(
  set: SetName,
  scope: JsonObject,
  server = new FixtureServer(),
): Promise<JsonObject> {
  const answer = objectOf(
    await runScript(
      codeOf(set, 'corpus'),
      { root: ROOT, depth: 1, ...scope },
      server,
    ),
  );
  return resourceOf(server, answer, 'index_uri');
}

/** The corpus's modifications and enhancements, by name, each once. */
const changesIn = (index: JsonObject): string[] => [
  ...new Set(
    listOf(index.objects)
      .map(objectOf)
      .filter((each) => each.kind !== undefined)
      .map((each) => String(each.object_name)),
  ),
];

/** A fixture whose package listing holds two nodes SAP did not load: a view and an enhancement. */
class UnloadedServer extends FixtureServer {
  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const answer = await super.answer(name, args);
    if (!contentsRead({ name, args })) return answer;
    const { text } = objectOf(answer.content[0]);
    const data = objectOf(JSON.parse(String(text)));
    const packages = listOf(data.packages).map((each, at) => {
      const listing = objectOf(each);
      if (at > 0) return listing;
      const unloaded = ['VIEW/DV', 'ENHO/XH'].map((object_type) => ({
        object_type,
        object_name: null,
        package: listing.package_name ?? null,
        not_loaded: true,
      }));
      return { ...listing, items: [...listOf(listing.items), ...unloaded] };
    });
    const changed = { ...data, packages };
    return { content: [{ type: 'text', text: JSON.stringify(changed) }] };
  }
}

for (const set of SETS) {
  describe(`analysis/${set}/corpus.js: the scope of a root`, () => {
    it('worked out from the root, the development adds only what changes an object the walk read; the rest is named, not read', async () => {
      const index = await indexOf(set, {});
      // The plug-ins of the logical database and of a group it calls, and one whose target nothing tells.
      assert.deepEqual(changesIn(index).sort(), [
        'ZENH_FOREIGN',
        'ZENH_HOOK',
        'ZENH_LDB',
        'ZENH_PKG',
      ]);
      const [modified, badi, ...more] = listOf(index.changes_elsewhere).map(
        objectOf,
      );
      assert.deepEqual(more, []);
      const { modifications, ...source } = objectOf(modified);
      assert.deepEqual(source, {
        object_type: 'PROG/I',
        object_name: 'RSTD_INC',
        kind: 'modification',
      });
      // Its blocks are kept: what uses an object from inside them is told.
      assert.equal(listOf(modifications).length, 4);
      assert.deepEqual(badi, {
        object_type: 'ENHO/XHB',
        object_name: 'ZENH_BADI',
        kind: 'enhancement',
        changes: 'ENHS/XSB ZES_FIX',
      });
      // A BAdI implementation left out brings no class.
      assert.equal(JSON.stringify(index.objects).includes('ZCL_FIX_B'), false);
    });

    it('a development that is given is asked about: all its changes are read', async () => {
      const index = await indexOf(set, DEVELOPMENT);
      for (const name of ['RSTD_INC', 'ZENH_BADI', 'ZENH_HOOK', 'ZENH_LDB']) {
        assert.ok(changesIn(index).includes(name), name);
      }
      assert.equal(index.changes_elsewhere, undefined);
    });

    it('of the packages’ nodes SAP did not load only an enhancement is a gap: the listing is read for them', async () => {
      const index = await indexOf(set, {}, new UnloadedServer());
      const unloaded = listOf(index.gaps)
        .map(objectOf)
        .filter((gap) => gap.code === 'not_loaded')
        .map((gap) => gap.message);
      assert.deepEqual(unloaded, [
        'SAP listed this without loading it: ENHO/XH',
      ]);
    });

    it('the gap of the includes’ plug-ins counts includes, and says that whether there are any is not known', async () => {
      const index = await indexOf(set, {});
      const messages = listOf(index.gaps)
        .map(objectOf)
        .filter((gap) => gap.code === 'include_enhancements_unread')
        .map((gap) => [gap.includes, String(gap.message)] as const);
      assert.ok(messages.length > 0);
      for (const [includes, message] of messages) {
        assert.ok(
          message.startsWith(
            `not read: whether source code plug-ins hook into ${includes === 1 ? 'its one include' : `its ${includes} includes`}`,
          ),
          message,
        );
      }
    });
  });
}
