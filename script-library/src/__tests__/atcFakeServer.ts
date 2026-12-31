/**
 * A fake server for the ATC and activation scripts: every call is taken by
 * its step — core's tool, or compact's action in core's name — and answered
 * by the case. What a case does not answer is a refusal naming the step.
 */
import assert from 'node:assert/strict';
import type {
  JsonObject,
  JsonValue,
  McpResult,
} from '../../../script-runs/src/runner/wire';
import { shippedLibrary } from '../index';
import { FixtureServer } from './fixtures/analysisCorpus';
import { NO_TEMPORARY, runScript } from './quickjsRun';

export const SETS = ['core', 'compact'] as const;
export type SetName = (typeof SETS)[number];

/** Compact's calls in core's names, by tool and action. */
const STEP: Readonly<Record<string, string>> = {
  'HandlerTest atc_customizing': 'GetATCCustomizing',
  'HandlerTest atc_variants': 'ListCheckVariants',
  'HandlerTest atc_checks': 'GetATCChecks',
  'HandlerRead ': 'GetCheckVariant',
  'HandlerGetData ': 'GetSqlQuery',
  'HandlerSearch inactive_objects': 'GetInactiveObjects',
  'HandlerWrite create': 'CreateCheckVariant',
  'HandlerWrite update': 'UpdateCheckVariant',
  'HandlerWrite activate': 'ActivateObjects',
};

/** The args as an object. */
const objectOf = (args: JsonValue): JsonObject =>
  args !== null && typeof args === 'object' && !Array.isArray(args) ? args : {};

export const answered = (data: JsonObject): McpResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
});

export const refused = (data: JsonObject): McpResult => ({
  ...answered(data),
  isError: true,
});

/** A case's answer of a step; undefined, none. */
export type Answers = (step: string, args: JsonObject) => McpResult | undefined;

export class StepServer extends FixtureServer {
  readonly steps: { readonly step: string; readonly args: JsonObject }[] = [];

  constructor(private readonly answers: Answers) {
    super();
  }

  /** The steps called, in order. */
  names(): string[] {
    return this.steps.map((each) => each.step);
  }

  override async answer(name: string, args: JsonValue): Promise<McpResult> {
    const sent = objectOf(args);
    const called = `${name} ${typeof sent.action === 'string' ? sent.action : ''}`;
    const step =
      STEP[called] ?? (name === called.trim() ? name : called.trim());
    this.steps.push({ step, args: sent });
    return (
      this.answers(step, sent) ??
      refused({ message: `no answer to ${step}`, origin: 'connection' })
    );
  }
}

/** Runs the script `name` of `set` against `server`; its answer as an object. */
export async function runOf(
  group: string,
  name: string,
  set: SetName,
  args: JsonObject,
  server: StepServer,
): Promise<JsonObject> {
  const script = shippedLibrary().scripts.find(
    (each) => each.group === group && each.set === set && each.name === name,
  );
  assert.ok(script !== undefined, `${group}/${set}/${name}.js`);
  const answer = await runScript(script.code, args, server, undefined, {
    temporary: NO_TEMPORARY,
  });
  assert.ok(
    answer !== null && typeof answer === 'object' && !Array.isArray(answer),
    JSON.stringify(answer),
  );
  return answer;
}
