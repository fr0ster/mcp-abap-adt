/**
 * FindTool's facets cover every tool (owner, 2026-12-13): on every tool set
 * lib exports, every tool the model or a script may call — the guide tools
 * aside — has at least one action and one object, so FindTool finds it.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { guidesProvider } from '../index';
import { TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

describe('FindTool’s facets', () => {
  it('give every served tool an action and an object, on every set', async () => {
    const provider = guidesProvider();
    for (const [kind, set] of Object.entries(TOOL_SETS)) {
      for (const transport of ['stdio', 'http'] as const) {
        const view = await viewOf(set, { transport });
        const cards = provider.toolCards?.(view) ?? [];
        const names = new Set([
          ...view.modelTools.keys(),
          ...view.scriptTools.keys(),
        ]);
        assert.equal(cards.length, names.size, `${kind} ${transport}`);
        for (const card of cards) {
          assert.ok(
            card.actions.length > 0,
            `${kind} ${transport} ${card.name}: no action`,
          );
          assert.ok(
            card.objects.length > 0,
            `${kind} ${transport} ${card.name}: no object`,
          );
        }
      }
    }
  });
});
