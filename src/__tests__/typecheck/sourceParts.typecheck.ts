/**
 * The source-parts contracts of lib (spec §1.4, §1.5), checked by the
 * compiler: `npm run test:check` compiles this file, and each
 * `@ts-expect-error` fails the check the moment the refused shape is
 * accepted. Nothing runs here.
 */

import {
  AdtCodeAnalyzer,
  type AdtCodeAnalyzerOptions,
} from '@mcp-abap-adt/adt-code-analyzer';
import type {
  CodeAnalyzer,
  CodeAnalyzerFactory,
  LibRefusal,
  SourcePartsRefusal,
} from '../../lib/sourceParts/types';

// The shipped analyzer satisfies lib's contract structurally.
declare const options: AdtCodeAnalyzerOptions;
export const shipped: CodeAnalyzer = new AdtCodeAnalyzer(options);
export const factory: CodeAnalyzerFactory = (client, connection) =>
  new AdtCodeAnalyzer({ ...options, client, connection });

// Each lib code with exactly its payload.
export const accepted: LibRefusal[] = [
  {
    code: 'range_outside',
    message: 'm',
    address: {
      include: 'i',
      type: 'PROG/PU',
      name: 'F',
      scope: [],
      side: 'implementation',
    },
    line_count: 3,
  },
  { code: 'range_needs_one_target', message: 'm', targets: 2 },
  { code: 'range_with_size', message: 'm' },
  { code: 'filter_without_parts', message: 'm', filters: ['parent'] },
  { code: 'targets_empty', message: 'm' },
];

// @ts-expect-error range_outside carries line_count
export const noCount: LibRefusal = {
  code: 'range_outside',
  message: 'm',
  address: {
    include: 'i',
    type: 'PROG/PU',
    name: 'F',
    scope: [],
    side: 'implementation',
  },
};

export const namedTargets: LibRefusal = {
  code: 'range_needs_one_target',
  message: 'm',
  // @ts-expect-error range_needs_one_target counts the targets
  targets: ['a'],
};

export const countedFilters: LibRefusal = {
  code: 'filter_without_parts',
  message: 'm',
  // @ts-expect-error filter_without_parts names the filters
  filters: 1,
};

export const writeCode: SourcePartsRefusal = {
  // @ts-expect-error a write code is the next minor's, not in 24.3.0's union
  code: 'edits_empty',
  message: 'm',
};

// An analyzer code is in the union with its own payload.
export const analyzerCode: SourcePartsRefusal = {
  code: 'include_unknown',
  message: 'm',
  include: 'x',
};

export const wrongPayload: SourcePartsRefusal = {
  code: 'include_unknown',
  message: 'm',
  // @ts-expect-error an analyzer code with another code's payload
  line: 3,
};

// A call of another shape is refused.
declare const analyzer: CodeAnalyzer;
// @ts-expect-error outline takes the version
analyzer.outline({ type: 'PROG/P', name: 'P' }, {});
// @ts-expect-error interfaces takes the outline
analyzer.interfaces({ type: 'PROG/P', name: 'P' }, [], { version: 'active' });
