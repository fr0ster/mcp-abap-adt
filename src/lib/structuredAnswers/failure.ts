import type { McpResult } from '../answer';
import { typedFailurePayload } from '../auth/answerFailure';
import type { AnswerObject, JsonObject } from '../json';
import {
  isAnswerList,
  isAnswerObject,
  isJsonObject,
  jsonValueOf,
} from '../json';
import type { ItemError } from './schemas';

export type ErrorTarget = Pick<
  ItemError,
  'object_type' | 'object_name' | 'parent' | 'target_index'
>;

function codeOf(payload: AnswerObject): string {
  if (typeof payload.code === 'string' && payload.code.length > 0)
    return payload.code;
  // The original error strategy may name a T100 key or an ADT message code.
  if (isAnswerList(payload.messages)) {
    for (const message of payload.messages) {
      if (
        !isAnswerObject(message) ||
        (message.type !== 'E' && message.type !== 'A')
      )
        continue;
      if (typeof message.code === 'string' && message.code.length > 0)
        return message.code;
      const key = message.t100;
      if (
        isAnswerObject(key) &&
        typeof key.id === 'string' &&
        key.id !== '' &&
        typeof key.no === 'string' &&
        key.no !== ''
      )
        return key.id + '/' + key.no;
    }
  }
  if (typeof payload.adt_type === 'string' && payload.adt_type.length > 0)
    return payload.adt_type;
  if (typeof payload.error === 'string' && payload.error.length > 0)
    return payload.error;
  // Some utility reads refuse at the connection before an ADT analysis.
  if (typeof payload.origin === 'string' && payload.origin.length > 0)
    return payload.origin;
  return 'read_failed';
}

/** Build an error from the original safe failure payload, not rendered content. */
export function itemError(
  payload: AnswerObject,
  target: ErrorTarget = {
    object_type: null,
    object_name: null,
  },
): ItemError {
  const details = jsonValueOf(payload);
  const code = codeOf(payload);
  return {
    object_type: target.object_type,
    object_name: target.object_name,
    ...(target.parent === undefined ? {} : { parent: target.parent }),
    ...(target.target_index === undefined
      ? {}
      : { target_index: target.target_index }),
    code,
    message: typeof payload.message === 'string' ? payload.message : code,
    ...(details !== undefined && isJsonObject(details) ? { details } : {}),
  };
}

/** Whole-call failure, preserving the legacy content. */
export function structuredFailure(
  result: McpResult,
  first: ItemError,
  ...rest: ItemError[]
): McpResult {
  return structuredFailures(result, [first, ...rest]);
}

/** The array form also handles an assembled answer with many failed items. */
export function structuredFailures(
  result: McpResult,
  items: readonly ItemError[],
): McpResult {
  if (items.length === 0)
    throw new Error('A structured failure needs an error');
  const errors = items.map((error) => {
    const value = jsonValueOf(error);
    if (value === undefined) throw new Error('Invalid structured error');
    return value;
  });
  const structuredContent: JsonObject = { answer: { kind: 'error', errors } };
  return { ...result, isError: true, structuredContent };
}

/** Opt in to structured failure handling for a typed answer. */
export function withStructuredFailure(
  result: McpResult,
  target?: ErrorTarget,
): McpResult {
  if (!result.isError || result.structuredContent !== undefined) return result;
  const payload = typedFailurePayload(result);
  return structuredFailure(
    result,
    itemError(payload ?? { message: result.content[0]?.text ?? '' }, target),
  );
}
