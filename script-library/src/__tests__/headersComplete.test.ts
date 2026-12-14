/**
 * Every shipped library script has a complete header whose `@set` and
 * `@group` are its place, exists in both sets, and names in `@calls` only
 * tools a script of its set may call on a server serving that set whole.
 * The analytics group ships its three scripts.
 *
 * Runs in the unit suite: a real server instance builds the views;
 * nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseHeader } from '../index';
import { SHIPPED_SCRIPTS } from '../shipped';
import { compactSet, viewOf } from './stand';

describe('the shipped scripts’ headers', () => {
  it('ships the analytics scripts', () => {
    const analytics = SHIPPED_SCRIPTS.filter(
      (script) => script.group === 'analytics',
    );
    for (const set of ['core', 'compact'] as const) {
      assert.deepEqual(
        analytics
          .filter((script) => script.set === set)
          .map((script) => script.name)
          .sort(),
        [
          'call-graph',
          'classes',
          'corpus',
          'dependency-graph',
          'development',
          'excerpt',
          'impact',
        ],
        set,
      );
    }
  });

  it('are complete, and say the set and group the script sits in', () => {
    assert.ok(SHIPPED_SCRIPTS.length > 0);
    for (const script of SHIPPED_SCRIPTS) {
      const where = `${script.group}/${script.set}/${script.name}.js`;
      const header = parseHeader(script.code);
      assert.ok(!('missing' in header), `${where}: ${JSON.stringify(header)}`);
      assert.equal(header.set, script.set, where);
      assert.equal(header.group, script.group, where);
    }
  });

  it('exist in both sets', () => {
    const names = (set: 'core' | 'compact'): string[] =>
      SHIPPED_SCRIPTS.filter((script) => script.set === set)
        .map((script) => `${script.group}/${script.name}`)
        .sort();
    assert.deepEqual(names('core'), names('compact'));
  });

  it('call only tools a script of their set may call', async () => {
    const views = {
      core: await viewOf(),
      compact: await viewOf({ set: compactSet }),
    };
    // A `[tool]` is checked where everything is served: data tools on.
    const fullViews = {
      core: await viewOf({ dataTools: true }),
      compact: await viewOf({ set: compactSet, dataTools: true }),
    };
    for (const script of SHIPPED_SCRIPTS) {
      const header = parseHeader(script.code);
      assert.ok(!('missing' in header));
      for (const tool of header.calls) {
        assert.ok(
          views[script.set].scriptTools.has(tool),
          `${script.group}/${script.set}/${script.name}.js calls ${tool}`,
        );
      }
      for (const tool of header.callsWhenServed) {
        assert.ok(
          fullViews[script.set].scriptTools.has(tool),
          `${script.group}/${script.set}/${script.name}.js calls ${tool} where served`,
        );
      }
    }
  });
});
