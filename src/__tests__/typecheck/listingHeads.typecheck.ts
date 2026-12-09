/**
 * `npm run test:check` compiles this file: a head written but not declared
 * does not compile — a declaration with no head shapes admits no head (its
 * labels are `never`, not `string`), in a listing and in a section, and the
 * ATC findings writer, whose declaration must end with the priority head,
 * admits no other head when that is all it declares (#465).
 */
import { sections, writeListing } from '../../lib/detail';
import {
  FINDINGS_LISTS,
  findingsText,
  PRIORITY_HEAD,
} from '../../lib/strategies/atcFindings';

const EMPTY = { heads: [], lists: {} } as const;

writeListing({
  declaration: EMPTY,
  // @ts-expect-error no head is declared: `unexpected` is none of them.
  heads: [{ head: 'unexpected' }],
  reading: {},
});

export const SECTIONED = sections(
  'parts',
  // @ts-expect-error no head is declared: `unexpected` is none of them.
  (part: { readonly name: string }) => [
    { head: 'unexpected', value: part.name },
  ],
  {},
  [],
);

findingsText(
  { heads: [PRIORITY_HEAD], lists: FINDINGS_LISTS },
  // @ts-expect-error only the priority head is declared, and it is the writer's.
  [{ head: 'unexpected' }],
  {},
  [],
);

findingsText(
  // @ts-expect-error the priority head the writer always writes is not declared.
  { heads: [], lists: FINDINGS_LISTS },
  [],
  {},
  [],
);
