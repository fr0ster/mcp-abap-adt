/**
 * The run tool as a fixture server answers it: core's `RunScript` takes one
 * script and answers its run's document; compact's `HandlerScript` `run`
 * takes `runs` and answers `{ runs: [ … ] }`, one script a list of one.
 * Test helper only.
 */
import assert from 'node:assert/strict';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';

/** The run tool of `set`. */
export function runToolOf(set: 'core' | 'compact'): string {
  return set === 'compact' ? 'HandlerScript' : 'RunScript';
}

/** Whether `name` is a run tool. */
export function isRunTool(name: string): boolean {
  return name === 'RunScript' || name === 'HandlerScript';
}

function objectOf(value: JsonValue | undefined): JsonObject {
  assert.ok(
    value !== null &&
      value !== undefined &&
      typeof value === 'object' &&
      !Array.isArray(value),
    `an object: ${JSON.stringify(value)}`,
  );
  return value;
}

/** The one script a call of the run tool `name` asks for: `{ script_uri, args }`. */
export function runItemOf(name: string, args: JsonValue): JsonObject {
  const call = objectOf(args);
  if (name !== 'HandlerScript') return call;
  assert.equal(call.action, 'run');
  const runs = call.runs;
  assert.ok(Array.isArray(runs) && runs.length === 1, 'a list of one');
  return objectOf(runs[0]);
}

/** The answer of the run tool `name` for one run's `document`. */
export function runAnswerOf(
  name: string,
  document: Readonly<Record<string, unknown>>,
): McpResult {
  const answered = name === 'HandlerScript' ? { runs: [document] } : document;
  return { content: [{ type: 'text', text: JSON.stringify(answered) }] };
}
