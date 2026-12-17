import type { McpResult } from '../answer';
import { type AnswerContext, answer, answerPayload } from '../answer';
import type { DetailLevel } from '../detail/levels';
import type { JsonObject } from '../json';
import { type ErrorTarget, withStructuredFailure } from './failure';

/**
 * The structured projection of a tool that takes `detail`: the level asked
 * for, and the typed projection of its reading. The structured channel
 * follows `detail` like the text does, decided in one place
 * ({@link structuredAt}) from the same reading the text is rendered from:
 * at `terse` and `medium` it carries the text's answer — exactly what the
 * text carries, never a typed record beside it, never a second, larger
 * copy; the typed projection only at `full` (the whole reading) and `raw`.
 */
export interface LeveledStructure<T> {
  readonly level: DetailLevel;
  readonly typed: (reading: T, level: TypedLevel) => JsonObject;
}

/** The levels a typed projection answers: `terse` and `medium` answer their text. */
export type TypedLevel = Exclude<DetailLevel, 'terse' | 'medium'>;

/** A tool's structured projection at the level `detail` asked for. */
export function structureAt<T>(
  level: DetailLevel,
  typed: (reading: T, level: TypedLevel) => JsonObject,
): LeveledStructure<T> {
  return { level, typed };
}

/**
 * The structure of a tool that takes no `detail` and always answers its
 * terse text: its structured content is that text (`TerseTextArm`).
 */
export const TERSE_TEXT = 'terse-text';

/**
 * The projection a structured tool gives: a plain projection for a tool
 * that takes no `detail`, a {@link LeveledStructure} for one that does, or
 * {@link TERSE_TEXT} for one that always answers its terse text.
 */
export type Structure<T> =
  | ((reading: T) => JsonObject)
  | LeveledStructure<T>
  | typeof TERSE_TEXT;

/** The terse answer's text: its content parts, one after another. */
function textOf(result: McpResult): string {
  return result.content.map((part) => part.text).join('\n');
}

/**
 * The structured content at `detail: terse` (`TerseTextArm`): the terse
 * text exactly as the text content carries it — the same information,
 * nothing more.
 */
export function terseStructure(result: McpResult): JsonObject {
  return {
    answer: { kind: 'answer', detail: 'terse', data: { text: textOf(result) } },
  };
}

/**
 * The structured content at `detail: medium` (`MediumTextArm`): the medium
 * text's answer as the text content carries it — its JSON value, or its
 * text where it is not JSON.
 */
export function mediumStructure(result: McpResult): JsonObject {
  return {
    answer: { kind: 'answer', detail: 'medium', data: answerPayload(result) },
  };
}

/**
 * The one place the structured channel follows `detail`: the projection of
 * `reading` once its text answer is known — at `terse` and `medium` that
 * text's answer; at `full` and `raw`, or for a tool without `detail`, the
 * typed projection, read now (before the text, as it always was).
 */
function structuredAt<T>(
  structure: Structure<T>,
  reading: T,
): (result: McpResult) => JsonObject {
  if (typeof structure === 'function') {
    const projected = structure(reading);
    return () => projected;
  }
  if (structure === TERSE_TEXT) return terseStructure;
  const level = structure.level;
  if (level === 'terse') return terseStructure;
  if (level === 'medium') return mediumStructure;
  const projected = structure.typed(reading, level);
  return () => projected;
}

/** Both projections operate on the same typed reading, never on serialized text. */
export function projectedAnswer<T>(
  reading: T,
  legacy: (reading: T) => McpResult,
  structure: Structure<T>,
): McpResult {
  const structured = structuredAt(structure, reading);
  const result = legacy(reading);
  return result.isError
    ? withStructuredFailure(result)
    : { ...result, structuredContent: structured(result) };
}

/** The ordinary response adapter, with an opt-in projection of its successful value. */
export async function answerWithStructure<T, R>(
  context: AnswerContext,
  call: Parameters<typeof answer<T, R>>[1],
  legacy: (value: T) => R,
  structure: Structure<T>,
  target?: ErrorTarget,
): Promise<McpResult> {
  let structured: ((result: McpResult) => JsonObject) | undefined;
  const result = await answer(context, call, (value) => {
    const projection = structuredAt(structure, value);
    const projected = legacy(value);
    if (projected !== undefined) structured = projection;
    return projected;
  });
  return result.isError
    ? withStructuredFailure(result, target)
    : structured === undefined
      ? result
      : { ...result, structuredContent: structured(result) };
}
