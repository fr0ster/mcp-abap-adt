/**
 * Running independent calls together (owner, 2026-12-21): one line of the
 * server's instructions says it, so no guide page and no library catalog
 * carries a paragraph of its own on it; a script's catalog block names the
 * kinds of data it stores (`- Stores: <kind>`, from `@stores`), on both
 * sets.
 *
 * Runs in the unit suite: a real server instance builds the views; nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { guidesProvider } from '../provider';
import { compactSet, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const library = scriptLibraryProvider();
const guides = guidesProvider({ library });

/** Words of the paragraph the pages carried before. */
const PARAGRAPH = [
  'Run independent scripts together',
  'whose input data is at hand',
  'take names and values only, so they go together',
];

/** Every guide page and library catalog `view` serves, by URI. */
function pagesOf(view: ProviderView): { uri: string; text: string }[] {
  return [
    ...guides.list(view).map((entry) => entry.uri),
    ...library
      .list(view)
      .filter((entry) => entry.kind === 'catalog')
      .map((entry) => entry.uri),
  ].map((uri) => {
    const read = guides.read(uri, view) ?? library.read(uri, view);
    assert.ok(read !== undefined, `${uri} is served`);
    return { uri, text: read.text };
  });
}

/** The block of `script` in the analysis catalog of `view`, up to the next heading of its level. */
function blockOf(view: ProviderView, script: string): string {
  const text = library.read('mcp-abap://library/analysis', view)?.text;
  assert.ok(text !== undefined, 'the analysis catalog is served');
  const start = text.indexOf(`\n## ${script}\n`);
  assert.ok(start >= 0, `${script} is in the catalog`);
  const end = text.indexOf('\n## ', start + 1);
  return text.slice(start, end < 0 ? undefined : end);
}

describe('running together: the instructions say it, the pages hold no paragraph', () => {
  it('no guide page and no library catalog carries the paragraph, on both sets', async () => {
    // --allow-workaround: the workaround catalog is served.
    for (const view of [
      await viewOf(fullToolSet, { temporaryObjects: true }),
      await viewOf(compactSet, { temporaryObjects: true }),
    ]) {
      const pages = pagesOf(view);
      for (const uri of [
        'mcp-abap://guide/scripts',
        'mcp-abap://guide/workaround/transport-keys',
        'mcp-abap://library/analysis',
        'mcp-abap://library/workaround',
      ]) {
        assert.ok(
          pages.some((page) => page.uri === uri),
          `${uri} is among them`,
        );
      }
      for (const { uri, text } of pages) {
        for (const words of PARAGRAPH) {
          assert.equal(text.includes(words), false, `${uri}: ${words}`);
        }
      }
    }
  });

  it("a script's catalog block names the kinds it stores, and only a storing script's", async () => {
    for (const view of [
      await viewOf(fullToolSet, {}),
      await viewOf(compactSet, {}),
    ]) {
      const stores = (script: string) =>
        blockOf(view, script)
          .split('\n')
          .filter((line) => line.startsWith('- Stores: '));
      assert.deepEqual(stores('corpus'), ['- Stores: `corpus-index`']);
      assert.deepEqual(stores('development'), ['- Stores: `development`']);
      assert.deepEqual(stores('development-overview'), [
        '- Stores: `corpus-index`, `development`',
      ]);
      assert.deepEqual(stores('excerpt'), []);
    }
  });
});
