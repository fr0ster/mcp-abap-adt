/**
 * The units of one kind an outline lists for the program asked. SAP answers
 * the outline of an include with the outline of the program that uses it, or
 * of its function group (measured on premise, 2026-12-30: 1553 forms in 925
 * includes for an include that holds 12), so an include's units are those
 * placed in its own source.
 */

import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import { ELEMENT_TYPES } from './elementTypes';
import type { FullAddress, OutlineElement, SourceOutline } from './types';

/** Each unit's element types: a program's, a function group's. */
const UNIT_TYPES: Readonly<Record<'events' | 'forms', readonly string[]>> = {
  events: [ELEMENT_TYPES.programEvent, ELEMENT_TYPES.functionGroupEvent],
  forms: [ELEMENT_TYPES.programForm, ELEMENT_TYPES.functionGroupForm],
};

/** The types an outline lists an include by. */
const INCLUDE_TYPES: readonly string[] = [
  'PROG/I',
  'FUGR/I',
] satisfies readonly AdtTypeCode[];

/**
 * The source of the include `name`, as the outline links it; `undefined`
 * when the outline is of `name` itself, or lists no include of that name (a
 * function module's include): then every unit counts, each named with the
 * include that holds it.
 */
function ownSource(name: string, outline: SourceOutline): string | undefined {
  if (outline.tree.root?.name.toUpperCase() === name) return undefined;
  return outline.elements.find(
    (element) =>
      INCLUDE_TYPES.includes(element.type) &&
      element.name.toUpperCase() === name,
  )?.include;
}

/** The readable events or forms of the program or include `name`, in the outline's order. */
export function unitsOf(
  name: string,
  outline: SourceOutline,
  kind: 'events' | 'forms',
): (OutlineElement & { address: FullAddress })[] {
  const types = UNIT_TYPES[kind];
  const source = ownSource(name, outline);
  return outline.elements.filter(
    (element): element is OutlineElement & { address: FullAddress } =>
      types.includes(element.type) &&
      element.readable &&
      element.address !== undefined &&
      (source === undefined || element.include === source),
  );
}
