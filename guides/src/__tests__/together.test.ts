/**
 * Which library scripts run together (owner, 2026-12-21): the scripts
 * guide and the workaround guides say that scripts independent of each
 * other go in one call of the run tool for several scripts, as many at once
 * as its description states, and list which waits for which — from the
 * scripts' `@after`, the same words on both sets.
 *
 * Runs in the unit suite: a real server instance builds the views; nothing
 * leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { parseHeader } from '../../../script-library/src/header';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { SHIPPED_SCRIPTS } from '../../../script-library/src/shipped';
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
  '**Run independent scripts together.** Library scripts independent of each other — several scripts, or one script on several inputs — go in one `RunScripts` call, as many at once as its description states: one turn for all of them.';
const WAIT_LEAD =
  'A script whose args take the result of another waits for it and goes in a later call: ';
const INDEPENDENT = 'The library scripts here are independent of each other.';

/** The waits each shipped core script declares, worded as the guides word them. */
function declaredWaits(): string[] {
  return SHIPPED_SCRIPTS.filter((script) => script.set === 'core').flatMap(
    (script) => {
      const header = parseHeader(script.code);
      assert.ok(!('problems' in header), script.name);
      const names = header.after.map((path) => `\`${path.split('/')[1]}\``);
      if (names.length === 0) return [];
      const last = names.at(-1) ?? '';
      const words =
        names.length === 1
          ? last
          : `${names.slice(0, -1).join(', ')} and ${last}`;
      return [`\`${header.script.name}\` waits for ${words}`];
    },
  );
}

/** The paragraph of `text` that opens with the lead, or `undefined`. */
function togetherOf(text: string): string | undefined {
  return text
    .split('\n')
    .find((line) => line.includes('**Run independent scripts together.**'));
}

describe('scripts that run together', () => {
  it('the scripts guide names the call and every wait the scripts declare', async () => {
    const text = textOf(await core(), 'scripts');
    const together = togetherOf(text);
    assert.ok(together !== undefined, text);
    assert.ok(together.includes(LEAD), together);
    const waits = declaredWaits();
    assert.ok(waits.length > 0);
    assert.ok(
      together.endsWith(`${WAIT_LEAD}${waits.join('; ')}.`),
      `${together}\n${waits.join('; ')}`,
    );
    assert.ok(
      together.includes('`call-graph` waits for `corpus` and `development`'),
      together,
    );
    assert.ok(together.includes('`corpus` waits for `development`'), together);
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

  it('says nothing of it without a library beside the guides', async () => {
    const view = await core();
    const text = guidesProvider().read(`${GUIDE_PREFIX}scripts`, view)?.text;
    assert.ok(text !== undefined);
    assert.equal(togetherOf(text), undefined);
  });
});
