/**
 * Which library scripts run together (owner, 2026-12-21): the scripts
 * guide, the workaround guides and each library catalog say that scripts
 * whose input data is at hand go in one call of the run tool for several
 * scripts, as many at once as its description states, and list, per kind
 * of data, the scripts that store it and those that take it — from
 * `dataKind` in `@input` and `@stores`, the same string in the guides and
 * the catalogs, the same words on both sets.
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
import { GUIDE_PREFIX } from '../needs';
import { guidesProvider } from '../provider';
import { compactSet, type Served, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const provider = guidesProvider({ library: scriptLibraryProvider() });

/** The text of the guide `name`, which must be served. */
function textOf(view: ProviderView, name: string): string {
  const read = provider.read(`${GUIDE_PREFIX}${name}`, view);
  assert.ok(read !== undefined, `${name} is served`);
  return read.text;
}

const core = (served: Served = {}) => viewOf(fullToolSet, served);
const compact = (served: Served = {}) => viewOf(compactSet, served);

const LEAD =
  '**Run independent scripts together.** Library scripts whose input data is at hand — several scripts, or one script on several inputs — go in one `RunScripts` call, as many at once as its description states: one turn for all of them.';
const KINDS_LEAD =
  'An arg of a kind takes the URI of data of that kind: from a run of this session, a resource of an earlier run or the user. Data of a kind the session lacks comes from a script that stores it, in an earlier call. ';
const INDEPENDENT =
  'The library scripts here take names and values only, so they go together.';

/** The kinds of the shipped analysis scripts, as the guides word them. */
const KINDS =
  '`corpus-index`: stored by `corpus`, `examine-change`, `explain-development` and `write-specification`; taken by `call-graph` (`index`), `code-facts` (`index`), `dependency-graph` (`index`), `excerpt` (`index`) and `impact` (`index`). ' +
  '`development`: stored by `development`, `explain-development` and `write-specification`; taken by `call-graph` (`development`), `corpus` (`development`), `dependency-graph` (`development`) and `impact` (`development`).';

/** The paragraph of `text` that opens with the lead, without a list item's number, or `undefined`. */
function togetherOf(text: string): string | undefined {
  const line = text
    .split('\n')
    .find((each) => each.includes('**Run independent scripts together.**'));
  return line?.slice(line.indexOf('**Run independent scripts together.**'));
}

describe('scripts that run together', () => {
  it('the scripts guide names the call and, per kind of data, the scripts that store and take it', async () => {
    const text = textOf(await core(), 'scripts');
    const together = togetherOf(text);
    assert.ok(together !== undefined, text);
    assert.equal(together, `${LEAD} ${KINDS_LEAD}${KINDS}`);
  });

  it('says the same on both sets, the tool named by the set', async () => {
    const coreText = togetherOf(textOf(await core(), 'scripts'));
    const compactText = togetherOf(textOf(await compact(), 'scripts'));
    assert.ok(coreText !== undefined && compactText !== undefined);
    assert.ok(compactText.includes('`HandlerScriptRuns`'), compactText);
    assert.equal(
      compactText.replaceAll('HandlerScriptRuns', 'RunScripts'),
      coreText,
    );
  });

  it('the workaround guides say their scripts go together, on both sets', async () => {
    for (const name of [
      'workaround/transport-keys',
      'workaround/version-history',
      'workaround/logs',
    ]) {
      const coreText = textOf(await core(), name);
      const compactText = textOf(await compact(), name);
      assert.ok(coreText.includes(`\n\n${LEAD} ${INDEPENDENT}\n`), coreText);
      assert.ok(
        compactText.includes(
          `\n\n${LEAD.replace('RunScripts', 'HandlerScriptRuns')} ${INDEPENDENT}\n`,
        ),
        compactText,
      );
    }
  });

  it('says nothing of it where the model lacks the call', async () => {
    const view = await core({ denied: ['RunScripts'] });
    assert.equal(togetherOf(textOf(view, 'scripts')), undefined);
    const page = textOf(view, 'workaround/transport-keys');
    assert.equal(page.includes('Run independent scripts together'), false);
    const compactView = await compact({ denied: ['HandlerScriptRuns'] });
    assert.equal(togetherOf(textOf(compactView, 'scripts')), undefined);
  });

  it("heads each library catalog with the guides' words, on both sets", async () => {
    const library = scriptLibraryProvider();
    const catalog = (view: ProviderView, group: string) => {
      const read = library.read(`mcp-abap://library/${group}`, view);
      assert.ok(read !== undefined, `${group} is served`);
      return read.text;
    };
    for (const [view, run] of [
      [await core(), 'RunScripts'],
      [await compact(), 'HandlerScriptRuns'],
    ] as const) {
      // The same string as the scripts guide's, for the same view.
      const guide = togetherOf(textOf(view, 'scripts'));
      assert.ok(guide !== undefined);
      const analysis = catalog(view, 'analysis');
      assert.equal(togetherOf(analysis), guide);
      assert.ok(
        analysis.startsWith(`# Script library: analysis\n\n${guide}\n\n`),
        analysis.slice(0, 600),
      );
      // The workaround catalog: its scripts independent of each other.
      const workaround = catalog(view, 'workaround');
      assert.ok(
        workaround.startsWith(
          `# Script library: workaround\n\n${LEAD.replace('RunScripts', run)} ${INDEPENDENT}\n\n`,
        ),
        workaround.slice(0, 600),
      );
    }
  });

  it('heads no catalog with it where the model lacks the call', async () => {
    const library = scriptLibraryProvider();
    for (const view of [
      await core({ denied: ['RunScripts'] }),
      await compact({ denied: ['HandlerScriptRuns'] }),
    ]) {
      for (const group of ['analysis', 'workaround']) {
        const text = library.read(`mcp-abap://library/${group}`, view)?.text;
        assert.ok(text !== undefined, group);
        assert.equal(togetherOf(text), undefined, group);
      }
    }
  });

  it('says nothing of it without a library beside the guides', async () => {
    const view = await core();
    const text = guidesProvider().read(`${GUIDE_PREFIX}scripts`, view)?.text;
    assert.ok(text !== undefined);
    assert.equal(togetherOf(text), undefined);
  });
});
