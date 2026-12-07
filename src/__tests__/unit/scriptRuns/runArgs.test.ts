/**
 * RunScript's and HandlerScriptRun's `args` (26.5.4): a JSON object the
 * program reads as the global `args`, absent `{}`. It travels with the
 * start — `{ type: 'start', script, args }` on the runner's wire, `args`
 * only when the call gave it — on every path (the server's script runs and
 * the exporter's), with `script` and with `script_uri`, and it is never
 * recorded. A non-object `args` is refused by the schema before anything
 * is reserved.
 *
 * The wire cases run on fake runner children (`runHarness.ts`); the
 * end-to-end ones on the real runner, as the host launches it.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type { HandlerEntry } from '../../../lib/handlers/interfaces';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { IScriptTools } from '../../../lib/scriptRuns/scriptTools';
import { clientOf } from '../backgroundRuns/harness';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
  realRunner,
  type Stand,
  sapConnection,
  stand,
  until,
} from './runHarness';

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

const NON_OBJECTS: ReadonlyArray<readonly [string, unknown]> = [
  ['an array', [1, 2]],
  ['a string', 'x'],
  ['a number', 1],
  ['null', null],
];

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

/** Starts `start()`'s run on `children`, its child ready: the child and the start's answer. */
async function started(
  children: FakeChild[],
  start: () => Promise<unknown>,
): Promise<{ child: FakeChild; answer: unknown }> {
  const before = children.length;
  const answer = start();
  await until(() => children.length === before + 1);
  const child = children[before];
  assert.ok(child !== undefined);
  child.ready();
  return { child, answer: await answer };
}

/** What `store` holds and was told, as text: no `args` value may be in it. */
function recorded(store: RecordingStore, events: readonly string[]): string {
  return JSON.stringify({ finished: store.finished, events });
}

describe('args on the exporter path', () => {
  it('RunScript with args hands them to the runner with the script', async () => {
    const s = stand();
    const call = caller(exporterOf(s).getHandlerEntries());
    const { child, answer } = await started(s.runner.children, () =>
      call('RunScript', { script: 'return args', args: ARGS }),
    );
    assert.equal(documentOf(answer).state, 'running');
    assert.deepEqual(child.sent[0], {
      type: 'start',
      script: 'return args',
      args: ARGS,
    });
    // The script gives back something else: what the store holds of the
    // run is its answer, never the start's args.
    child.done(1);
    await until(() => s.store.finished.length === 1);
    assert.ok(!recorded(s.store, s.events).includes('SENTINEL'));
    const handle = String(documentOf(answer).handle);
    const kept = documentOf(await call('GetScriptRun', { handle }));
    assert.equal(kept.result, 1);
    assert.ok(!JSON.stringify(kept).includes('SENTINEL'));
  });

  it('without args the start carries none: the runner gives {}', async () => {
    const s = stand();
    const call = caller(exporterOf(s).getHandlerEntries());
    const { child } = await started(s.runner.children, () =>
      call('RunScript', { script: 'return args' }),
    );
    assert.deepEqual(child.sent[0], { type: 'start', script: 'return args' });
    child.done({});
  });

  it('with script_uri: the stored script and the args', async () => {
    const s = stand();
    Object.assign(s.owner, { resources: new MemoryResourceStore() });
    const call = caller(exporterOf(s).getHandlerEntries());
    const script = documentOf(
      await call('WriteResource', { kind: 'script', text: 'return args' }),
    );
    const { child } = await started(s.runner.children, () =>
      call('RunScript', { script_uri: script.uri, args: { a: 1 } }),
    );
    assert.deepEqual(child.sent[0], {
      type: 'start',
      script: 'return args',
      args: { a: 1 },
    });
    child.done({ a: 1 });
  });

  for (const [kind, args] of NON_OBJECTS) {
    it(`${kind} as args is refused by the schema, nothing reserved`, async () => {
      const s = stand();
      const call = caller(exporterOf(s).getHandlerEntries());
      await assert.rejects(
        call('RunScript', { script: 'return args', args }),
        (error: unknown) =>
          error instanceof Error &&
          error.message.includes('Invalid arguments for tool RunScript') &&
          error.message.includes('args'),
      );
      assert.equal(s.runner.children.length, 0);
      assert.equal(s.events.includes('reserve'), false);
    });
  }
});

/** An owner over a recording store and fake children. */
function ownerStand() {
  const events: string[] = [];
  const store = new RecordingStore(events);
  const runner = fakeRunner(events);
  return {
    events,
    store,
    runner,
    owner: new ScriptRunOwner({ store, runner }),
  };
}

function embedded(
  owner: ScriptRunOwner,
  tools: 'full' | 'compact',
): EmbeddableMcpServer {
  return new EmbeddableMcpServer({
    connection: sapConnection('starting', 'EMBEDDED_SAP'),
    freshConnection: async () => sapConnection('run', 'EMBEDDED_SAP'),
    systemType: 'onprem',
    scriptRuns: { owner, tools, scope: 'all' },
  } as ConstructorParameters<typeof EmbeddableMcpServer>[0]);
}

describe('args on the server path', () => {
  for (const [tools, name] of [
    ['full', 'RunScript'],
    ['compact', 'HandlerScriptRun'],
  ] as const) {
    it(`${name} with args hands them to the runner; without, none`, async () => {
      const stand = ownerStand();
      const client = await clientOf(embedded(stand.owner, tools));
      try {
        const withArgs = await started(stand.runner.children, () =>
          client.call(name, { script: 'return args', args: ARGS }),
        );
        assert.deepEqual(withArgs.child.sent[0], {
          type: 'start',
          script: 'return args',
          args: ARGS,
        });
        withArgs.child.done(1);
        const without = await started(stand.runner.children, () =>
          client.call(name, { script: 'return args' }),
        );
        assert.deepEqual(without.child.sent[0], {
          type: 'start',
          script: 'return args',
        });
        without.child.done({});
        await until(() => stand.store.finished.length === 2);
        // What the store holds of the runs is their answers, never the
        // start's args (`reserve` and `begin` take none).
        assert.ok(!recorded(stand.store, stand.events).includes('SENTINEL'));
        const handle = String(documentOf(withArgs.answer).handle);
        const kept = await client.call(
          name === 'RunScript' ? 'GetScriptRun' : 'HandlerScriptGet',
          { handle },
        );
        assert.equal(kept.payload.result, 1, JSON.stringify(kept.payload));
        assert.ok(!JSON.stringify(kept.payload).includes('SENTINEL'));
      } finally {
        stand.owner.killAll();
        await client.close();
      }
    });

    it(`${name}: a non-object args is refused by the schema, nothing reserved`, async () => {
      const stand = ownerStand();
      const client = await clientOf(embedded(stand.owner, tools));
      try {
        for (const [, args] of NON_OBJECTS) {
          const answer = await client.call(name, { script: '1', args });
          assert.equal(answer.isError, true);
          assert.ok(
            JSON.stringify(answer.content).includes('args'),
            JSON.stringify(answer.content),
          );
        }
        assert.equal(stand.runner.children.length, 0);
        assert.equal(stand.events.includes('reserve'), false);
      } finally {
        await client.close();
      }
    });
  }
});

/** A JSON object with a member named `__proto__`, at the top and nested, as JSON.parse makes it. */
const PROTO_TEXT =
  '{"__proto__":{"x":1},"nested":{"__proto__":2,"y":[{"__proto__":null}]}}';
const protoArgs = (): Record<string, unknown> => JSON.parse(PROTO_TEXT);

/** Whether `value` holds the members of `PROTO_TEXT` as its own, at every level. */
function holdsProtoMembers(value: unknown): boolean {
  return JSON.stringify(value) === PROTO_TEXT;
}

describe('args: members named __proto__, and the listed schema', () => {
  it('the exporter path keeps a member named __proto__, top level and nested', async () => {
    const s = stand();
    const call = caller(exporterOf(s).getHandlerEntries());
    const { child } = await started(s.runner.children, () =>
      call('RunScript', { script: 'return args', args: protoArgs() }),
    );
    const start = child.sent[0];
    assert.ok(start?.type === 'start');
    assert.ok(holdsProtoMembers(start.args), JSON.stringify(start.args));
    child.done(1);
  });

  it('the server path keeps them too (RunScript through MCP)', async () => {
    const stand = ownerStand();
    const client = await clientOf(embedded(stand.owner, 'full'));
    try {
      const { child } = await started(stand.runner.children, () =>
        client.call('RunScript', { script: 'return args', args: protoArgs() }),
      );
      const start = child.sent[0];
      assert.ok(start?.type === 'start');
      assert.ok(holdsProtoMembers(start.args), JSON.stringify(start.args));
      child.done(1);
    } finally {
      stand.owner.killAll();
      await client.close();
    }
  });

  it('a value JSON cannot carry as it is, inside args, is refused; nothing starts', async () => {
    const s = stand();
    const call = caller(exporterOf(s).getHandlerEntries());
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const args of [
      { n: Number.NaN },
      { n: Number.POSITIVE_INFINITY },
      { deep: { f: () => 1 } },
      { list: [undefined] },
      { when: new Date(0) },
      new Date(0),
      cyclic,
      new Map(),
    ]) {
      await assert.rejects(
        call('RunScript', { script: 'return args', args }),
        (error: unknown) =>
          error instanceof Error && error.message.includes('args'),
      );
    }
    assert.equal(s.runner.children.length, 0);
  });

  for (const [tools, name] of [
    ['full', 'RunScript'],
    ['compact', 'HandlerScriptRun'],
  ] as const) {
    it(`${name} lists args as an open object, no $ref`, async () => {
      const stand = ownerStand();
      const client = await clientOf(embedded(stand.owner, tools));
      try {
        const tool = (await client.list()).tools.find((t) => t.name === name);
        assert.ok(tool !== undefined);
        const schema = JSON.stringify(tool.inputSchema);
        assert.ok(!schema.includes('$ref'), schema);
        assert.ok(!schema.includes('definitions'), schema);
        const listed = tool.inputSchema.properties?.args;
        assert.deepEqual(
          listed !== null && typeof listed === 'object'
            ? [
                Reflect.get(listed, 'type'),
                Reflect.get(listed, 'additionalProperties'),
              ]
            : listed,
          ['object', true],
        );
      } finally {
        await client.close();
      }
    });
  }
});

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
    const answer = documentOf(await call('RunScript', start));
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
