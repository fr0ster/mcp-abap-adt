/**
 * The units of one kind an outline lists for the program asked. SAP answers
 * the outline of an include with the outline of the program that uses it, or
 * of its function group (measured on premise, 2026-12-30: 1553 forms in 925
 * includes for an include that holds 12), so an include's units are those
 * placed in its own source.
 */

import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import { ELEMENT_TYPES, type ElementType } from './elementTypes';
import type {
  FullAddress,
  LibRefusal,
  OutlineElement,
  SourceOutline,
} from './types';

/** What the outline of a function group, or of its include, is of. */
const FUNCTION_GROUP = 'FUGR/F' satisfies AdtTypeCode;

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
 * The type a form has in the outline: a function group's where the outline
 * is a group's (SAP answers it for the group's include too), else a
 * program's.
 */
export function formTypeOf(outline: SourceOutline): ElementType {
  return outline.tree.root?.type === FUNCTION_GROUP
    ? ELEMENT_TYPES.functionGroupForm
    : ELEMENT_TYPES.programForm;
}

/** The type an event has in the outline, told as {@link formTypeOf} tells a form's. */
export function eventTypeOf(outline: SourceOutline): ElementType {
  return outline.tree.root?.type === FUNCTION_GROUP
    ? ELEMENT_TYPES.functionGroupEvent
    : ELEMENT_TYPES.programEvent;
}

/** The refusal of a list of an include the outline SAP answers does not hold. */
type NotListed = Extract<LibRefusal, { code: 'include_not_listed' }>;

/**
 * The readable events or forms of the program or include `name`, in the
 * outline's order; the refusal where the outline is another object's and
 * holds no include of that name (a function module's include), so nothing
 * tells its units from the others'.
 */
export function unitsOf(
  name: string,
  outline: SourceOutline,
  kind: 'events' | 'forms',
): (OutlineElement & { address: FullAddress })[] | NotListed {
  const types = UNIT_TYPES[kind];
  const units = outline.elements.filter(
    (element): element is OutlineElement & { address: FullAddress } =>
      types.includes(element.type) &&
      element.readable &&
      element.address !== undefined,
  );
  const root = outline.tree.root?.name;
  if (root === undefined || root.toUpperCase() === name) return units;
  const row = outline.elements.find(
    (element) =>
      INCLUDE_TYPES.includes(element.type) &&
      element.name.toUpperCase() === name,
  );
  if (row === undefined)
    return {
      code: 'include_not_listed',
      message: `SAP answers the outline of ${name} with the outline of ${root}, which does not hold this include, so its ${kind} cannot be told from the others there; the include's source can be read.`,
      include: name,
      outline_of: root,
    };
  return units.filter((element) => element.include === row.include);
}
