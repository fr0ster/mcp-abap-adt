/**
 * The distinct-object counts of a listing that counts objects (where-used,
 * search, package contents), as head lines of its terse text: exactly the
 * numbers of its structured `totals` (`recordTotals` with its `objects`
 * option), written from that same value — never counted again here — so a
 * client without the structured answer reads the same counts.
 */

import type { ObjectTotals } from '../structuredAnswers/listings';
import type { ObjectCounts } from '../structuredAnswers/schemas';
import { type Head, headShape, type LabelOf } from './listing';

/** The heads `objectCountHeads` writes, in the order written. */
export const OBJECT_COUNT_HEADS = [
  headShape(
    'objects',
    'how many distinct objects the result rows name, told apart by their URI',
  ),
  headShape(
    'unidentified',
    'how many result rows carry no URI; they are not counted in objects',
  ),
  headShape(
    'by_type',
    'one line per object type: its objects, its result rows and its rows without a URI',
  ),
  headShape(
    'untyped',
    'the same counts for the result rows without an object type, where there are any',
  ),
];

/** One group's counts as a head value: `objects N usage_rows N unidentified N`. */
function countsOf(counts: ObjectCounts): string {
  return `objects ${counts.objects} usage_rows ${counts.usage_rows} unidentified ${counts.unidentified}`;
}

/**
 * The count heads of `totals`: `# objects N`, `# unidentified N`, one
 * `# by_type TYPE objects N usage_rows N unidentified N` per type in the
 * order `totals.by_type` holds them (sorted by type code), and
 * `# untyped objects N usage_rows N unidentified N` when there is such a
 * group.
 */
export function objectCountHeads(
  totals: ObjectTotals,
): Head<LabelOf<typeof OBJECT_COUNT_HEADS>>[] {
  return [
    { head: 'objects' as const, value: String(totals.objects) },
    { head: 'unidentified' as const, value: String(totals.unidentified) },
    ...Object.entries(totals.by_type).map(([type, counts]) => ({
      head: 'by_type' as const,
      value: `${type} ${countsOf(counts)}`,
    })),
    ...(totals.untyped === undefined
      ? []
      : [{ head: 'untyped' as const, value: countsOf(totals.untyped) }]),
  ];
}
