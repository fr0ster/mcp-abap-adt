/**
 * A line the debugger stops at or steps to, as compact names it (SC1): its
 * holder by a compact type, mapped here to the debugger's own label, which
 * `lineUriOf` turns into the source's ADT URI.
 */
import { type BreakpointLabel, lineUriOf } from '../../debugger/objectUri';
import type { CompactObjectType } from '../compactObjectTypes';

/** The compact types that hold a line, each with the debugger's label. */
const LINE_LABELS = {
  CLASS: 'CLAS',
  PROGRAM: 'PROG',
  INCLUDE: 'INCL',
  FUNCTION_MODULE: 'FUNC',
} as const satisfies Partial<Record<CompactObjectType, BreakpointLabel>>;

/** A compact type that holds a line. */
export type LineObjectType = keyof typeof LINE_LABELS;

/** The compact types that hold a line, in order: `object_type`'s enum. */
export const LINE_OBJECT_TYPES = [
  'CLASS',
  'PROGRAM',
  'INCLUDE',
  'FUNCTION_MODULE',
] as const satisfies readonly LineObjectType[];

/** What a call names of a line's holder. */
export interface LineHolder {
  readonly object_type: string;
  readonly object_name: string;
  readonly include?: string | undefined;
  readonly parent_name?: string | undefined;
}

/** The debugger's label of a compact type that holds a line; refused for any other. */
export function lineLabelOf(objectType: string): BreakpointLabel {
  const type = LINE_OBJECT_TYPES.find((each) => each === objectType);
  if (type === undefined) {
    throw new Error(
      `object_type ${objectType} holds no line; one of ${LINE_OBJECT_TYPES.join(', ')}`,
    );
  }
  return LINE_LABELS[type];
}

/** The URI of `line` of the source `holder` names. */
export function compactLineUriOf(holder: LineHolder, line: number): string {
  return lineUriOf(
    {
      object_type: lineLabelOf(holder.object_type),
      object_name: holder.object_name,
      include: holder.include,
      parent_name: holder.parent_name,
    },
    line,
  );
}
