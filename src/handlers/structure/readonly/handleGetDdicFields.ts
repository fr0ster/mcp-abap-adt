/**
 * GetDdicFields - the resolved field list of a database table, a structure
 * or a database view, in one call.
 *
 * `GET /sap/bc/adt/ddic/elementinfo?path=<name>` (adt-clients'
 * `getStructureElementInfo`, read by adt-strategies'
 * `readStructureElementInfo`) answers every component flat and in order:
 * the object's own fields, each include and append (`.include` / `.append`
 * with the structure it names) and every field inside one, at any depth,
 * with the include it sits in and how deep. Measured on premise
 * (2026-12-14): the field list of a standard material master table and of
 * customer tables equals their active DD03L rows, one for one and in order,
 * the append structures included — which the DDL source of GetTable does
 * not show. SAP states per field its key flag, data element, Dictionary
 * type, length, decimals (where it has them) and the data element's short
 * text; no offset, no fixed values, no foreign key and no labels besides
 * the short text (Measured, same date).
 *
 * A field typed by a structure is one component there (`stru`, the structure
 * as its data element), its own components left out and not said so (measured
 * on premise, 2027-01-02: 53 components where DD03L has 56 rows). So each
 * such structure is read too, once, and the field holds its `components`; a
 * structure that could not be read is named before the fields.
 *
 * The endpoint answers `200` naming nothing for a name that is not an
 * object, and answers other objects too (a data element, a CDS entity):
 * this tool answers only a table, a structure or a database view, and
 * refuses the rest by what SAP named.
 */

import type { AdtUtilityCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { answer, type McpResult } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import {
  analyseException,
  type IStructureComponent,
  type IStructureElementInfo,
  readStructureElementInfo,
} from '../../../lib/readings';
import { ourUtils } from '../../../lib/strategies/resultSets';

export const TOOL_DEFINITION = {
  name: 'GetDdicFields',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads every component of an ABAP database table, structure or database view in one call, those of its includes, append structures and nested structures resolved.',
    ),
  }),
  inputSchema: z.object({
    object_name: requiredText('object_name is required').describe(
      'Name of the database table, structure or database view.',
    ),
  }),
} as const;

type GetDdicFieldsArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The object kinds whose element info is a field list: ADT type codes. */
const FIELD_LIST_CODES = [
  'TABL/DT',
  'TABL/DS',
  'VIEW/DV',
] as const satisfies readonly AdtUtilityCode[];

/** The same kinds, compared with a code as SAP sent it. */
const FIELD_LIST_KINDS: ReadonlySet<string> = new Set<string>(FIELD_LIST_CODES);

/** A component's or object's type code, known or as SAP sent it. */
function codeOf(object: {
  readonly type?: string | undefined;
  readonly unknownType?: string | undefined;
}): string | undefined {
  return object.type ?? object.unknownType;
}

/** A Dictionary name as the system stores it. */
function upper(name: string | undefined): string | undefined {
  return name === undefined ? undefined : name.toUpperCase();
}

/** One field as the tool answers it. */
interface FieldRow {
  readonly name: string;
  readonly key?: true;
  readonly data_element?: string;
  readonly type?: string;
  readonly length?: number;
  readonly decimals?: number;
  readonly include?: string | undefined;
  readonly level?: number;
  readonly text?: string;
  /** The fields of the structure it is typed by. */
  readonly components?: readonly FieldRow[];
}

/** The nested structures read, by name; a string is why one was not read. */
type NestedStructures = ReadonlyMap<string, IStructureElementInfo | string>;

/** The structure a field is typed by; undefined for any other field. */
function structureOf(component: IStructureComponent): string | undefined {
  return component.includeName === undefined && component.dataType === 'stru'
    ? upper(component.dataElement)
    : undefined;
}

/** The fields of `read`, the includes and appends left out. */
function fieldsOf(read: IStructureElementInfo): IStructureComponent[] {
  return read.components.filter(
    (component) => component.includeName === undefined,
  );
}

/** One field, its stated facts only: an absent fact is left out. */
function fieldRow(
  component: IStructureComponent,
  nested: NestedStructures,
): FieldRow {
  const structure = structureOf(component);
  const within = structure === undefined ? undefined : nested.get(structure);
  return {
    name: component.name.toUpperCase(),
    ...(component.isKey === true ? { key: true } : {}),
    ...(component.dataElement === undefined
      ? {}
      : { data_element: component.dataElement.toUpperCase() }),
    ...(component.dataType === undefined ? {} : { type: component.dataType }),
    ...(component.length === undefined ? {} : { length: component.length }),
    ...(component.decimals === undefined
      ? {}
      : { decimals: component.decimals }),
    ...(component.partOfInclude === undefined
      ? {}
      : { include: upper(component.partOfInclude) }),
    ...(component.includeLevel === undefined
      ? {}
      : { level: component.includeLevel }),
    ...(component.description === undefined
      ? {}
      : { text: component.description }),
    ...(within === undefined || typeof within === 'string'
      ? {}
      : {
          components: fieldsOf(within).map((each) => fieldRow(each, nested)),
        }),
  };
}

/** One include or append structure, where it sits and its short text. */
function includeRow(component: IStructureComponent) {
  return {
    kind: component.name === '.append' ? 'append' : 'include',
    name: upper(component.includeName),
    ...(component.partOfInclude === undefined
      ? {}
      : { in: upper(component.partOfInclude) }),
    ...(component.includeLevel === undefined
      ? {}
      : { level: component.includeLevel }),
    ...(component.description === undefined
      ? {}
      : { text: component.description }),
  };
}

/** The field list as the tool answers it: one row per field, in order. */
export function fieldsAnswer(
  read: IStructureElementInfo,
  nested: NestedStructures = new Map(),
) {
  const fields = fieldsOf(read);
  const unread = [...nested].flatMap(([structure, within]) =>
    typeof within === 'string' ? [{ structure, error: within }] : [],
  );
  return {
    success: true,
    name: upper(read.name),
    object_type: codeOf(read),
    ...(read.description === undefined
      ? {}
      : { description: read.description }),
    ...(read.package === undefined ? {} : { package: read.package.name }),
    ...(unread.length === 0 ? {} : { nested_not_read: unread }),
    field_count: fields.length,
    fields: fields.map((each) => fieldRow(each, nested)),
    includes: read.includes.map(includeRow),
  };
}

/** A refusal of ours, in words: nothing was misread, the name is not one. */
function refusal(text: string): McpResult {
  return { isError: true, content: [{ type: 'text', text }] };
}

export async function handleGetDdicFields(
  context: HandlerContext,
  args: GetDdicFieldsArgs,
): Promise<McpResult> {
  const { connection, logger } = context;
  const objectName = args.object_name.trim().toUpperCase();
  /** The document as read, once, inside the call. */
  const held: { read?: IStructureElementInfo | undefined } = {};
  const nested = new Map<string, IStructureElementInfo | string>();

  const answered = await answer(
    { tool: 'GetDdicFields', detail: 'terse' },
    async () => {
      const utils = createAdtClient(connection, logger).getUtils(ourUtils);
      const response = await utils.getStructureElementInfo(objectName, {
        analyse: analyseException,
      });
      if (!response.ok) return response;
      held.read = readStructureElementInfo(response.getResult().value);
      const waiting = [held.read];
      for (const read of waiting) {
        for (const component of read.components) {
          const structure = structureOf(component);
          if (structure === undefined || nested.has(structure)) continue;
          const answered = await utils.getStructureElementInfo(structure, {
            analyse: analyseException,
          });
          if (!answered.ok) {
            nested.set(structure, answered.getError().message);
            continue;
          }
          const within = readStructureElementInfo(answered.getResult().value);
          nested.set(
            structure,
            within.name === undefined ? 'SAP names no such object.' : within,
          );
          waiting.push(within);
        }
      }
      return response;
    },
    () =>
      held.read === undefined ? undefined : fieldsAnswer(held.read, nested),
  );
  const read = held.read;
  if (answered.isError || read === undefined) return answered;
  if (read.name === undefined) {
    return refusal(
      `${objectName} was not found: SAP's element info names no object.`,
    );
  }
  const code = codeOf(read);
  if (code === undefined || !FIELD_LIST_KINDS.has(code)) {
    return refusal(
      `${objectName} is ${code === undefined ? 'an object of no stated type' : `a ${code}`}, not a database table, structure or database view.`,
    );
  }
  return answered;
}
