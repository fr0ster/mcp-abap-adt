/**
 * SAP's list of inactive objects (`GET /sap/bc/adt/activation/inactiveobjects`)
 * as an activation uses it (fr0ster/mcp-abap-adt#500):
 *
 * - **after** every activation of a call, one read says what of the activated
 *   objects is still inactive. The activation notes what it named
 *   ({@link noteActivation}); `answer()` runs the call inside a scope
 *   ({@link withActivationsNoted}) and reads the list once, after the call's
 *   last request, however many activations the call made. A list the
 *   activation's own verdict already read after it is not read again;
 * - **before** an activation of a part no name addresses (a class's include,
 *   section or method), the entry SAP lists for it is found by its type, name
 *   and parent, and SAP's own reference is sent ({@link partsListed}).
 *
 * The consumer sees and names an entry by its type, name and parent alone,
 * never by its uri.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type {
  IAdtError,
  IAdtListedReference,
  IAdtResponse,
} from '@mcp-abap-adt/interfaces-adt';
import type { IAdtWireResponse } from '@mcp-abap-adt/interfaces-adt-connection';
import { asciiUpper } from '../plainText';
import {
  type IAdtStillInactive,
  listedObjects,
  stillInactiveAmong,
} from '../readings';

/** The inactive list's read: the answer as it came (`wireItself`). */
export type InactiveListRead = () => Promise<
  IAdtResponse<IAdtWireResponse, IAdtError>
>;

/**
 * The types SAP lists for a class's parts, which no name addresses: each is
 * activated by the reference SAP lists for it (measured on premise,
 * 2026-12-30). Every other type of an activation is addressed by its name.
 */
export const ACTIVATION_PART_TYPES = [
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

export type ActivationPartType = (typeof ACTIVATION_PART_TYPES)[number];

/** The part type `text` names, in either case. */
export function partTypeOf(text: string): ActivationPartType | undefined {
  const upper = asciiUpper(text);
  return ACTIVATION_PART_TYPES.find((type) => asciiUpper(type) === upper);
}

/** An entry of the list as the consumer sees it. */
export type InactiveEntry = {
  /** The type as SAP wrote it. */
  type: string;
  name: string;
  /** The object it belongs to; absent for an object of its own. */
  parent?: string;
};

/** The name the last segment of an object's address holds, upper case. */
function nameAddressed(uri: string): string {
  const segment = uri.split('/').filter(Boolean).pop() ?? '';
  try {
    return decodeURIComponent(segment).toUpperCase();
  } catch {
    // A segment that does not decode is its own name.
    return segment.toUpperCase();
  }
}

/** What the type of a class's method starts with. */
const METHOD = 'CLAS/OM';

/**
 * An entry by its type, name and parent. SAP names a method by its class,
 * filled with blanks, and its own name; the class is the parent here, so the
 * name is the method's own.
 */
export function inactiveEntry(row: IAdtStillInactive): InactiveEntry {
  if (row.parentUri === undefined) return { type: row.type, name: row.name };
  const parent = nameAddressed(row.parentUri);
  const name =
    row.type.startsWith(METHOD) && row.name.startsWith(parent)
      ? row.name.slice(parent.length).trim()
      : row.name;
  return { type: row.type, name, parent };
}

// ---------------------------------------------------------------------------
// After the activation
// ---------------------------------------------------------------------------

/** What the activations of one call named, and how the list is read. */
export interface NotedActivations {
  readonly named: string[];
  read?: InactiveListRead;
  /** The list the last activation's own verdict read after it. */
  listed?: IAdtResponse<IAdtWireResponse, IAdtError> | undefined;
}

const noted = new AsyncLocalStorage<NotedActivations>();

/** Runs `call`, noting the activations it makes in `into`. */
export function withActivationsNoted<T>(
  into: NotedActivations,
  call: () => Promise<T>,
): Promise<T> {
  return noted.run(into, call);
}

/**
 * Notes an activation SAP answered, refused or not: the uris it named, the
 * list's read, and the list already read after it, if any. Outside a scope
 * nothing is noted.
 */
export function noteActivation(
  named: readonly string[],
  read: InactiveListRead,
  listed?: IAdtResponse<IAdtWireResponse, IAdtError>,
): void {
  const scope = noted.getStore();
  if (scope === undefined) return;
  scope.named.push(...named);
  scope.read = read;
  scope.listed = listed;
}

/** What the list says of the activated objects, or why it says nothing. */
export type ActivationsLeft =
  | { readonly entries: readonly InactiveEntry[] }
  | { readonly failed: IAdtError }
  | { readonly thrown: unknown };

/** The words of an answer that is no list of inactive objects. */
export const NO_INACTIVE_LIST = 'SAP answered no list of inactive objects.';

/**
 * What is still inactive of the objects the call's activations named; none
 * noted, nothing is read. A read that failed is said as such, never as an
 * empty list.
 */
export async function activationsLeft(
  scope: NotedActivations,
): Promise<ActivationsLeft | undefined> {
  if (scope.read === undefined) return undefined;
  let answered: IAdtResponse<IAdtWireResponse, IAdtError>;
  try {
    answered = scope.listed ?? (await scope.read());
  } catch (thrown) {
    // The activation is done and its answer stands: the read's failure is
    // said beside it.
    return { thrown };
  }
  if (!answered.ok) return { failed: answered.getError() };
  const wire = answered.getResult().value;
  const rows = stillInactiveAmong(scope.named, wire);
  if (rows === null) {
    return {
      failed: { origin: 'refusal', message: NO_INACTIVE_LIST, response: wire },
    };
  }
  return { entries: rows.map(inactiveEntry) };
}

/**
 * The types of an object whose own entry SAP keeps while any part of it is
 * inactive (measured on premise, 2026-12-30).
 */
const LISTED_WITH_PARTS: ReadonlySet<string> = new Set([
  'CLAS/OC',
  'FUGR/F',
  'PROG/P',
]);

/** What an entry of an object with parts does not say, beside `still_inactive`. */
export const OWN_ENTRY_WORDS =
  "SAP keeps the entry of a class, a function group or a program while any part of it is inactive: the entry alone does not say that the object's own source is inactive.";

/** Whether `entries` holds one {@link OWN_ENTRY_WORDS} is about. */
export function holdsOwnEntry(entries: readonly InactiveEntry[]): boolean {
  return entries.some((entry) => LISTED_WITH_PARTS.has(entry.type));
}

// ---------------------------------------------------------------------------
// Before the activation
// ---------------------------------------------------------------------------

/** A part the caller asks to activate. */
export interface ActivationPart {
  readonly type: ActivationPartType;
  readonly name: string;
  readonly parentName: string;
}

/** The parts' entries, or what the list does not hold. */
export type PartsListed =
  | { readonly references: IAdtListedReference[] }
  | {
      /** The parts the list does not hold. */
      readonly missing: readonly ActivationPart[];
      /** What it holds for the objects those parts belong to. */
      readonly listed: InactiveEntry[];
    };

/** The code a type starts with: `CLAS` of `CLAS/OM/public`. */
function familyOf(type: string): string {
  return type.split('/')[0] ?? type;
}

/**
 * SAP's reference of each part, from the list it answered; `null` when the
 * answer is no list. A part is found by its type, its name (a method's own,
 * or the name as SAP lists it) and its parent, upper case.
 */
export function partsListed(
  parts: readonly ActivationPart[],
  wire: IAdtWireResponse,
): PartsListed | null {
  if (wire.status < 200 || wire.status >= 300) return null;
  const rows = listedObjects(wire.data);
  if (rows === null) return null;
  const seen = rows.map((row) => ({ row, entry: inactiveEntry(row) }));
  const references: IAdtListedReference[] = [];
  const missing: ActivationPart[] = [];
  for (const part of parts) {
    const name = asciiUpper(part.name);
    const found = seen.find(
      ({ row, entry }) =>
        asciiUpper(entry.type) === asciiUpper(part.type) &&
        (asciiUpper(entry.name) === name || asciiUpper(row.name) === name) &&
        entry.parent === asciiUpper(part.parentName),
    );
    if (found === undefined) {
      missing.push(part);
    } else {
      const { uri, type, name: listedName } = found.row;
      references.push({ listed: { uri, type, name: listedName } });
    }
  }
  if (missing.length === 0) return { references };
  const listed = seen
    .map(({ entry }) => entry)
    .filter((entry) =>
      missing.some(
        (part) =>
          (entry.parent ?? asciiUpper(entry.name)) ===
            asciiUpper(part.parentName) &&
          familyOf(entry.type) === familyOf(part.type),
      ),
    );
  return { missing, listed };
}
