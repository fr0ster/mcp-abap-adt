import type { McpResult } from '../answer';
import { type AnswerContext, answer } from '../answer';
import type { DetailLevel } from '../detail/levels';
import type { JsonObject } from '../json';
import { type ErrorTarget, withStructuredFailure } from './failure';

/**
 * The structured projection of a tool that takes `detail`: the level asked
 * for, and the typed projection of its reading. The structured channel
 * follows `detail` like the text does, decided in one place
 * ({@link structuredAt}): at `terse` it carries the terse text and nothing
 * more; the typed projection only at the other levels.
 */
export interface LeveledStructure<T> {
  readonly level: DetailLevel;
  readonly typed: (reading: T, level: TypedLevel) => JsonObject;
}

/** The levels a typed projection answers: `terse` answers its text. */
export type TypedLevel = Exclude<DetailLevel, 'terse'>;

/** A tool's structured projection at the level `detail` asked for. */
export function structureAt<T>(
  level: DetailLevel,
  typed: (reading: T, level: TypedLevel) => JsonObject,
): LeveledStructure<T> {
  return { level, typed };
}

/**
 * The projection a structured tool gives: a plain projection for a tool
 * that takes no `detail`, a {@link LeveledStructure} for one that does.
 */
export type Structure<T> = ((reading: T) => JsonObject) | LeveledStructure<T>;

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
 * The one place the structured channel follows `detail`: the projection of
 * `reading` once its text answer is known — at `terse` that text; at
 * another level, or for a tool without `detail`, the typed projection,
 * read now (before the text, as it always was).
 */
function structuredAt<T>(
  structure: Structure<T>,
  reading: T,
): (result: McpResult) => JsonObject {
  if (typeof structure === 'function') {
    const projected = structure(reading);
    return () => projected;
  }
  const level = structure.level;
  if (level === 'terse') return terseStructure;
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
