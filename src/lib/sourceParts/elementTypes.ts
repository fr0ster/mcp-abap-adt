/**
 * The outline element types lib names: what an ADT outline calls a method, a
 * form or an event block; and the types SAP's list of inactive objects has for
 * a class's parts ({@link CLASS_PART_TYPES}). They are parts of an object, not repository
 * objects, so no type table of `@mcp-abap-adt/interfaces-adt` holds them yet
 * (its capability-table redesign adds them, and this table then goes); an
 * element the ABAP Unit run registry does hold is typed by it.
 *
 * The one place these types are written: a handler, a description or a guide
 * takes an element type from here. `typeCodeLiterals.test.ts` lists each with
 * this reason until the table exists.
 */

import type { AbapUnitRunObjectType } from '@mcp-abap-adt/interfaces-adt';

/** Each outline element type lib names, by what the element is. */
export const ELEMENT_TYPES = {
  /** A method of a global class itself. */
  classMethod: 'CLAS/OM',
  /** A method of a local or test class of a global class. */
  localClassMethod: 'CLAS/OLD' satisfies AbapUnitRunObjectType,
  /** A method of a global interface. */
  interfaceMethod: 'INTF/IO',
  /** An event block of a program. */
  programEvent: 'PROG/PE',
  /** A form of a program. */
  programForm: 'PROG/PU',
  /** A dialog module of a program. */
  programDialogModule: 'PROG/PM',
  /** A form of a function group. */
  functionGroupForm: 'FUGR/PU',
  /** An event block of a function group. */
  functionGroupEvent: 'FUGR/PE',
} as const;

/** An outline element type lib names. */
export type ElementType = (typeof ELEMENT_TYPES)[keyof typeof ELEMENT_TYPES];

/**
 * The types SAP's list of inactive objects has for a class's parts, which no
 * name addresses: each is activated by the reference SAP lists for it
 * (measured on premise, 2026-12-30). Every other type of an activation is
 * addressed by its name.
 */
export const CLASS_PART_TYPES = [
  'CLAS/OCN/definitions',
  'CLAS/OCN/implementations',
  'CLAS/OCN/macros',
  'CLAS/OCN/testclasses',
  'CLAS/OSU',
  'CLAS/OSO',
  'CLAS/OSI',
  'CLAS/OM/public',
  'CLAS/OM/protected',
  'CLAS/OM/private',
] as const;

/** The type SAP lists a class's part by. */
export type ClassPartType = (typeof CLASS_PART_TYPES)[number];
