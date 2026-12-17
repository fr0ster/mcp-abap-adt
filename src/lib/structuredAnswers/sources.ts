import type { AdtTypeCode } from '@mcp-abap-adt/interfaces-adt';
import * as z from 'zod';
import { READ_VERSIONS } from '../handlers/readVersion';
import {
  lineCountOf,
  type SourceCut,
  withLfLineEnds,
} from '../handlers/sourceRange';
import type { sizeOf } from '../handlers/sourceSize';
import type { AnswerObject } from '../json';
import {
  failedAnswer,
  typedLocatedFailurePayload,
} from '../sourceParts/answers';
import { SOURCE_PART_TYPES } from '../sourceParts/schema';
import { sourceHash } from '../sourceParts/sourceHash';
import type {
  AnalyzerRefusal,
  SapAnswer,
  SourceObject,
} from '../sourceParts/types';
import { packageRefNameOf } from '../strategies/metadataFields';
import { type ErrorTarget, itemError, structuredFailure } from './failure';
import { identity, listingStructure } from './listings';
import {
  answerArm,
  answerEnvelope,
  Count,
  ErrorArm,
  ItemError,
  Line,
  MediumTextArm,
  ObjectRecord,
  SourcePart,
  TerseTextArm,
} from './schemas';

const CLASS_TYPE = 'CLAS/OC' satisfies AdtTypeCode;
const TABLE_TYPE = 'TABL/DT' satisfies AdtTypeCode;
const GROUP_TYPE = 'FUGR/F' satisfies AdtTypeCode;
type SourceReadType = typeof CLASS_TYPE | typeof TABLE_TYPE;
export const Version = z.enum(READ_VERSIONS);
export const Hash = SourcePart.shape.source_hash.unwrap();
export const FullAddressSchema = z.object({
  type: z.string(),
  name: z.string(),
  include: z.string(),
  scope: z.array(z.string()),
  side: z.enum(['definition', 'implementation']),
  occurrence: Line.optional(),
});
export const SharesSchema = z.enum(['none', 'line', 'statement']);
const RelativeRange = {
  start_line: Line.optional(),
  end_line: Line.optional(),
};
function readSchema<H extends z.ZodRawShape>(fields: H) {
  const head = { ...fields, version: Version };
  return answerEnvelope(
    z.union([
      answerArm(
        z.strictObject({
          ...head,
          part: z.literal('source'),
          source_part: SourcePart,
          line_count: Count,
          ...RelativeRange,
        }),
      ),
      answerArm(
        z.strictObject({
          ...head,
          part: z.literal('metadata'),
          metadata: z.string(),
        }),
      ),
      answerArm(
        z.strictObject({
          ...head,
          part: z.literal('size'),
          include: z.string(),
          bytes: Count,
          lines: Count,
          source_hash: Hash,
          etag: z.string().optional(),
        }),
      ),
      ErrorArm,
    ]),
  );
}
export const GetClassSchema = readSchema({
  object: ObjectRecord.extend({ object_type: z.literal(CLASS_TYPE) }),
  class_name: z.string(),
});
export const GetTableSchema = readSchema({
  object: ObjectRecord.extend({ object_type: z.literal(TABLE_TYPE) }),
  table_name: z.string(),
});

export function sourceReadProjection(
  type: SourceReadType,
  name: string,
  version: z.infer<typeof Version>,
  include: string,
) {
  const head = (owner?: string) => ({
    object: { ...identity(type, name, owner), parent: null, role: 'result' },
    version,
    ...(type === CLASS_TYPE ? { class_name: name } : { table_name: name }),
  });
  const structure = (data: AnswerObject) =>
    listingStructure({ answer: { kind: 'answer', data } });
  return {
    source: (raw: string, cut: SourceCut | undefined) => {
      const count = lineCountOf(raw);
      return structure({
        ...head(),
        part: 'source',
        line_count: count,
        source_part: {
          include,
          // LF line ends answered; the hash is of SAP's text.
          text: cut?.text ?? withLfLineEnds(raw),
          source_hash: sourceHash(raw),
          first_line: cut?.start_line ?? (count === 0 ? null : 1),
          last_line: cut?.end_line ?? (count === 0 ? null : count),
        },
        ...(cut === undefined
          ? {}
          : { start_line: cut.start_line, end_line: cut.end_line }),
      });
    },
    metadata: (raw: string) =>
      structure({
        ...head(packageRefNameOf(raw)),
        part: 'metadata',
        metadata: raw,
      }),
    size: (size: ReturnType<typeof sizeOf>) =>
      structure({
        ...head(),
        part: 'size',
        include,
        ...size,
      }),
  };
}

export function sourceObjectRecord(
  object: SourceObject,
): z.infer<typeof ObjectRecord> {
  return {
    ...identity(object.type, object.name),
    parent:
      object.type === 'FUGR/FF' ? identity(GROUP_TYPE, object.group) : null,
    role: 'result',
  };
}

export function locatedError(
  failed: AnalyzerRefusal | SapAnswer,
  target: ErrorTarget,
  context: AnswerObject = {},
) {
  return itemError(
    { ...typedLocatedFailurePayload(failed), ...context },
    target,
  );
}

export function structuredLocatedFailure(
  failed: AnalyzerRefusal | SapAnswer,
  target: ErrorTarget,
) {
  const error = locatedError(failed, target);
  return structuredFailure(failedAnswer(failed), error);
}

export const LocatedSourcePart = SourcePart.extend({
  kind: z.literal('part'),
  address: FullAddressSchema,
  shares: SharesSchema,
  line_count: Count,
  etag: z.string().optional(),
  ...RelativeRange,
  header: z.string().optional(),
  target_index: Count,
});
const GapFields = {
  kind: z.literal('gap'),
  include: z.string(),
  line: Line,
  name: z.string(),
};
/** One piece of an expanded handler: lines of one source, or an `INCLUDE` not followed. */
export const ExpandedSegment = z.union([
  z.object({
    kind: z.literal('source'),
    include: z.string(),
    first_line: Line,
    last_line: Line,
    text: z.string(),
    etag: z.string().optional(),
  }),
  z.object({ ...GapFields, reason: z.literal('sap'), error: ItemError }),
  z.object({ ...GapFields, reason: z.literal('not_resolvable') }),
]);
/** A handler that crosses `INCLUDE`, read as ABAP assembles it. */
export const ExpandedSourcePart = z.object({
  kind: z.literal('expanded'),
  target_index: Count,
  address: FullAddressSchema,
  header: z.string(),
  complete: z.boolean(),
  segments: z.array(ExpandedSegment),
});
export const GetSourcePartSchema = answerEnvelope(
  z.union([
    answerArm(
      z.object({
        object: ObjectRecord.extend({ object_type: z.enum(SOURCE_PART_TYPES) }),
        version: Version,
        function_group: z.string().optional(),
        parts: z.array(
          z.discriminatedUnion('kind', [LocatedSourcePart, ExpandedSourcePart]),
        ),
        errors: z.array(ItemError),
      }),
    ),
    ErrorArm,
    TerseTextArm,
    MediumTextArm,
  ]),
);
