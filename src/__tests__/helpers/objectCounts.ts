/**
 * The invariants of a listing's distinct-object counts (#462), asserted by
 * every test of a tool that counts objects.
 */

import assert from 'node:assert/strict';
import type { ObjectTotals } from '../../lib/structuredAnswers/listings';
import { Totals } from '../../lib/structuredAnswers/schemas';

/**
 * The three invariants of the issue: the groups' objects, rows and
 * unidentified rows add up to the top-level counts.
 */
export function assertCountsAddUp(totals: ObjectTotals): void {
  const groups = [
    ...Object.values(totals.by_type),
    ...(totals.untyped === undefined ? [] : [totals.untyped]),
  ];
  const sum = (key: 'objects' | 'usage_rows' | 'unidentified') =>
    groups.reduce((total, group) => total + group[key], 0);
  assert.equal(sum('objects'), totals.objects, 'objects add up');
  assert.equal(sum('usage_rows'), totals.usage_rows, 'usage_rows add up');
  assert.equal(sum('unidentified'), totals.unidentified, 'unidentified add up');
}

/**
 * A structured answer's `totals` read back as counted totals: parsed by the
 * published `Totals` schema, every count of the `objects` option present.
 */
export function countedTotals(value: unknown): ObjectTotals {
  const totals = Totals.parse(value);
  const { usage_rows, objects, unidentified, by_type } = totals;
  assert.ok(
    usage_rows !== undefined &&
      objects !== undefined &&
      unidentified !== undefined &&
      by_type !== undefined,
    `objects counted: ${JSON.stringify(value)}`,
  );
  return { ...totals, usage_rows, objects, unidentified, by_type };
}
