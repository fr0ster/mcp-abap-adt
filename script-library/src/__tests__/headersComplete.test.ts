/**
 * Every shipped library script has a complete typed header whose
 * `@script`, `@set` and `@group` are its place, whose description says
 * whether it stores resources as its `@output` declares, exists in both sets, and names in `@calls` only
 * tools a script of its set may call on a server serving that set whole.
 * The analytics group ships its scripts, the composing ones included.
 *
 * Runs in the unit suite: a real server instance builds the views;
 * nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { offersValue } from '@mcp-abap-adt/lib/embeddable';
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
          'change-impact',
          'classes',
          'corpus',
          'dependency-graph',
          'development',
          'document-development',
          'excerpt',
          'explain-report',
          'find-usages',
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
      assert.ok(!('problems' in header), `${where}: ${JSON.stringify(header)}`);
      assert.equal(header.set, script.set, where);
      assert.equal(header.group, script.group, where);
      assert.equal(header.script.name, script.name, where);
      // Whether it stores resources is said in words, as its @output
      // declares it.
      const stores = (header.script.output?.properties ?? []).some(
        (each) => each.name === 'resources',
      );
      assert.equal(
        header.script.description.includes('; stores'),
        stores,
        `${where}: ${header.script.description}`,
      );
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
      assert.ok(!('problems' in header));
      for (const call of header.calls) {
        const tool = views[script.set].scriptTools.get(call.tool);
        assert.ok(
          tool !== undefined,
          `${script.group}/${script.set}/${script.name}.js calls ${call.tool}`,
        );
        // A value it names is one the tool's schema offers.
        if (call.value !== undefined) {
          assert.ok(
            offersValue(tool, call.value),
            `${script.group}/${script.set}/${script.name}.js calls ${call.tool} ${call.value}`,
          );
        }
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
