/**
 * An embedder's script runs (spec §5.1): `EmbeddableMcpServer` given an
 * owner of script runs (`scriptRuns`) serves the script-run tools — beside
 * its own registry's tools too — and the principal it states for the
 * session (`scriptRunPrincipal`) is the runs' owner's user; given none, it
 * lists no script-run tool. The owner is the embedder's, shared by every
 * instance it makes: a run started on one is read on another of the same
 * principal and not on another principal's.
 *
 * Runs in the unit suite: injected recording connections, the runner's
 * children fakes speaking its wire (`runHarness.ts`).
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { BaseMcpServer } from '../../../embeddable/BaseMcpServer';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type { IHandlersRegistry } from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import type { ScriptRunOwnerKey } from '../../../lib/scriptRuns/contract';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { isScriptRunTool } from '../../../lib/scriptRuns/tools';
import {
  compactToolSetOf,
  fullToolSet,
  registryOf,
} from '../../../lib/toolSet';
import { clientOf } from '../backgroundRuns/harness';
import {
  type FakeChild,
  fakeRunner,
  RecordingStore,
  sapConnection,
  until,
} from './runHarness';

afterEach(() => {
  resetProcessLatchForTests();
});

const FULL = ['RunScript', 'StopScript', 'GetScriptRun'];
const COMPACT = ['HandlerScriptRun', 'HandlerScriptStop', 'HandlerScriptGet'];
const COMPACT_SET = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

/** An owner over a recording store and fake children; the owners `list` was asked for. */
function ownerStand() {
  const events: string[] = [];
  const store = new RecordingStore(events);
  const listed: ScriptRunOwnerKey[] = [];
  const list = store.list.bind(store);
  store.list = (owner) => {
    listed.push(owner);
    return list(owner);
  };
  const runner = fakeRunner(events);
  return {
    events,
    store,
    runner,
    listed,
    owner: new ScriptRunOwner({ store, runner }),
  };
}

/** An embedder's instance on a connection whose session is `EMBEDDED_SAP`. */
function embedded(
  options: Partial<ConstructorParameters<typeof EmbeddableMcpServer>[0]> = {},
) {
  const connection = sapConnection('starting', 'EMBEDDED_SAP');
  return new EmbeddableMcpServer({
    connection,
    freshConnection: async () => sapConnection('run', 'EMBEDDED_SAP'),
    systemType: 'onprem',
    ...options,
  } as ConstructorParameters<typeof EmbeddableMcpServer>[0]);
}

async function listed(server: EmbeddableMcpServer) {
  const client = await clientOf(server);
  try {
    return (await client.list()).tools;
  } finally {
    await client.close();
  }
}

const namesOf = (tools: { name: string }[]) => tools.map((tool) => tool.name);

/** The full set's or the compact set's registry without its script-run groups: an embedder's own. */
function ownRegistry(tools: 'full' | 'compact') {
  return new CompositeHandlersRegistry(
    registryOf(tools === 'full' ? fullToolSet : COMPACT_SET, 'stdio', {
      dataTools: false,
    })
      .getHandlerGroups()
      .filter(
        (group) =>
          !group
            .getHandlers()
            .some((entry) => isScriptRunTool(entry.toolDefinition.name)),
      ),
  );
}

describe('an embedder’s script-run tools', () => {
  it('without scriptRuns: none is listed', async () => {
    const names = namesOf(await listed(embedded()));
    for (const name of [...FULL, ...COMPACT]) {
      assert.equal(names.includes(name), false, name);
    }
  });

  // Every statement on every registry kind: the stated tools and scope,
  // whatever the registry's own names are — nothing is inferred from them.
  for (const tools of ['full', 'compact'] as const) {
    for (const scope of ['all', 'reads'] as const) {
      for (const registry of ['full', 'compact', 'default'] as const) {
        it(`tools ${tools}, scope ${scope}, beside the ${registry} registry: exactly the stated ones`, async () => {
          const { owner } = ownerStand();
          const listedTools = await listed(
            embedded({
              scriptRuns: { owner, tools, scope },
              ...(registry === 'default'
                ? { exposition: ['readonly', 'high'] }
                : { handlersRegistry: ownRegistry(registry) }),
            }),
          );
          const names = namesOf(listedTools);
          const [stated, other] =
            tools === 'full' ? [FULL, COMPACT] : [COMPACT, FULL];
          for (const name of stated) assert.ok(names.includes(name), name);
          for (const name of other) assert.equal(names.includes(name), false);
          const run = listedTools.find((tool) => tool.name === stated[0]);
          assert.equal(
            run?.description?.startsWith('[read-only] '),
            scope === 'reads',
          );
        });
      }
    }
  }

  it('a host with an owner that states no tools: none added beside a registry that carries none', async () => {
    const { owner } = ownerStand();
    class Unstated extends BaseMcpServer {
      constructor() {
        super({
          name: 'unstated',
          logger: noopLogger,
          systemType: 'onprem',
          scriptRunOwner: owner,
        });
        this.setConnectionContext({
          kind: 'injected',
          connection: sapConnection('c', 'U'),
        });
        this.registerHandlers(ownRegistry('compact'));
      }
    }
    const client = await clientOf(new Unstated());
    try {
      const names = namesOf((await client.list()).tools);
      for (const name of [...FULL, ...COMPACT]) {
        assert.equal(names.includes(name), false, name);
      }
    } finally {
      await client.close();
    }
  });

  it('a host given a strategy (scriptRunStrategy): no stated tool is added beside a registry that carries none', async () => {
    const { owner } = ownerStand();
    class Strategic extends BaseMcpServer {
      constructor() {
        super({
          name: 'strategic',
          logger: noopLogger,
          systemType: 'onprem',
          scriptRunOwner: owner,
          scriptRunStrategy: { admit: () => ({ allowed: true }) },
          scriptRunTools: { tools: 'full', scope: 'all' },
        });
        this.setConnectionContext({
          kind: 'injected',
          connection: sapConnection('c', 'U'),
        });
        this.registerHandlers(ownRegistry('full'));
      }
    }
    const client = await clientOf(new Strategic());
    try {
      const names = namesOf((await client.list()).tools);
      for (const name of [...FULL, ...COMPACT]) {
        assert.equal(names.includes(name), false, name);
      }
    } finally {
      await client.close();
    }
  });

  it('beside a registry that carries them (a shipped set): each listed once, as the set says', async () => {
    const { owner } = ownerStand();
    const names = namesOf(
      await listed(
        embedded({
          scriptRuns: { owner, tools: 'compact', scope: 'reads' },
          handlersRegistry: registryOf(fullToolSet, 'stdio', {
            dataTools: false,
          }),
        }),
      ),
    );
    for (const name of FULL) {
      assert.equal(names.filter((each) => each === name).length, 1, name);
    }
    for (const name of COMPACT) assert.equal(names.includes(name), false);
  });
});

describe('an embedder’s principal', () => {
  it('is the owner’s user: client "", the system the connection’s', async () => {
    const { owner, listed: asked } = ownerStand();
    const client = await clientOf(
      embedded({
        scriptRuns: { owner, tools: 'full', scope: 'all' },
        scriptRunPrincipal: 'ALICE',
      }),
    );
    try {
      const answer = await client.call('GetScriptRun', {});
      assert.equal(answer.isError, false);
      assert.equal(asked.length, 1);
      assert.equal(asked[0]?.user, 'ALICE');
      assert.equal(asked[0]?.client, '');
      assert.equal(typeof asked[0]?.system, 'string');
    } finally {
      await client.close();
    }
  });

  it('absent: the start is refused script_owner_unknown, nothing reserved', async () => {
    const { owner, events } = ownerStand();
    const client = await clientOf(
      embedded({ scriptRuns: { owner, tools: 'full', scope: 'all' } }),
    );
    try {
      const answer = await client.call('RunScript', { script: 'return 1' });
      assert.equal(answer.isError, true);
      assert.equal(answer.payload.error, 'script_owner_unknown');
      assert.equal(events.includes('reserve'), false);
    } finally {
      await client.close();
    }
  });

  it('a run started on one instance is read on another of the same principal, not on another principal’s', async () => {
    const stand = ownerStand();
    const starting = await clientOf(
      embedded({
        scriptRuns: { owner: stand.owner, tools: 'full', scope: 'all' },
        scriptRunPrincipal: 'ALICE',
      }),
    );
    const same = await clientOf(
      embedded({
        scriptRuns: { owner: stand.owner, tools: 'full', scope: 'all' },
        scriptRunPrincipal: 'ALICE',
      }),
    );
    const other = await clientOf(
      embedded({
        scriptRuns: { owner: stand.owner, tools: 'full', scope: 'all' },
        scriptRunPrincipal: 'BOB',
      }),
    );
    try {
      const answer = starting.call('RunScript', { script: 'return 1' });
      await until(() => stand.runner.children.length > 0);
      (stand.runner.children[0] as FakeChild).ready();
      const handle = String((await answer).payload.handle);
      const read = await same.call('GetScriptRun', { handle });
      assert.equal(read.isError, false);
      assert.equal(read.payload.handle, handle);
      const foreign = await other.call('GetScriptRun', { handle });
      assert.equal(foreign.isError, true);
      assert.equal(foreign.payload.error, 'script_run_not_available');
      // The embedder's shutdown: every child killed.
      stand.owner.killAll();
      const child = stand.runner.children[0] as FakeChild;
      assert.ok(child.kills.includes('SIGKILL'));
      await until(() => stand.owner.liveChildren() === 0);
    } finally {
      await Promise.all([starting.close(), same.close(), other.close()]);
    }
  });
});

describe('the deprecated scriptRuns beside a registry that carries script runs', () => {
  const WARN =
    'scriptRuns is deprecated and not read: the registry carries the script runs of its HandlerExporter';

  /** A logger that keeps its `warn` lines. */
  function warnings() {
    const lines: string[] = [];
    return {
      lines,
      logger: {
        ...noopLogger,
        warn: (message: string) => {
          lines.push(message);
        },
      },
    };
  }

  function exporterRegistry(
    owner: ScriptRunOwner,
    deniedActions: ReturnType<typeof parseDeniedEntry>[] = [],
  ) {
    return new HandlerExporter({
      systemType: 'onprem',
      deniedActions,
      scriptRuns: { owner, tools: { admit: () => ({ allowed: true }) } },
    }).createRegistry();
  }

  it('alone: as 26.2.0, no warn line', async () => {
    const { owner } = ownerStand();
    const { lines, logger } = warnings();
    const names = namesOf(
      await listed(
        embedded({
          scriptRuns: { owner, tools: 'full', scope: 'all' },
          logger,
        }),
      ),
    );
    for (const name of FULL) assert.ok(names.includes(name), name);
    assert.deepEqual(lines, []);
  });

  it("both given: the registry's owner is used, the warn line written once", async () => {
    const registryStand = ownerStand();
    const legacyStand = ownerStand();
    const { lines, logger } = warnings();
    const client = await clientOf(
      embedded({
        handlersRegistry: exporterRegistry(registryStand.owner),
        scriptRuns: {
          owner: legacyStand.owner,
          tools: 'compact',
          scope: 'reads',
        },
        scriptRunPrincipal: 'ALICE',
        logger,
      }),
    );
    try {
      const names = namesOf((await client.list()).tools);
      for (const name of FULL) {
        assert.equal(names.filter((each) => each === name).length, 1, name);
      }
      for (const name of COMPACT) assert.equal(names.includes(name), false);
      const answer = await client.call('GetScriptRun', {});
      assert.equal(answer.isError, false);
      assert.equal(registryStand.listed.length, 1);
      assert.equal(registryStand.listed[0]?.user, 'ALICE');
      assert.deepEqual(legacyStand.listed, []);
      assert.deepEqual(lines, [WARN]);
    } finally {
      await client.close();
    }
  });

  it('both given and the three denied in the exporter: none listed, no fallback to the deprecated option', async () => {
    const registryStand = ownerStand();
    const legacyStand = ownerStand();
    const { lines, logger } = warnings();
    const names = namesOf(
      await listed(
        embedded({
          handlersRegistry: exporterRegistry(registryStand.owner, [
            parseDeniedEntry('RunScript', 'test'),
            parseDeniedEntry('StopScript', 'test'),
            parseDeniedEntry('GetScriptRun', 'test'),
          ]),
          scriptRuns: { owner: legacyStand.owner, tools: 'full', scope: 'all' },
          logger,
        }),
      ),
    );
    for (const name of [...FULL, ...COMPACT]) {
      assert.equal(names.includes(name), false, name);
    }
    assert.ok(names.includes('GetClass'));
    assert.deepEqual(lines, [WARN]);
  });
});

describe('the default registry', () => {
  it('without handlersRegistry: built before the base constructor, read once, and the one registered', async () => {
    const { owner } = ownerStand();
    const prototype = CompositeHandlersRegistry.prototype as unknown as {
      scriptRunConfiguration?: IHandlersRegistry['scriptRunConfiguration'];
    };
    const read: unknown[] = [];
    prototype.scriptRunConfiguration = function (this: unknown) {
      read.push(this);
      return { owner, tools: { admit: () => ({ allowed: true }) } };
    };
    try {
      const registered: IHandlersRegistry[] = [];
      class Recording extends EmbeddableMcpServer {
        /** The owner the base constructor was given. */
        get owner() {
          return this.scriptRunOwner;
        }
        protected override registerHandlers(registry: IHandlersRegistry) {
          registered.push(registry);
          super.registerHandlers(registry);
        }
      }
      const server = new Recording({
        connection: sapConnection('starting', 'EMBEDDED_SAP'),
        systemType: 'onprem',
      });
      assert.equal(read.length, 1);
      assert.equal(registered.length, 1);
      assert.equal(read[0], registered[0]);
      // The configuration reached the base constructor: read before it.
      assert.equal(server.owner, owner);
    } finally {
      delete prototype.scriptRunConfiguration;
    }
  });

  it('carries no script runs: the deprecated option decides', async () => {
    const { owner } = ownerStand();
    class Owned extends EmbeddableMcpServer {
      get owner() {
        return this.scriptRunOwner;
      }
    }
    const server = new Owned({
      connection: sapConnection('starting', 'EMBEDDED_SAP'),
      systemType: 'onprem',
      scriptRuns: { owner, tools: 'full', scope: 'all' },
    });
    assert.equal(server.owner, owner);
  });
});
