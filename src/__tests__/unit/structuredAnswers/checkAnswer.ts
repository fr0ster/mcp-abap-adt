import assert from 'node:assert/strict';
import { ToolSchema } from '@modelcontextprotocol/sdk/types.js';
import type * as z from 'zod';
import type { McpResult } from '../../../lib/answer';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { outputJsonSchema } from '../../../lib/structuredAnswers';

const provider = import('@modelcontextprotocol/sdk/validation/ajv').then(
  ({ AjvJsonSchemaValidator }) => new AjvJsonSchemaValidator(),
);
type Provider = Awaited<typeof provider>;
type JsonSchemaType = Parameters<Provider['getValidator']>[0];
const compiled = new Map<z.ZodObject, ReturnType<Provider['getValidator']>>();
async function jsonValidator(schema: z.ZodObject) {
  const existing = compiled.get(schema);
  if (existing !== undefined) return existing;
  // Zod and the SDK model different JSON Schema drafts; the conversion emits draft-7.
  const listed = ToolSchema.parse({
    name: 'Listing',
    inputSchema: { type: 'object' },
    outputSchema: outputJsonSchema(schema),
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
