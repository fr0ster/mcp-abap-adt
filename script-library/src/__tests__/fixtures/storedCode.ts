/**
 * The code resources of the corpus and the classes scripts, as a suite writes
 * and reads them: each line behind its number in its include (`196: code`), a
 * line `## <include>` before the first line of each include.
 */
import type {
  JsonObject,
  JsonValue,
} from '../../../../script-runs/src/runner/wire';

/** A line of a stored code: its include, its number there, and the code. */
export interface PlacedLine {
  readonly include: string;
  /** Null where SAP places the line nowhere. */
  readonly line: number | null;
  readonly text: string;
}

/** The resource of the code `lines`, `segments` their places as a unit lists them. */
export function storedCode(
  lines: readonly string[],
  segments: readonly JsonObject[],
): string {
  const numberOf = (value: JsonValue | undefined) => Number(value ?? 1);
  return segments
    .flatMap((segment, at) => {
      const from = numberOf(segment.unit_line) - 1;
      const next = segments[at + 1];
      const to =
        next === undefined ? lines.length : numberOf(next.unit_line) - 1;
      return [
        `## ${String(segment.include)}`,
        ...lines
          .slice(from, to)
          .map(
            (line, offset) =>
              `${segment.first_line === null ? '?' : numberOf(segment.first_line) + offset}: ${line}`,
          ),
      ];
    })
    .join('\n');
}

/** Each line of a stored code with its place, read as a reader of the resource does. */
export function placedLines(stored: string): PlacedLine[] {
  const placed: PlacedLine[] = [];
  let include = '';
  for (const line of stored.split('\n')) {
    if (line.startsWith('## ')) {
      include = line.slice(3);
      continue;
    }
    const cut = line.indexOf(': ');
    const number = line.slice(0, cut);
    placed.push({
      include,
      line: number === '?' ? null : Number(number),
      text: line.slice(cut + 2),
    });
  }
  return placed;
}

/** The code of a stored resource alone, as it stands in its includes. */
export const bareText = (stored: string): string =>
  placedLines(stored)
    .map((line) => line.text)
    .join('\n');
