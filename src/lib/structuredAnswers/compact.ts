import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import type { CompactObjectType } from '../compact/compactObjectTypes';
import {
  COMPACT_FORM_FILE_MEMBERS,
  COMPACT_METADATA_MEMBERS,
  COMPACT_SIZE_MEMBERS,
  isEnhancementHost,
} from '../compact/readParts';
import { isSourceless } from '../compact/sourceless';
import type { ToolArgs } from '../handlers/interfaces';
import { isJsonObject } from '../json';
import type { ToolResultLike } from '../toolResult';
import {
  GetProgramMainSchema,
  ListClassMethodsSchema,
  ListProgramEventsSchema,
  ListProgramFormsSchema,
} from './granular';
import {
  NodeStructureSchema,
  PackageContentsSchema,
  SearchObjectSchema,
  WhereUsedSchema,
} from './listings';
import { GetObjectOutlineSchema } from './outlines';
import {
  answerEnvelope,
  ErrorArm,
  RawResponsesArm,
  TerseTextArm,
} from './schemas';
import { GetClassSchema, GetSourcePartSchema, GetTableSchema } from './sources';

/** Each operation is the actual dispatch route, not the returned ADT type. */
function operationArms(operation: string, arms: readonly z.ZodObject[]) {
  return arms.map((arm) => arm.extend({ operation: z.literal(operation) }));
}

/**
 * A route with no structured form. Its answer is its text alone: it sends no
 * `structuredContent`, so a client reads the text (a client that shows
 * `structuredContent` in place of the text, as Claude Code does, would show
 * a stub instead of the source). A tool with an output schema must send
 * structured content on every success (MCP), so a compact tool that serves
 * such a route declares no output schema (`compactSchema`).
 */
const UNSTRUCTURED = null;
type Arm = z.ZodObject | typeof UNSTRUCTURED;

const compactSchemas = new WeakSet<z.ZodObject>();

/**
 * The compact contract of `arms`: undefined when one served route has no
 * structured form, since then not every success can carry structured content.
 */
function compactSchema(arms: readonly Arm[]) {
  const structured: z.ZodObject[] = [];
  for (const arm of arms) {
    if (arm === UNSTRUCTURED) return undefined;
    structured.push(arm);
  }
  const schema = answerEnvelope(
    structured.length === 0 ? z.never() : z.union(structured),
  );
  compactSchemas.add(schema);
  return schema;
}

/**
 * A definition's `outputSchema` field for a compact contract: absent when the
 * tool serves a route with no structured form (`compactSchema`).
 */
export function outputSchemaField(schema: z.ZodObject | undefined): {
  readonly outputSchema?: z.ZodObject;
} {
  return schema === undefined ? {} : { outputSchema: schema };
}

/** Only the contracts built for compact routes may be rebuilt by narrowing. */
export function isCompactOutputSchema(schema: z.ZodObject): boolean {
  return compactSchemas.has(schema);
}

export function compactSearchOutputSchema(actions: readonly string[]) {
  return compactSchema(
    actions.flatMap((action) => {
      if (action === 'search_object')
        return operationArms(action, SearchObjectSchema.shape.answer.options);
      if (action === 'where_used')
        return operationArms(action, WhereUsedSchema.shape.answer.options);
      return [UNSTRUCTURED];
    }),
  );
}

/** Parts that dispatch to the whole-object source readings. */
const SOURCE_PARTS = ['source', 'metadata', 'size'] as const;
type SourcePartName = (typeof SOURCE_PARTS)[number];

export function structuredGetRoute(member: string | undefined, part: string) {
  return (
    part === 'node_structure' ||
    (part === 'enhancements' && isEnhancementHost(member)) ||
    (member === 'PACKAGE' && part === 'contents') ||
    ((member === 'TABLE' || member === 'CLASS') &&
      SOURCE_PARTS.some((sourcePart) => sourcePart === part))
  );
}

/** Address/run parts dispatch independently of the optional object_type. */
export function getOperation(member: string | undefined, part: string) {
  switch (part) {
    case 'node_structure':
    case 'object_structure':
    case 'virtual_folders':
    case 'activation_status':
    case 'activation_results':
      return part;
    default:
      return member === undefined ? part : member + '.' + part;
  }
}

export function compactGetOutputSchema(
  members: readonly CompactObjectType[],
  mainPrograms: readonly CompactObjectType[],
  draftTypes: readonly CompactObjectType[],
  codes: readonly string[],
  unnamed: boolean,
) {
  return compactSchema(
    getArms(members, mainPrograms, draftTypes, codes, unnamed, true),
  );
}

/**
 * HandlerRead's answer (T16): the reads of `members`, the outline and
 * elements of `partialCodes`, the history parts where `history`, and the
 * repository tree of an object by one of `codes`.
 */
export function compactReadOutputSchema(
  members: readonly CompactObjectType[],
  mainPrograms: readonly CompactObjectType[],
  draftTypes: readonly CompactObjectType[],
  codes: readonly string[],
  partialCodes: readonly AdtTypeCode[],
  history: boolean,
) {
  return compactSchema([
    ...getArms(members, mainPrograms, draftTypes, codes, false, false),
    ...partialArms(partialCodes),
    ...(history ? [UNSTRUCTURED] : []),
  ]);
}

/** The arms of a read of `members` (`nodes`: the node_structure part's beside the object tree's). */
function getArms(
  members: readonly CompactObjectType[],
  mainPrograms: readonly CompactObjectType[],
  draftTypes: readonly CompactObjectType[],
  codes: readonly string[],
  unnamed: boolean,
  nodes: boolean,
): Arm[] {
  const arms: Arm[] = [];
  for (const member of members) {
    if (member === 'TABLE' || member === 'CLASS') {
      const schema = member === 'TABLE' ? GetTableSchema : GetClassSchema;
      const [source, metadata, size, error] = schema.shape.answer.options;
      const byPart = { source, metadata, size } satisfies Record<
        SourcePartName,
        z.ZodObject
      >;
      for (const part of SOURCE_PARTS)
        arms.push(
          ...operationArms(getOperation(member, part), [byPart[part], error]),
        );
    } else {
      if (!isSourceless(member)) arms.push(UNSTRUCTURED);
      if (COMPACT_METADATA_MEMBERS.some((type) => type === member))
        arms.push(UNSTRUCTURED);
      if (COMPACT_SIZE_MEMBERS.some((type) => type === member))
        arms.push(UNSTRUCTURED);
    }
    if (member === 'PACKAGE')
      arms.push(
        ...operationArms(
          getOperation(member, 'contents'),
          PackageContentsSchema.shape.answer.options,
        ),
      );
    if (isEnhancementHost(member)) {
      const operation = getOperation(member, 'enhancements');
      arms.push(
        ...operationArms(operation, [
          TerseTextArm,
          RawResponsesArm.extend({ detail: z.literal('raw') }),
          ErrorArm,
        ]),
        UNSTRUCTURED,
      );
    }
    if (member === 'SERVICE_BINDING') arms.push(UNSTRUCTURED);
    if (member === 'TRANSPORT') arms.push(UNSTRUCTURED);
    if (member === 'TABLE' || member === 'STRUCTURE') arms.push(UNSTRUCTURED);
    // An Adobe form's layout and schema: the file in the text.
    if (COMPACT_FORM_FILE_MEMBERS.some((type) => type === member))
      arms.push(UNSTRUCTURED, UNSTRUCTURED);
    if (mainPrograms.includes(member)) arms.push(UNSTRUCTURED);
    if (draftTypes.includes(member)) arms.push(UNSTRUCTURED);
  }
  if (members.some(isEnhancementHost)) {
    arms.push(
      ...operationArms('enhancements', [
        TerseTextArm,
        RawResponsesArm.extend({ detail: z.literal('raw') }),
        ErrorArm,
      ]),
      UNSTRUCTURED,
    );
  }
  if (codes.length > 0 && !nodes) arms.push(UNSTRUCTURED);
  if (codes.length > 0 && nodes) {
    const [listing, raw, error, terse, medium] =
      NodeStructureSchema.shape.answer.options;
    const data = listing.shape.data;
    arms.push(
      ...operationArms('node_structure', [
        listing.extend({
          data: data.extend({
            parent: data.shape.parent.extend({ object_type: z.enum(codes) }),
          }),
        }),
        raw,
        error,
        terse,
        medium,
      ]),
    );
    arms.push(UNSTRUCTURED);
  }
  // virtual_folders, activation_status, activation_results
  if (unnamed) arms.push(UNSTRUCTURED);
  return arms;
}

export function compactPartialOutputSchema(codes: readonly AdtTypeCode[]) {
  return compactSchema(partialArms(codes));
}

/** The arms of an outline or elements read of an object of one of `codes`. */
function partialArms(codes: readonly AdtTypeCode[]): z.ZodObject[] {
  const arms: z.ZodObject[] = [];
  const [targets, targetError, terse] =
    GetSourcePartSchema.shape.answer.options;
  if (codes.length > 0) {
    const data = targets.shape.data;
    arms.push(
      ...operationArms('targets', [
        targets.extend({
          data: data.extend({
            object: data.shape.object.extend({ object_type: z.enum(codes) }),
          }),
        }),
        targetError,
        terse,
      ]),
    );
  }
  // A unit by name (`read`) answers as GetSourcePart answers one part, a
  // program's main source as GetProgramMain; a list as its List tool.
  const [unit, , unitTerse] = GetSourcePartSchema.shape.answer.options;
  const [main] = GetProgramMainSchema.shape.answer.options;
  arms.push(...operationArms('read', [unit, main, unitTerse, ErrorArm]));
  const lists = [
    ListClassMethodsSchema,
    ListProgramEventsSchema,
    ListProgramFormsSchema,
  ].map((schema) => schema.shape.answer.options[0]);
  arms.push(...operationArms('list', [...lists, ErrorArm]));
  const outlineCodes = codes.filter((code) => code !== 'FUGR/FF');
  if (outlineCodes.length > 0) {
    const [, , , kinds, parts, index, error] =
      GetObjectOutlineSchema.shape.answer.options;
    for (const [operation, arm] of Object.entries({ kinds, parts, index })) {
      const data = arm.shape.data;
      arms.push(
        ...operationArms(operation, [
          arm.extend({
            data: data.extend({
              object: data.shape.object.extend({
                object_type: z.enum(outlineCodes),
              }),
            }),
          }),
          error,
        ]),
      );
    }
  }
  return arms;
}
/**
 * Tag the underlying answer at dispatch. A route with no structured form
 * answers its text alone — no `structuredContent`, never a stub in its
 * place — so a client reads the text; a failure keeps its own.
 */
export function compactAnswer(
  result: ToolResultLike,
  operation: string,
  structured: boolean,
): ToolResultLike {
  if (!structured) {
    if (result.isError) return result;
    const { structuredContent: _none, ...text } = result;
    return text;
  }
  const answer = result.structuredContent?.answer;
  if (answer === undefined || !isJsonObject(answer)) {
    if (result.isError) return result;
    throw new Error(
      'Missing structured answer for compact operation ' + operation,
    );
  }
  return {
    ...result,
    structuredContent: {
      ...result.structuredContent,
      answer: { ...answer, operation },
    },
  };
}

/** The dispatch arguments represented by a compact intrinsic schema.
 * Used at registration to add only the acknowledgments its remaining routes can return.
 * A host's unrelated schema (even on a compact name) is not a compact operation union.
 */
export function compactDispatches(
  tool: string,
  schema: z.ZodObject,
): ToolArgs[] | undefined {
  if (tool !== 'HandlerRead' && tool !== 'HandlerSearch') return undefined;
  const typed: z.ZodObject<Record<string, z.ZodType>> = schema;
  const answer = typed.shape.answer;
  if (!(answer instanceof z.ZodUnion)) return undefined;
  const operations = new Set<string>();
  for (const arm of answer.options) {
    if (!(arm instanceof z.ZodObject)) return undefined;
    const typedArm: z.ZodObject<Record<string, z.ZodType>> = arm;
    const operation = typedArm.shape.operation;
    if (!(operation instanceof z.ZodLiteral)) return undefined;
    for (const value of operation.values) {
      if (typeof value !== 'string') return undefined;
      operations.add(value);
    }
  }
  return [...operations].map((operation) => {
    if (tool === 'HandlerSearch') return { action: operation };
    const [memberOrPart, part] = operation.split('.');
    return part === undefined
      ? { part: memberOrPart }
      : { object_type: memberOrPart, part };
  });
}
