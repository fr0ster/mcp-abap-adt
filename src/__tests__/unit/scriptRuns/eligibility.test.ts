/**
 * Which tools a script run may call (spec §6.2): every registered tool of
 * every set (full, `-ro`, compact, compact `-ro`), on every transport, with
 * and without the data tools, is classified in the committed table
 * (`eligibilityTable.ts`) as admitted or by its exclusion reason. A tool the
 * table does not name fails — a new entry decides its script eligibility —
 * and so does a table row no set registers. The table is checked against
 * the entries' own metadata, both ways.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '../../../../compact-modify/src/index';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '../../../../compact-readonly-entries/src/index';
import type {
  HandlerEntry,
  ScriptExclusion,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { listedTool, statedEnvironment } from '../../../lib/listedTool';
import { scriptEligible } from '../../../lib/scriptRuns/eligibility';
import {
  compactReadOnlyToolSetOf,
  compactToolSetOf,
  fullReadOnlyToolSet,
  fullToolSet,
  type ServedTransport,
  type ToolSet,
} from '../../../lib/toolSet';
import { ADMITTED, EXCLUDED } from './eligibilityTable';

const SETS: ReadonlyArray<readonly [string, ToolSet]> = [
  ['core', fullToolSet],
  ['core-ro', fullReadOnlyToolSet],
  [
    'compact',
    compactToolSetOf({
      readOnly: compactReadOnlyEntries,
      data: compactDataEntries,
      modify: compactModifyEntries,
    }),
  ],
  [
    'compact-ro',
    compactReadOnlyToolSetOf({
      readOnly: compactReadOnlyEntries,
      data: compactDataEntries,
      run: compactRunEntries,
    }),
  ],
];
const TRANSPORTS: readonly ServedTransport[] = ['stdio', 'http'];

/** Every entry of every set on every transport, by tool name (a name's entries agree). */
function registered(): Map<string, HandlerEntry[]> {
  const byName = new Map<string, HandlerEntry[]>();
  for (const [, set] of SETS) {
    for (const transport of TRANSPORTS) {
      for (const dataTools of [false, true]) {
        for (const group of set.groups(noConnectionContext(), transport, {
          dataTools,
        })) {
          for (const entry of group.getHandlers()) {
            const name = entry.toolDefinition.name;
            byName.set(name, [...(byName.get(name) ?? []), entry]);
          }
        }
      }
    }
  }
  return byName;
}

const decided = (name: string): 'admitted' | ScriptExclusion | undefined =>
  ADMITTED.has(name) ? 'admitted' : EXCLUDED[name];

describe('script eligibility', () => {
  const byName = registered();

  it('every registered tool has a decision in the table, and the table names no other', () => {
    const undecided = [...byName.keys()].filter(
      (name) => decided(name) === undefined,
    );
    assert.deepEqual(undecided, [], 'tools with no decision in the table');
    const unknown = [...ADMITTED, ...Object.keys(EXCLUDED)].filter(
      (name) => !byName.has(name),
    );
    assert.deepEqual(unknown, [], 'table rows no set registers');
    const both = [...ADMITTED].filter((name) => name in EXCLUDED);
    assert.deepEqual(both, [], 'tools in both halves of the table');
  });

  it("each entry's metadata agrees with the table: admitted only when scriptEligible, the reason as stated", () => {
    const wrong: string[] = [];
    for (const [name, entries] of byName) {
      const expected = decided(name);
      for (const entry of entries) {
        if (expected === 'admitted') {
          if (!scriptEligible(entry))
            wrong.push(`${name}: excluded by metadata`);
        } else if (scriptEligible(entry)) {
          wrong.push(`${name}: admitted by metadata, table says ${expected}`);
        } else if (entry.scriptExcluded !== expected) {
          wrong.push(
            `${name}: reason ${entry.scriptExcluded ?? '(connectionless only)'}, table says ${expected}`,
          );
        }
      }
    }
    assert.deepEqual(wrong, []);
  });

  it("every connectionless entry is excluded, with a reason — but the tool a script starts its sub-runs with and those of the run's own envelopes and batch", () => {
    const starting: string[] = [];
    const batching: string[] = [];
    for (const [name, entries] of byName) {
      for (const entry of entries) {
        if (entry.connectionless === undefined) continue;
        if (entry.scriptRunStart === true) {
          // Admitted by their own marker, never by the resource tools'.
          assert.equal(scriptEligible(entry), true, name);
          assert.equal(entry.scriptExcluded, undefined, name);
          assert.equal(entry.scriptResource, undefined, name);
          if (!starting.includes(name)) starting.push(name);
          continue;
        }
        if (entry.scriptBatch === true) {
          assert.equal(scriptEligible(entry), true, name);
          assert.equal(entry.scriptExcluded, undefined, name);
          if (!batching.includes(name)) batching.push(name);
          continue;
        }
        assert.equal(scriptEligible(entry), false, name);
        assert.notEqual(entry.scriptExcluded, undefined, name);
      }
    }
    // The model's several-runs tools are not among them.
    assert.deepEqual(starting.sort(), ['HandlerScriptRun', 'RunScript']);
    // The execute takes a connection; the debugger batch is not a script's.
    assert.deepEqual(batching.sort(), [
      'CreateReadEnvelope',
      'DiscardReadEnvelope',
      'HandlerBatch',
      'ListReadEnvelopes',
    ]);
  });

  it('a connectionless entry is eligible only by a marker of its own', () => {
    const base = { connectionless: true as const };
    assert.equal(scriptEligible(base), false);
    assert.equal(scriptEligible({ ...base, scriptRunStart: true }), true);
    assert.equal(scriptEligible({ ...base, scriptResource: true }), true);
    assert.equal(scriptEligible({ ...base, scriptBatch: true }), true);
    assert.equal(
      scriptEligible({
        ...base,
        scriptRunStart: true,
        scriptExcluded: 'script',
      }),
      false,
    );
  });

  it('what each variant lists is within the table', () => {
    for (const [name, entries] of byName) {
      for (const environment of ['onprem', 'cloud']) {
        const stated = statedEnvironment(environment);
        const listed = entries.some(
          (entry) => listedTool(entry.toolDefinition, stated).listed,
        );
        if (listed) assert.notEqual(decided(name), undefined, name);
      }
    }
  });
});
