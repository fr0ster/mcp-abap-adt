import assert from 'node:assert/strict';
import { type Tool, ToolSchema } from '@modelcontextprotocol/sdk/types.js';
import type * as z from 'zod';
import type { McpResult } from '../../../lib/answer';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { type JsonValue, jsonOrText, jsonValueOf } from '../../../lib/json';
import { outputJsonSchema } from '../../../lib/structuredAnswers';

const provider = import('@modelcontextprotocol/sdk/validation/ajv').then(
  ({ AjvJsonSchemaValidator }) => new AjvJsonSchemaValidator(),
);
type Provider = Awaited<typeof provider>;
type JsonSchemaType = Parameters<Provider['getValidator']>[0];
const compiled = new Map<z.ZodObject, ReturnType<Provider['getValidator']>>();

/**
 * The `format` keywords of a published schema, by path. A strict JSON Schema
 * validator refuses a format it does not know, so a published schema uses
 * standard keywords only. A data property that happens to be named `format`
 * (a key under `properties`) is not a keyword.
 */
function formatKeywords(node: JsonValue, path: string, found: string[]) {
  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      formatKeywords(item, `${path}/${index}`, found);
    });
    return;
  }
  if (node === null || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'format' && !path.endsWith('/properties'))
      found.push(`${path}/format`);
    formatKeywords(value, `${path}/${key}`, found);
  }
}

async function jsonValidator(schema: z.ZodObject) {
  const existing = compiled.get(schema);
  if (existing !== undefined) return existing;
  const published = jsonValueOf(outputJsonSchema(schema));
  assert.ok(published !== undefined, 'The published schema is JSON');
  const formats: string[] = [];
  formatKeywords(published, '', formats);
  assert.deepEqual(formats, [], 'The published schema has no format keyword');
  // Zod and the SDK model different JSON Schema drafts; the conversion emits draft-7.
  const listed = ToolSchema.parse({
    name: 'Listing',
    inputSchema: { type: 'object' },
    outputSchema: published,
  });
  assert.ok(listed.outputSchema);
  const validate = (await provider).getValidator<object>(
    listed.outputSchema as JsonSchemaType,
  );
  compiled.set(schema, validate);
  return validate;
}

/** Validate the actual handler result, alongside the existing legacy golden. */
export async function checkedAnswer<S extends z.ZodObject>(
  schema: S,
  result: Pick<McpResult, 'structuredContent'>,
): Promise<z.output<S>> {
  const checked = schema.safeParse(result.structuredContent);
  assert.ok(checked.success, checked.error?.message);
  const validate = await jsonValidator(schema);
  const json = validate(result.structuredContent);
  assert.ok(json.valid, json.errorMessage);
  return checked.data;
}

/** Validate a result against the schema that tools/list actually published. */
export async function checkedPublishedAnswer(
  tool: Tool,
  result: Pick<McpResult, 'structuredContent'>,
): Promise<void> {
  assert.ok(tool.outputSchema);
  const validate = (await provider).getValidator<object>(
    tool.outputSchema as JsonSchemaType,
  );
  const checked = validate(result.structuredContent);
  assert.ok(checked.valid, checked.errorMessage);
}

export function checkedHandler<A>(
  schema: z.ZodObject,
  handler: (context: HandlerContext, args: A) => Promise<McpResult>,
) {
  return async (context: HandlerContext, args: A) => {
    const result = await handler(context, args);
    await checkedAnswer(schema, result);
    return result;
  };
}

export async function rejectsAnswer(schema: z.ZodObject, value: object) {
  assert.equal(schema.safeParse(value).success, false);
  const validate = await jsonValidator(schema);
  assert.equal(validate(value).valid, false);
}

/**
 * At `detail: terse` a structured answer is the terse text, exactly as the
 * text content carries it, and nothing more (`TerseTextArm`); `operation`
 * beside it on a compact route. Answers the text.
 */
export function assertTerseText(
  result: Pick<McpResult, 'structuredContent'> & {
    content?: readonly { text?: string }[];
  },
  operation?: string,
): string {
  const text = (result.content ?? []).map((part) => part.text ?? '').join('\n');
  assert.deepEqual(result.structuredContent, {
    answer: {
      kind: 'answer',
      detail: 'terse',
      data: { text },
      ...(operation === undefined ? {} : { operation }),
    },
  });
  return text;
}

/**
 * At `detail: medium` a structured answer is the medium text's answer as
 * the text content carries it — its JSON value, else its text — and
 * nothing more (`MediumTextArm`); `operation` beside it on a compact route.
 * Answers that value.
 */
export function assertMediumText(
  result: Pick<McpResult, 'structuredContent'> & {
    content?: readonly { text?: string }[];
  },
  operation?: string,
): JsonValue {
  const text = (result.content ?? []).map((part) => part.text ?? '').join('\n');
  const data = jsonOrText(text);
  assert.deepEqual(result.structuredContent, {
    answer: {
      kind: 'answer',
      detail: 'medium',
      data,
      ...(operation === undefined ? {} : { operation }),
    },
  });
  return data;
}

/** A typed answer arm: any arm but `medium`'s, whose data is the text's JSON. */
export function typedArm<A extends object>(
  answer: A,
): answer is Exclude<A, { detail: 'medium' }> {
  return !('detail' in answer && answer.detail === 'medium');
}
