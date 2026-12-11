/**
 * The bound of a run's calls in flight: `ScriptRunOwner` checks it when it
 * is built — a whole number of at least 1, else a throw in the words the
 * launchers' `--script-parallel-calls` refusal uses — and states it in the
 * descriptions of RunScript and HandlerScriptRun it serves.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { TOOL_DEFINITION as RunScript_Tool } from '../../../handlers/script_run/handleRunScript';
import { withScriptParallelCalls } from '../../../lib/description';
import type { IHandlersRegistry } from '../../../lib/handlers/interfaces';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import {
  DEFAULT_PARALLEL_CALLS,
  parallelCallsRefusal,
} from '../../../lib/scriptRuns/parallelCalls';
import { registryOf } from '../../../lib/toolSet';
import { setOf } from '../descriptions/catalog';

const runner = {
  launch: () => {
    throw new Error('no script run starts here');
  },
  readMessage: () => undefined,
};
const ownerOf = (parallelCalls?: number): ScriptRunOwner =>
  new ScriptRunOwner({
    store: new InMemoryScriptRuns(),
    runner,
    parallelCalls,
  });

describe('ScriptRunOwner parallelCalls', () => {
  it('absent: 16', () => {
    assert.equal(DEFAULT_PARALLEL_CALLS, 16);
    assert.equal(ownerOf().parallelCalls, 16);
    assert.equal(ownerOf(undefined).parallelCalls, 16);
  });

  it('1 and 40 are accepted', () => {
    assert.equal(ownerOf(1).parallelCalls, 1);
    assert.equal(ownerOf(40).parallelCalls, 40);
  });

  it('0, -1, 1.5 and NaN make the constructor throw, in the words of the launchers', () => {
    for (const value of [0, -1, 1.5, Number.NaN, Infinity]) {
      assert.throws(
        () => ownerOf(value),
        (error: unknown) =>
          error instanceof RangeError &&
          error.message === parallelCallsRefusal('parallelCalls'),
      );
    }
    assert.equal(
      parallelCallsRefusal('--script-parallel-calls'),
      'Invalid --script-parallel-calls: must be a whole number of at least 1',
    );
  });
});

class BoundServer extends BaseMcpServer {
  constructor(registry: IHandlersRegistry, owner: ScriptRunOwner) {
    super({
      name: 'bound',
      version: '1.0.0',
      logger: { info() {}, debug() {}, warn() {}, error() {} } as never,
      systemType: 'onprem',
      scriptRunOwner: owner,
    });
    this.registerHandlers(registry);
  }
}

async function descriptions(
  kind: 'core' | 'compact' | 'core-ro' | 'compact-ro',
  bound: number,
): Promise<Map<string, string>> {
  const server = new BoundServer(
    registryOf(setOf(kind), 'stdio', { dataTools: true }),
    ownerOf(bound),
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'bound', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const { tools } = await client.listTools();
  await client.close();
  return new Map(tools.map((tool) => [tool.name, tool.description ?? '']));
}

describe('the bound in the description', () => {
  const SENTENCE = (n: number) =>
    `Runs up to ${n} SAP sessions at once: the third argument of mcp.call, an object whose session is n from 0 to ${n - 1}, runs a call on its own SAP session n; calls on one session run in order; calls that omit session run on session 0.`;
  for (const [kind, tool] of [
    ['core', 'RunScript'],
    ['core-ro', 'RunScript'],
    ['compact', 'HandlerScriptRun'],
    ['compact-ro', 'HandlerScriptRun'],
  ] as const) {
    it(`${tool} of ${kind} on a server built with 5`, async () => {
      const served = await descriptions(kind, 5);
      assert.ok(served.get(tool)?.includes(SENTENCE(5)), served.get(tool));
    });
  }

  it('each server states its own bound', async () => {
    const [a, b] = [
      await descriptions('core', 3),
      await descriptions('core', 7),
    ];
    assert.ok(a.get('RunScript')?.includes(SENTENCE(3)));
    assert.ok(b.get('RunScript')?.includes(SENTENCE(7)));
    assert.ok(!a.get('RunScript')?.includes(SENTENCE(7)));
  });

  it("a description already carrying another bound's note carries only the server's", () => {
    // An exporter's registry (its owner's bound) on a server whose own
    // owner has another bound: one note, the server's.
    const twice = withScriptParallelCalls(
      withScriptParallelCalls(RunScript_Tool.description, 3),
      7,
    );
    assert.ok(twice.includes(SENTENCE(7)), twice);
    assert.ok(!twice.includes(SENTENCE(3)), twice);
    assert.equal(twice, withScriptParallelCalls(RunScript_Tool.description, 7));
  });
});
