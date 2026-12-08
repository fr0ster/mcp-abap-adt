import type { McpResult } from '../answer';
import { type AnswerContext, answer } from '../answer';
import type { JsonObject } from '../json';
import { type ErrorTarget, withStructuredFailure } from './failure';

/** Both projections operate on the same typed reading, never on serialized text. */
export function projectedAnswer<T>(
  reading: T,
  legacy: (reading: T) => McpResult,
  structure: (reading: T) => JsonObject,
): McpResult {
  const structuredContent = structure(reading);
  const result = legacy(reading);
  return result.isError
    ? withStructuredFailure(result)
    : { ...result, structuredContent };
}

/** The ordinary response adapter, with an opt-in projection of its successful value. */
export async function answerWithStructure<T, R>(
  context: AnswerContext,
  call: Parameters<typeof answer<T, R>>[1],
  legacy: (value: T) => R,
  structure: (value: T) => JsonObject,
  target?: ErrorTarget,
): Promise<McpResult> {
  let structuredContent: JsonObject | undefined;
  const result = await answer(context, call, (value) => {
    const structured = structure(value);
    const projected = legacy(value);
    if (projected !== undefined) structuredContent = structured;
    return projected;
  });
  return result.isError
    ? withStructuredFailure(result, target)
    : structuredContent === undefined
      ? result
      : { ...result, structuredContent };
}
