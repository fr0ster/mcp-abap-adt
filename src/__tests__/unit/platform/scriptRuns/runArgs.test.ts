/**
 * The platform part of a script run's `args` (the rest:
 * `unit/scriptRuns/runArgs.test.ts`): end to end, on the real runner, as the
 * host launches it — a fork of the runner of this repository's test build.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { resetProcessLatchForTests } from '../../../../lib/activeTools';
import { noopLogger } from '../../../../lib/handlerLogger';
import { HandlerExporter } from '../../../../lib/handlers/HandlerExporter';
import type { HandlerEntry } from '../../../../lib/handlers/interfaces';
import type { IScriptTools } from '../../../../lib/scriptRuns/scriptTools';
import {
  realRunner,
  type Stand,
  sapConnection,
  stand,
} from '../../scriptRuns/runHarness';

afterEach(() => {
  resetProcessLatchForTests();
});

const admitAll: IScriptTools = { admit: () => ({ allowed: true }) };

/** Distinctive values: none of them may reach the store. */
const ARGS = {
  object_name: 'ZARGS_SENTINEL_CLASS',
  limits: [1, 2.5, -3],
  nested: { flag: true, none: null, text: 'args-sentinel-text' },
};

function exporterOf(s: Stand): HandlerExporter {
  return new HandlerExporter({
    systemType: 'onprem',
    scriptRuns: {
      owner: s.owner,
      tools: admitAll,
      freshConnection: async () => sapConnection('run', 'RUN_USER', s.events),
    },
  });
}

function caller(entries: HandlerEntry[]) {
  return (name: string, args: Record<string, unknown> = {}) => {
    const entry = entries.find((e) => e.toolDefinition.name === name);
    assert.ok(entry !== undefined, `${name} is handed out`);
    return entry.call(
      { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
      args as never,
    );
  };
}

/** The document a tool answered: an entry's `json` part, or a registered tool's text. */
function documentOf(answer: unknown): Record<string, unknown> {
  const part = (
    answer as { content: { type: string; json?: unknown; text?: string }[] }
  ).content[0];
  assert.ok(part !== undefined);
  if (part.type === 'json') return part.json as Record<string, unknown>;
  assert.ok(part.text !== undefined);
  return JSON.parse(part.text) as Record<string, unknown>;
}

/** A JSON object with a member named `__proto__`, at the top and nested, as JSON.parse makes it. */
const PROTO_TEXT =
  '{"__proto__":{"x":1},"nested":{"__proto__":2,"y":[{"__proto__":null}]}}';
const protoArgs = (): Record<string, unknown> => JSON.parse(PROTO_TEXT);

describe('args end to end, on the real runner', () => {
  /** Runs `script` with `args` through an exporter's entries; the run's result. */
  async function resultOf(start: Record<string, unknown>): Promise<unknown> {
    const s = stand({ runner: realRunner() });
    // The run's end, as the store is told it.
    const finished = new Promise<void>((resolve) => {
      const finish = s.store.finish.bind(s.store);
      s.store.finish = (key, handle, answer) => {
        const kept = finish(key, handle, answer);
        resolve();
        return kept;
      };
    });
    const call = caller(exporterOf(s).getHandlerEntries());
    const answer = documentOf(
      await call('RunScript', { ...start, wait: false }),
    );
    assert.equal(answer.state, 'running');
    const handle = String(answer.handle);
    await finished;
    const read = documentOf(await call('GetScriptRun', { handle }));
    assert.equal(read.state, 'finished', JSON.stringify(read));
    return read.result;
  }

  it('the program reads them as the global args', async () => {
    assert.deepEqual(
      await resultOf({ script: 'return args', args: ARGS }),
      ARGS,
    );
  });

  it('absent: args is {}', async () => {
    assert.deepEqual(await resultOf({ script: 'return args' }), {});
  });

  it('a member named __proto__ reaches the program as a member, top level and nested', async () => {
    const result = await resultOf({
      script:
        'return [Object.keys(args), Object.keys(args.nested), Object.getPrototypeOf(args) === Object.prototype, args.__proto__.x];',
      args: protoArgs(),
    });
    assert.deepEqual(result, [
      ['__proto__', 'nested'],
      ['__proto__', 'y'],
      true,
      1,
    ]);
  });
});
