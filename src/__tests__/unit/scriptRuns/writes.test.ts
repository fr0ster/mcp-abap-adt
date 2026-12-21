/**
 * `mcp.writes`: whether a script run's server serves a set that writes.
 *
 * - a launcher's set decides it: `rw` (core or compact) writes, `ro` not
 *   (`scriptWritesOf`);
 * - an instance (`scriptWrites`) and an exporter (`scriptWrites`) hand it to
 *   every run's start; absent, `false`.
 *
 * Runs in the unit suite on the run harness's fake children; nothing leaves
 * the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import {
  fullReadOnlyToolSet,
  fullToolSet,
  registryOf,
  scriptWritesOf,
} from '../../../lib/toolSet';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { clientOf } from '../backgroundRuns/harness';
import { type Stand, sapConnection, stand, until } from './runHarness';

afterEach(resetProcessLatchForTests);

describe('a set writes where it is rw', () => {
  it('core and compact rw write; core-ro and compact-ro do not', () => {
    for (const [kind, writes] of [
      ['core', true],
      ['compact', true],
      ['core-ro', false],
      ['compact-ro', false],
    ] as const) {
      assert.equal(scriptWritesOf({ ...fullToolSet, kind }), writes, kind);
    }
    assert.equal(scriptWritesOf(fullToolSet), true);
    assert.equal(scriptWritesOf(fullReadOnlyToolSet), false);
  });
});

/** The `writes` of the start a run sent its child, the run started by `start`. */
async function startedWrites(
  s: Stand,
  start: () => Promise<unknown>,
): Promise<unknown> {
  const before = s.runner.children.length;
  const answer = start();
  await until(() => s.runner.children.length === before + 1);
  const child = s.runner.children[before];
  assert.ok(child !== undefined);
  child.ready();
  await answer;
  const sent = child.sent.find((message) => message.type === 'start');
  assert.ok(sent?.type === 'start');
  child.done(0);
  return sent.writes;
}

describe('an instance hands its writes to every run', () => {
  for (const [given, told] of [
    [true, true],
    [false, false],
    [undefined, false],
  ] as const) {
    it(`scriptWrites ${String(given)}: the start says ${told}`, async () => {
      const s = stand();
      const client = await clientOf(
        new TestMcpServer({
          connection: sapConnection('starting', 'SAP_USER'),
          freshConnection: async () => sapConnection('run', 'SAP_USER'),
          systemType: 'onprem',
          handlersRegistry: registryOf(fullToolSet, 'stdio', {
            dataTools: false,
          }),
          scriptRuns: { owner: s.owner, tools: 'full', scope: 'all' },
          ...(given === undefined ? {} : { scriptWrites: given }),
        }),
      );
      assert.equal(
        await startedWrites(s, () =>
          client.call('RunScript', { script: 'return 1', wait: false }),
        ),
        told,
      );
    });
  }
});

describe('an exporter hands its writes to every run', () => {
  for (const [given, told] of [
    [true, true],
    [false, false],
    [undefined, false],
  ] as const) {
    it(`scriptWrites ${String(given)}: the start says ${told}`, async () => {
      const s = stand();
      Object.assign(s.owner, { resources: new MemoryResourceStore() });
      const exporter = new HandlerExporter({
        systemType: 'onprem',
        ...(given === undefined ? {} : { scriptWrites: given }),
        scriptRuns: {
          owner: s.owner,
          tools: { admit: () => ({ allowed: true }) },
          freshConnection: async () =>
            sapConnection('run', 'RUN_USER', s.events),
        },
      });
      const entry = exporter
        .getHandlerEntries()
        .find((one) => one.toolDefinition.name === 'RunScript');
      assert.ok(entry !== undefined);
      assert.equal(
        await startedWrites(s, () =>
          Promise.resolve(
            entry.call(
              {
                connection: sapConnection('from', 'RUN_USER'),
                logger: noopLogger,
              },
              { script: 'return 1', wait: false } as never,
            ),
          ),
        ),
        told,
      );
    });
  }
});
