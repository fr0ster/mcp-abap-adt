/**
 * RunScript's and HandlerScript run's bound note, added per server: the
 * description of a server whose owner runs `bound` calls at once.
 */

import {
  isScriptParallelCalls,
  isScriptRunsParallel,
  type Note,
  scriptParallelCalls,
  scriptRunsParallel,
} from './notes';
import { partsOfDescription, toolDescription } from './toolDescription';

/**
 * `description` with the note of `bound`, assembled again from its parts —
 * the note of any other bound replaced, so a description carries one bound
 * (an exporter's registry on a server whose owner has another: the
 * server's) —; a description of a given bound is returned as it is, and one
 * not assembled is returned unchanged.
 */
export function withScriptParallelCalls(
  description: string,
  bound: number,
): string {
  return withBoundNote(
    description,
    scriptParallelCalls(bound),
    isScriptParallelCalls,
  );
}

/**
 * `description` with the call's bound note of `bound` (RunScripts' and
 * HandlerScript run's), as `withScriptParallelCalls` puts on its own: the
 * note of any other bound replaced.
 */
export function withScriptRunsParallel(
  description: string,
  bound: number,
): string {
  return withBoundNote(
    description,
    scriptRunsParallel(bound),
    isScriptRunsParallel,
  );
}

/**
 * `description` with `note`, any note `ofItsKind` replaced; a description
 * carrying `note` already is returned as it is, one not assembled
 * unchanged.
 */
function withBoundNote(
  description: string,
  note: Note,
  ofItsKind: (each: Note) => boolean,
): string {
  const parts = partsOfDescription(description);
  if (parts === undefined) return description;
  const notes = parts.notes ?? [];
  if (notes.some((each) => each.text === note.text)) return description;
  const others = notes.filter((each) => !ofItsKind(each));
  return toolDescription({ ...parts, notes: [...others, note] });
}

/**
 * The definition of the tool that runs several scripts in one call, its
 * description carrying the call's bound note of `bound`: the one place that
 * note is put on a definition.
 */
export function withScriptRunsParallelNote<
  T extends { readonly description: string },
>(definition: T, bound: number): T {
  return {
    ...definition,
    description: withScriptRunsParallel(definition.description, bound),
  };
}

/**
 * The definition of the tool that starts a run, its description carrying
 * the note of `bound`: the one place that note is put on a definition.
 */
export function withParallelCallsNote<
  T extends { readonly description: string },
>(definition: T, bound: number): T {
  return {
    ...definition,
    description: withScriptParallelCalls(definition.description, bound),
  };
}
