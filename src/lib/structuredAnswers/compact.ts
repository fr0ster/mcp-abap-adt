import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import type { CompactObjectType } from '../compact/compactObjectTypes';
import {
  COMPACT_METADATA_MEMBERS,
  COMPACT_SIZE_MEMBERS,
  isEnhancementHost,
} from '../compact/readParts';
import { isSourceless } from '../compact/sourceless';
import type { ToolArgs } from '../handlers/interfaces';
import { isJsonObject } from '../json';
import type { ToolResultLike } from '../toolResult';
import { EnhancementTerseTextArm } from './enhancementBindings';
import {
  NodeStructureSchema,
  PackageContentsSchema,
  SearchObjectSchema,
  WhereUsedSchema,
} from './listings';
import { GetObjectOutlineSchema } from './outlines';
import { answerEnvelope, ErrorArm, RawResponsesArm } from './schemas';
import { GetClassSchema, GetSourcePartSchema, GetTableSchema } from './sources';

/** Each operation is the actual dispatch route, not the returned ADT type. */
function operationArms(operation: string, arms: readonly z.ZodObject[]) {
  return arms.map((arm) => arm.extend({ operation: z.literal(operation) }));
}

function unstructured(operation: string) {
  return z.strictObject({
    operation: z.literal(operation),
    kind: z.literal('unstructured'),
  });
}

const compactSchemas = new WeakSet<z.ZodObject>();

function compactSchema(arms: z.ZodObject[]) {
  const schema = answerEnvelope(arms.length === 0 ? z.never() : z.union(arms));
  compactSchemas.add(schema);
  return schema;
}

/** Only the contracts built for compact routes may be rebuilt by narrowing. */
export function isCompactOutputSchema(schema: z.ZodObject): boolean {
  return compactSchemas.has(schema);
}

export function compactSystemOutputSchema(actions: readonly string[]) {
  return compactSchema(
    actions.flatMap((action) => {
      if (action === 'search_object')
        return operationArms(action, SearchObjectSchema.shape.answer.options);
      if (action === 'where_used')
        return operationArms(action, WhereUsedSchema.shape.answer.options);
      return [unstructured(action)];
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
  const arms: z.ZodObject[] = [];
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
      if (!isSourceless(member))
        arms.push(unstructured(getOperation(member, 'source')));
      if (COMPACT_METADATA_MEMBERS.some((type) => type === member))
        arms.push(unstructured(getOperation(member, 'metadata')));
      if (COMPACT_SIZE_MEMBERS.some((type) => type === member))
        arms.push(unstructured(getOperation(member, 'size')));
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
          EnhancementTerseTextArm,
          RawResponsesArm.extend({ detail: z.literal('raw') }),
          ErrorArm,
        ]),
        unstructured(operation),
      );
    }
    if (member === 'SERVICE_BINDING')
      arms.push(unstructured(getOperation(member, 'urls')));
    if (mainPrograms.includes(member))
      arms.push(unstructured(getOperation(member, 'main_programs')));
    if (draftTypes.includes(member))
      arms.push(unstructured(getOperation(member, 'draft')));
  }
  if (members.some(isEnhancementHost)) {
    arms.push(
      ...operationArms('enhancements', [
        EnhancementTerseTextArm,
        RawResponsesArm.extend({ detail: z.literal('raw') }),
        ErrorArm,
      ]),
      unstructured('enhancements'),
    );
  }
  if (codes.length > 0) {
    const [listing, raw, error] = NodeStructureSchema.shape.answer.options;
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
      ]),
    );
    arms.push(unstructured('object_structure'));
  }
  if (unnamed) {
    for (const part of [
      'virtual_folders',
      'activation_status',
      'activation_results',
    ])
      arms.push(unstructured(part));
  }
  return compactSchema(arms);
}

export function compactPartialOutputSchema(codes: readonly AdtTypeCode[]) {
  const arms: z.ZodObject[] = [];
  const [targets, targetError] = GetSourcePartSchema.shape.answer.options;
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
      ]),
    );
  }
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
  return compactSchema(arms);
}
/** Tag the underlying answer at dispatch; out-of-stage successes have no data. */
export function compactAnswer(
  result: ToolResultLike,
  operation: string,
  structured: boolean,
): ToolResultLike {
  if (!structured) {
    if (result.isError) return result;
    return {
      ...result,
      structuredContent: { answer: { kind: 'unstructured', operation } },
    };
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
  if (tool !== 'HandlerGet' && tool !== 'HandlerSystem') return undefined;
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
    if (tool === 'HandlerSystem') return { action: operation };
    const [memberOrPart, part] = operation.split('.');
    return part === undefined
      ? { part: memberOrPart }
      : { object_type: memberOrPart, part };
  });
}
