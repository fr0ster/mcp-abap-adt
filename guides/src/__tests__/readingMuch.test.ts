/**
 * The guide on reading much code or many objects: which way fits which task,
 * in the words and the tools of the view it is read in; FindGuide finds it by
 * the words a model has for such a task.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { matchesQuery } from '../../../src/lib/resources/providers';
import { GUIDE_PREFIX, guidesProvider } from '../index';
import { compactSet, type Served, TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const URI = `${GUIDE_PREFIX}reading-much`;
const CORE = TOOL_SETS.core ?? assert.fail('core');
const guides = guidesProvider({ library: scriptLibraryProvider() });

async function guideOf(
  set: Parameters<typeof viewOf>[0],
  served: Served = {},
): Promise<string> {
  const text = guides.read(URI, await viewOf(set, served))?.text;
  assert.ok(text !== undefined);
  return text;
}

describe('the guide on reading much', () => {
  it('is found by the words of such a task', async () => {
    for (const set of [CORE, compactSet]) {
      const entry = guides
        .list(await viewOf(set))
        .find(({ uri }) => uri === URI);
      assert.ok(entry);
      for (const query of [
        'where-used',
        'usages',
        'many objects',
        'large',
        'batch',
        'envelope',
        'outline',
      ]) {
        assert.ok(matchesQuery(entry, query), query);
      }
    }
  });

  it('names each way in the tools of its family', async () => {
    const core = await guideOf(CORE);
    for (const named of [
      '`GetObjectOutline`',
      '`GetSourcePart`',
      '`GetWhereUsed`',
      '`object_identifiers`',
      'CreateReadEnvelope(',
      'ExecuteReadEnvelope(',
      '`RunScript`',
      'mcp-abap://library/analysis/development-overview.js',
      'mcp-abap://guide/scripts',
    ]) {
      assert.ok(core.includes(named), `${named}\n${core}`);
    }
    assert.equal(core.includes('Handler'), false, core);
    const compact = await guideOf(compactSet);
    for (const named of [
      '`HandlerRead` part `outline`',
      '`HandlerSearch`',
      '`object_identifiers`',
      "HandlerBatch({ action: 'begin' })",
      "HandlerBatch({ action: 'end' })",
      '`HandlerBatch` `answers`',
      '`HandlerScript` `run`',
    ]) {
      assert.ok(compact.includes(named), `${named}\n${compact}`);
    }
    for (const other of ['Envelope', 'GetClass', 'GetWhereUsed']) {
      assert.equal(compact.includes(other), false, `${other}\n${compact}`);
    }
  });

  it('leaves out a way the server does not serve', async () => {
    const noPair = await guideOf(CORE, { denied: ['ExecuteReadEnvelope'] });
    assert.equal(noPair.includes('nvelope'), false, noPair);
    const noScript = await guideOf(CORE, { denied: ['RunScript'] });
    for (const word of ['mcp-abap://library', 'RunScript', 'guide/scripts']) {
      assert.equal(noScript.includes(word), false, `${word}\n${noScript}`);
    }
  });

  it('gives no number of objects of its own', async () => {
    for (const set of [CORE, compactSet]) {
      const steps = (await guideOf(set)).split('\n').slice(1);
      for (const line of steps) {
        const said = line.slice(line.indexOf(' '));
        assert.equal(
          [...said].some((sign) => sign >= '0' && sign <= '9'),
          false,
          line,
        );
      }
    }
  });
});

describe('the script-writing words', () => {
  it('the scripts guide names recording together where a script may call the pair', async () => {
    const scripts = async (
      set: Parameters<typeof viewOf>[0],
      served: Served = {},
    ) =>
      guides.read(`${GUIDE_PREFIX}scripts`, await viewOf(set, served))?.text ??
      assert.fail('scripts');
    assert.ok((await scripts(CORE)).includes('`ExecuteReadEnvelope`'));
    assert.ok((await scripts(compactSet)).includes('`HandlerBatch` `end`'));
    const denied = await scripts(CORE, { denied: ['ExecuteReadEnvelope'] });
    assert.equal(denied.includes('nvelope'), false, denied);
    for (const set of [CORE, compactSet]) {
      const text = await scripts(set);
      assert.ok(text.includes('counts and their URIs'), text);
      assert.ok(text.includes('a class of tasks'), text);
    }
  });
});
