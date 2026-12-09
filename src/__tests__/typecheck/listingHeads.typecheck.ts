/**
 * `npm run test:check` compiles this file: a head written but not declared
 * does not compile — a declaration with no head shapes admits no head (its
 * labels are `never`, not `string`), in a listing and in a section, and the
 * ATC findings writer, whose declaration must end with the priority head,
 * admits no other head when that is all it declares (#465). Parts by kind:
 * a part made for one kind does not compile in another's place, and a part
 * that leaves a list of its arm unwritten does not compile. A part declared
 * to open with a head does not compile without it first. A writer takes
 * only a declaration a tool's listing holds (`[declared]`): a hand-built or
 * plain one does not compile, and a medium listing (`writeMediumListing`)
 * is refused where a terse answer is due.
 */
import {
  byListing,
  family,
  headShape,
  type ListAnswerTable,
  marks,
  opensWith,
  partsByKind,
  partsOf,
  sections,
  shownBeside,
  toolListing,
  writeEmpty,
  writeListing,
  writeMediumListing,
} from '../../lib/detail';
import {
  FINDINGS_LISTS,
  findingsText,
  PRIORITY_HEAD,
} from '../../lib/strategies/atcFindings';
import { listed } from '../helpers/listedDeclaration';

const EMPTY = { heads: [], lists: {} } as const;

writeListing({
  declaration: listed(EMPTY),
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
  listed({ heads: [PRIORITY_HEAD], lists: FINDINGS_LISTS }),
  // @ts-expect-error only the priority head is declared, and it is the writer's.
  [{ head: 'unexpected' }],
  {},
  [],
);

findingsText(
  // @ts-expect-error the priority head the writer always writes is not declared.
  listed({ heads: [], lists: FINDINGS_LISTS }),
  [],
  {},
  [],
);

type Alpha = {
  readonly kind: 'alpha';
  readonly read: { readonly marks: readonly string[] } | undefined;
};
type Beta = {
  readonly kind: 'beta';
  readonly read: { readonly marks: readonly string[] } | undefined;
  readonly more: readonly string[];
};
type Part = Alpha | Beta;
const MARKS = {
  heads: [],
  lists: { marks: marks('marks', 'mark', (v: string) => [v]) },
};
const FAILED = [headShape('failed', 'the kind that failed')];

export const SWAPPED = partsByKind<Part, 'parts', 'kind'>(
  'parts',
  'kind',
  (kind) => ({
    // @ts-expect-error the part made for `beta` is not `alpha`'s.
    alpha: kind(
      'beta',
      () => [],
      'read',
      byListing(MARKS, () => []),
      FAILED,
    ),
    // @ts-expect-error the part made for `alpha` is not `beta`'s.
    beta: kind(
      'alpha',
      () => [],
      'read',
      byListing(MARKS, () => []),
      FAILED,
    ),
  }),
);

export const UNCOVERED = partsByKind<Part, 'parts', 'kind'>(
  'parts',
  'kind',
  (kind) => ({
    alpha: kind(
      'alpha',
      () => [],
      'read',
      byListing(MARKS, () => []),
      FAILED,
    ),
    // @ts-expect-error `beta` also holds `more`, which its part does not write.
    beta: kind(
      'beta',
      () => [],
      'read',
      byListing(MARKS, () => []),
      FAILED,
    ),
  }),
);

type Asked = {
  readonly name: string;
  readonly read: { readonly marks: readonly string[] } | undefined;
};
const OPENING = opensWith(headShape('asked', 'the name asked'), FAILED);

export const OPENED = partsOf(
  'asked',
  (asked: Asked) => [
    { head: 'asked' as const, value: asked.name },
    ...(asked.read === undefined ? [{ head: 'failed' as const }] : []),
  ],
  'read',
  byListing(MARKS, () => []),
  OPENING,
);

export const NOT_OPENED = partsOf(
  'asked',
  // @ts-expect-error a part declared to open with `# asked` writes it first.
  (asked: Asked) =>
    asked.read === undefined ? [{ head: 'failed' as const }] : [],
  'read',
  byListing(MARKS, () => []),
  OPENING,
);

writeListing({
  // @ts-expect-error a plain declaration is no tool's listing's: not written.
  declaration: EMPTY,
  heads: [],
  reading: {},
});

// @ts-expect-error a hand-built object is no declaration a listing holds.
writeEmpty({ empty: 'No nodes found in object structure response.' });

findingsText(
  // @ts-expect-error a plain findings declaration is no tool's listing's.
  { heads: [PRIORITY_HEAD], lists: FINDINGS_LISTS },
  [],
  {},
  [],
);

export const MEDIUM_AS_TERSE: ListAnswerTable<object, string> = {
  terse: () =>
    // @ts-expect-error a medium listing states no tool's listing: no terse answer.
    writeMediumListing({ declaration: EMPTY, heads: [], reading: {} }),
  medium: () =>
    writeMediumListing({ declaration: EMPTY, heads: [], reading: {} }),
  full: () => '',
  raw: () => '',
};

export const WRAPPED_MEDIUM_AS_TERSE: ListAnswerTable<object, object> = {
  terse: () =>
    // @ts-expect-error a medium listing stays medium when wrapped: no terse answer.
    shownBeside(
      {},
      writeMediumListing({ declaration: EMPTY, heads: [], reading: {} }),
    ),
  medium: () =>
    shownBeside(
      {},
      writeMediumListing({ declaration: EMPTY, heads: [], reading: {} }),
    ),
  full: () => ({}),
  raw: () => ({}),
};

// A family varies its lists alone: a builder that would add a head for
// another value than the one its listing shows does not compile.
export const EXTRA_HEAD_FAMILY = family(
  { heads: [] },
  // @ts-expect-error a family's heads are its own, not a value's.
  (value: boolean) => ({
    heads: value ? [headShape('extra', 'a head for one value')] : [],
    lists: {},
  }),
  false,
);

export const LISTS_ONLY_FAMILY = toolListing(
  family({ heads: [] }, (_value: boolean) => ({}), false),
);
