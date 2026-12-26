/**
 * A script run's answer placed by its size on a server instance, from the
 * MCP client down, for the core and the compact names alike (they share the
 * run code): a large `RunScript` / `HandlerScript` `run` answer reaches the
 * client as its summary and the resources its data went to, each read back
 * through `ReadResource`; the answer is its one JSON text, no structured
 * content beside it even with the server's `structuredContent` on; each run of `RunScripts` / `HandlerScript` `run` is
 * placed by itself; a script that returns nothing has no `result`.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport, the server runtime's memory resource store, injected
 * recording connections, the runner's children fakes speaking its wire
 * (`runHarness.ts`); nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import type { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import {
  compactToolSetOf,
  fullToolSet,
  type ToolSet,
} from '../../../lib/toolSet';
import { registryOf } from '../../helpers/tinySets';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
  sapConnection,
  until,
} from './runHarness';

afterEach(resetProcessLatchForTests);

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

class PlacingServer extends BaseMcpServer {
  constructor(
    connection: IAbapConnection,
    registry: CompositeHandlersRegistry,
    owner: ScriptRunOwner,
  ) {
    super({
      name: 'script-answer-placement',
      logger: noopLogger,
      systemType: 'onprem',
      scriptRunOwner: owner,
      transportCloseEndsSession: true,
      structuredContent: true,
    });
    this.setConnectionContext({ kind: 'injected', connection });
    this.registerHandlers(registry);
  }
}

/** An instance of `set` whose owner keeps a memory store, its threshold 1 KiB, and a client on it. */
async function placing(set: ToolSet) {
  const events: string[] = [];
  const runner = fakeRunner(events);
  const owner = new ScriptRunOwner({
    store: new RecordingStore(events),
    runner,
    resources: new MemoryResourceStore(),
    answerMaxKb: 1,
  });
  const starting = sapConnection('starting', 'EMBEDDED_SAP', events);
  registerFreshConnectionFactory(starting, async () =>
    sapConnection('run', 'EMBEDDED_SAP', events),
  );
  const server = new PlacingServer(
    starting,
    registryOf(set, 'stdio', { dataTools: false }),
    owner,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'placing', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return { runner, client };
}

type Placing = Awaited<ReturnType<typeof placing>>;

/** The children at `from` up to `count`, readied, each program sent. */
async function running(
  s: Placing,
  count: number,
  from = 0,
): Promise<FakeChild[]> {
  await until(() => s.runner.children.length >= from + count);
  const children = s.runner.children.slice(from, from + count);
  for (const child of children) child.ready();
  await until(() =>
    children.every((child) =>
      child.sent.some((message) => message.type === 'start'),
    ),
  );
  return children;
}

/** A tool answer's JSON document, and its structured content when it has one. */
function documentOf(answer: unknown): {
  document: Record<string, unknown>;
  structured: unknown;
} {
  assert.ok(typeof answer === 'object' && answer !== null);
  const content: unknown = Reflect.get(answer, 'content');
  assert.ok(Array.isArray(content));
  const first: unknown = content[0];
  assert.ok(typeof first === 'object' && first !== null);
  const text: unknown = Reflect.get(first, 'text');
  assert.equal(typeof text, 'string');
  return {
    document: JSON.parse(String(text)),
    structured: Reflect.get(answer, 'structuredContent'),
  };
}

const large = {
  summary: { rows: 300 },
  data: Array.from({ length: 300 }, (_, index) => ({ index })),
};

/** The data a placed result's resources hold, each read through `ReadResource`, in order. */
async function readBack(s: Placing, result: unknown): Promise<unknown[]> {
  assert.ok(typeof result === 'object' && result !== null);
  const stored: unknown = Reflect.get(result, 'data_stored');
  assert.ok(typeof stored === 'object' && stored !== null);
  const resources: unknown = Reflect.get(stored, 'resources');
  assert.ok(Array.isArray(resources) && resources.length > 0);
  const parts: unknown[] = [];
  for (const resource of resources) {
    const uri: unknown = Reflect.get(resource, 'uri');
    assert.equal(typeof uri, 'string');
    const read = documentOf(
      await s.client.callTool({ name: 'ReadResource', arguments: { uri } }),
    );
    assert.equal(read.document.kind, 'transfer');
    parts.push(JSON.parse(String(read.document.text)));
  }
  return parts;
}

for (const [kind, set, runTool, runsTool] of [
  ['core', fullToolSet, 'RunScript', 'RunScripts'],
  ['compact', compactSet, 'HandlerScript', 'HandlerScript'],
] as const) {
  /** One run of `script`: compact's `run` with a list of one. */
  const one = (script: string): Record<string, unknown> =>
    kind === 'compact' ? { action: 'run', runs: [{ script }] } : { script };
  /** The document of one run's answer: compact's list of one, unwrapped. */
  const ranOf = (answer: Parameters<typeof documentOf>[0]) => {
    const placed = documentOf(answer);
    if (kind !== 'compact') return placed;
    const runs = placed.document.runs;
    assert.ok(Array.isArray(runs) && runs.length === 1);
    const item: unknown = runs[0];
    assert.ok(typeof item === 'object' && item !== null);
    const document: Record<string, unknown> = { ...item };
    return { ...placed, document };
  };
  describe(`${kind}: a run's answer placed by its size`, () => {
    it(`${runTool}: a large answer is its summary and resources ReadResource reads back`, async () => {
      const s = await placing(set);
      try {
        const call = s.client.callTool({
          name: runTool,
          arguments: one('top'),
        });
        const [child] = await running(s, 1);
        assert.ok(child !== undefined);
        child.done(large);
        const answer = await call;
        assert.notEqual(answer.isError, true);
        const { document, structured } = ranOf(answer);
        const result = document.result;
        assert.ok(typeof result === 'object' && result !== null);
        assert.deepEqual(Reflect.get(result, 'summary'), large.summary);
        assert.equal('data' in result, false);
        assert.equal('warning' in document, false);
        // A run's answer is its one JSON text: no structured content beside
        // it, even with the server's on, so no channel holds another result.
        assert.equal(structured, undefined);
        assert.deepEqual((await readBack(s, result)).flat(), large.data);
      } finally {
        await s.client.close();
      }
    });

    it(`${runTool}: a script that returns nothing answers no result`, async () => {
      const s = await placing(set);
      try {
        const call = s.client.callTool({
          name: runTool,
          arguments: one('top'),
        });
        const [child] = await running(s, 1);
        assert.ok(child !== undefined);
        child.done();
        const { document } = ranOf(await call);
        assert.equal(document.state, 'finished');
        assert.equal('result' in document, false);
        assert.equal('warning' in document, false);
      } finally {
        await s.client.close();
      }
    });

    it(`${runsTool}: each run placed by itself, the small one whole`, async () => {
      const s = await placing(set);
      try {
        const call = s.client.callTool({
          name: runsTool,
          arguments: {
            ...(kind === 'compact' ? { action: 'run' } : {}),
            runs: [{ script: 'small' }, { script: 'large' }],
          },
        });
        const children = await running(s, 2);
        const small = { summary: 1, data: [1, 2] };
        for (const child of children) {
          const start = child.sent.find((message) => message.type === 'start');
          child.done(
            start?.type === 'start' && start.script === 'small' ? small : large,
          );
        }
        const answer = await call;
        assert.notEqual(answer.isError, true);
        const { document } = documentOf(answer);
        const runs = document.runs;
        assert.ok(Array.isArray(runs) && runs.length === 2);
        assert.deepEqual(Reflect.get(runs[0], 'result'), small);
        const placed: unknown = Reflect.get(runs[1], 'result');
        assert.ok(typeof placed === 'object' && placed !== null);
        assert.deepEqual(Reflect.get(placed, 'summary'), large.summary);
        assert.deepEqual((await readBack(s, placed)).flat(), large.data);
      } finally {
        await s.client.close();
      }
    });
  });
}
