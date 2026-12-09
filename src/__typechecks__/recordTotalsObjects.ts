/**
 * `recordTotals`' `objects` option counts objects by `uri` and per
 * `object_type`, so it takes only records whose type declares both: a
 * record type without a `uri` field, or without `object_type`, is refused
 * by the compiler, never discovered at run time. Checked by `test:check`;
 * never emitted. Should the rule go, a directive below is unused and
 * `test:check` fails.
 */

import { recordTotals } from '../lib/structuredAnswers/listings';

declare const identified: readonly {
  role: 'result' | 'container';
  object_type: string | null;
  uri?: string | undefined;
}[];
declare const noUri: readonly {
  role: 'result' | 'container';
  object_type: string | null;
}[];
declare const noType: readonly {
  role: 'result' | 'container';
  uri?: string | undefined;
}[];

export const counted = recordTotals(identified, { objects: true });
export const objects: number = counted.objects;
export const plain = recordTotals(noUri);

// @ts-expect-error a record type without a `uri` field cannot be counted
export const withoutUri = recordTotals(noUri, { objects: true });
// @ts-expect-error a record type without `object_type` cannot be counted
export const withoutType = recordTotals(noType, { objects: true });
