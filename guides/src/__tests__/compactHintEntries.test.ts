/**
 * The compact tool hints list what the tools take (review 3, I4 and Minor
 * 2): a tool once per hint, its entries joined; HandlerRun's test runs with
 * no `object_type` and no line about `run`, which they do not list; and the
 * class-interface text names no object type compact's HandlerRead and
 * HandlerWrite refuse, nor the partial update, which is gone.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { guidesProvider } from '../index';
import { compactSet, viewOf } from './views';

const HINTS = [
  'class-interface',
  'program-include',
  'function',
  'cds',
  'ddic',
  'texts',
  'rap',
  'package',
];

async function hintOf(group: string): Promise<string> {
  const view = await viewOf(compactSet);
  return (
    guidesProvider().read(`mcp-abap://guide/tools/${group}`, view)?.text ?? ''
  );
}

/** The block of `tool` in a hint's text, up to the next heading. */
function blockOf(text: string, tool: string): string | undefined {
  const start = text.indexOf(`### ${tool}\n`);
  if (start < 0) return undefined;
  const next = text.indexOf('\n### ', start + 1);
  return next < 0 ? text.slice(start) : text.slice(start, next);
}

describe('the compact tool hints list what the tools take', () => {
  for (const group of HINTS) {
    it(`${group}: every tool is listed once`, async () => {
      const text = await hintOf(group);
      const headings = text
        .split('\n')
        .filter((line) => line.startsWith('### '));
      assert.ok(headings.length > 0, group);
      assert.deepEqual(headings, [...new Set(headings)], group);
    });
  }

  for (const group of ['class-interface', 'function', 'cds']) {
    it(`${group}: HandlerRun's test runs list no object_type and say nothing of run`, async () => {
      const block = blockOf(await hintOf(group), 'HandlerRun');
      assert.ok(block !== undefined, group);
      assert.ok(!block.includes('- object_type:'), block);
      assert.ok(!block.includes('`run`'), block);
      assert.ok(block.includes('`unit_run`'), block);
    });
  }

  it('runtime-trace: HandlerRun with every action keeps its object_type and the run line', async () => {
    const block = blockOf(await hintOf('runtime-trace'), 'HandlerRun');
    assert.ok(block !== undefined);
    assert.ok(block.includes('- object_type: `CLASS`, `PROGRAM`'), block);
    assert.ok(block.includes('`run` runs plainly'), block);
  });

  it('class-interface: the text names only types the tools take, and no partial update', async () => {
    const text = await hintOf('class-interface');
    for (const gone of [
      'LOCAL_DEFINITIONS',
      'LOCAL_TYPES',
      'LOCAL_MACROS',
      'LOCAL_TEST_CLASS',
      'UNIT_TEST',
      'partial update',
    ]) {
      assert.ok(!text.includes(gone), gone);
    }
    assert.ok(text.includes('`CLASS` with `include`'));
  });
});
