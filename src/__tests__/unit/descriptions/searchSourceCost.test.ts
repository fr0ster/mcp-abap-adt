/**
 * The source search's cost (owner, 2026-12-21; bench enhancement-graph,
 * compact: five scans of standard packages took 78 s of a 98 s run, the
 * same answer reached by where-used and reads alone): core `SearchSource`
 * and compact `HandlerSystem` serve the same sentence.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { servedCatalog, setOf } from './catalog';

const COST =
  "The source search reads every source of the packages it is given, seconds per package and longer for a wide mask such as /FTI/*; where-used, an object's outline or a read of a known object come first.";

describe('the source search states its cost', () => {
  for (const [kind, tool] of [
    ['core', 'SearchSource'],
    ['core-ro', 'SearchSource'],
    ['compact', 'HandlerSystem'],
    ['compact-ro', 'HandlerSystem'],
  ] as const) {
    it(`${kind} serves the sentence on ${tool}`, async () => {
      const served = (await servedCatalog(setOf(kind))).find(
        (each) => each.name === tool,
      );
      assert.ok(served, `${kind} serves ${tool}`);
      assert.ok(served.description.includes(COST), served.description);
    });
  }
});
