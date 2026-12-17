import * as z from 'zod';

export const Code = z.string().min(1);
export const Name = z.string().min(1);
export const Count = z.number().int().nonnegative();
export const Line = z.number().int().positive();

/** Lowercase hexadecimal digits only, checked character by character. */
function isLowerHex(text: string): boolean {
  for (const character of text) {
    const digit = character >= '0' && character <= '9';
    const letter = character >= 'a' && character <= 'f';
    if (!digit && !letter) return false;
  }
  return true;
}

/**
 * A SHA-256 in lowercase hex. Published with standard keywords only
 * (length and pattern): a nonstandard `format` makes a strict JSON Schema
 * validator refuse the whole schema.
 */
export const Sha256 = z
  .string()
  .length(64)
  .refine(isLowerHex, { message: 'a lowercase hexadecimal SHA-256' })
  .meta({ pattern: '^[0-9a-f]{64}$' });
export const Detail = z.enum(['terse', 'medium', 'full', 'raw']);
export type Code = z.infer<typeof Code>;
export type Name = z.infer<typeof Name>;
export type Count = z.infer<typeof Count>;
export type Line = z.infer<typeof Line>;
export type Detail = z.infer<typeof Detail>;
export const IdentityFields = {
  object_type: Code.nullable().describe(
    'ADT object type, null when not resolved.',
  ),
  object_name: Name.nullable().describe('Object name, null when not resolved.'),
  package: Name.nullable().describe('Containing package, null when not known.'),
  uri: z.string().optional(),
  tech_name: z.string().optional(),
};
export const Parent = z.object(IdentityFields);
export type Parent = z.infer<typeof Parent>;
export const RecordFields = {
  ...IdentityFields,
  parent: Parent.nullable(),
  role: z.enum(['result', 'container']),
};
export const ObjectRecord = z.object(RecordFields);
export type ObjectRecord = z.infer<typeof ObjectRecord>;
export const ItemError = z.object({
  object_type: Code.nullable(),
  object_name: Name.nullable(),
  code: Code,
  message: z.string(),
  parent: Parent.optional(),
  target_index: Count.optional(),
  details: z.record(z.string(), z.json()).optional(),
});
export type ItemError = z.infer<typeof ItemError>;
export const SourcePart = z.object({
  include: z.string(),
  first_line: Line.nullable().describe('Inclusive first line in the include.'),
  last_line: Line.nullable().describe('Inclusive last line in the include.'),
  source_hash: Sha256.nullable().describe(
    'SHA-256 of the entire include as received.',
  ),
  text: z.string(),
});
export type SourcePart = z.infer<typeof SourcePart>;
/** What `by_type` and `untyped` count for one group of result records. */
export const ObjectCounts = z.object({
  objects: Count.describe(
    'Distinct objects among these result records, told apart by their uri; an object whose records carry several types is counted under the first.',
  ),
  usage_rows: Count.describe('These result records.'),
  unidentified: Count.describe(
    'These result records without a uri, not counted in objects.',
  ),
});
export type ObjectCounts = z.infer<typeof ObjectCounts>;
export const Totals = z.object({
  items: Count.describe(
    'Emitted result records, including repeated occurrences.',
  ),
  containers: Count.describe('Emitted container records.'),
  references_sap: Count.optional().describe('Reported reference count.'),
  references_returned: Count.optional().describe(
    'Selected references before snippet expansion.',
  ),
  usage_rows: Count.optional().describe(
    'Emitted result records: for where-used, one per usage row.',
  ),
  objects: Count.optional().describe(
    'Distinct objects among the result records, told apart by their uri; a record without a uri is not counted here.',
  ),
  unidentified: Count.optional().describe(
    'Result records without a uri: counted here, never in objects.',
  ),
  by_type: z
    .record(Code, ObjectCounts)
    .optional()
    .describe(
      'The result records by their ADT object type (object_type): distinct objects, records and records without a uri of each type.',
    ),
  untyped: ObjectCounts.optional().describe(
    'The same counts for the result records whose object_type is null; absent when there is none.',
  ),
  snippets_absent: Count.optional().describe(
    'Requested references without a snippet.',
  ),
  not_loaded: Count.optional().describe('Unloaded nodes, not objects.'),
  elements: Count.optional().describe(
    'Selected outline elements before paging.',
  ),
});
export type Totals = z.infer<typeof Totals>;
export const Listing = z.object({
  items: z.array(ObjectRecord),
  totals: Totals,
  errors: z.array(ItemError),
});
export type Listing = z.infer<typeof Listing>;
export const WireResponse = z.object({
  status: z.number().int(),
  body: z.string(),
});
export type WireResponse = z.infer<typeof WireResponse>;

export const ErrorArm = z.object({
  kind: z.literal('error'),
  errors: z.array(ItemError).min(1),
});
export type ErrorArm = z.infer<typeof ErrorArm>;
export const RawDocumentArm = z.object({
  kind: z.literal('raw'),
  data: z.object({ document: z.string() }),
});
export const RawResponsesArm = z.object({
  kind: z.literal('raw'),
  data: z.object({ responses: z.array(WireResponse) }),
});
export type RawDocumentArm = z.infer<typeof RawDocumentArm>;
export type RawResponsesArm = z.infer<typeof RawResponsesArm>;
/**
 * The answer at `detail: terse`, every tool's: the terse text exactly as the
 * text content carries it — the same information, nothing more. `detail`
 * selects the shape of the answer, and the structured channel follows it
 * like the text does.
 */
export const TerseTextArm = z.object({
  kind: z.literal('answer'),
  detail: z.literal('terse'),
  data: z.object({
    text: z
      .string()
      .describe(
        'The terse answer exactly as the text content carries it: a list as tab-separated rows under its # lines.',
      ),
  }),
});
export type TerseTextArm = z.infer<typeof TerseTextArm>;
/**
 * The answer at `detail: medium`, every tool's: what the text content
 * carries at that level, as it carries it — its JSON value, or its text
 * where it is not JSON. The structured channel follows `detail` like the
 * text does, and a client that shows `structuredContent` in place of the
 * text (Claude Code) gets the answer a client reading the text gets, never
 * more.
 */
export const MediumTextArm = z.object({
  kind: z.literal('answer'),
  detail: z.literal('medium'),
  data: z
    .json()
    .describe(
      'The medium answer exactly as the text content carries it: its JSON value, or its text when it is not JSON.',
    ),
});
export type MediumTextArm = z.infer<typeof MediumTextArm>;
export function answerArm<S extends z.ZodObject>(data: S) {
  return z.object({ kind: z.literal('answer'), data });
}
export function answerEnvelope<S extends z.ZodType>(answer: S) {
  return z.object({ answer });
}
export const BackgroundStartedArm = z.object({
  kind: z.literal('background_started'),
  data: z.object({
    run_handle: z.string(),
    state: z.literal('running'),
    tool: z.string(),
    object: z.string(),
    started_at: z.string(),
    message: z.string(),
  }),
});
export const EnvelopeRecordedArm = z.object({
  kind: z.literal('envelope_recorded'),
  data: z.object({ envelope_handle: z.string(), number: Count }),
});
export const BatchRecordedArm = z.object({
  kind: z.literal('batch_recorded'),
  data: z.strictObject({}),
});

export type BackgroundStartedArm = z.infer<typeof BackgroundStartedArm>;
export type EnvelopeRecordedArm = z.infer<typeof EnvelopeRecordedArm>;
export type BatchRecordedArm = z.infer<typeof BatchRecordedArm>;

/** The intrinsic contract plus the acknowledgments that a registration can return. */
export function withAcknowledgments(
  schema: z.ZodObject,
  arms: z.ZodObject[],
): z.ZodObject {
  if (arms.length === 0) return schema;
  // Acknowledgments have the same root as the synchronous envelope.
  const typed: z.ZodObject<Record<string, z.ZodType>> = schema;
  const answer = typed.shape.answer;
  if (answer === undefined)
    throw new Error('Deferred structured answers require an answer envelope');
  return schema.extend({ answer: z.union([answer, ...arms]) });
}

/** Output-side draft-7 conversion, matching the SDK's Zod 4 listing. */
export function outputJsonSchema(schema: z.ZodObject) {
  return z.toJSONSchema(schema, { target: 'draft-7', io: 'output' });
}
