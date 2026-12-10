/**
 * The scope contract (issue #474): a store offers its scopes
 * (`IResourceStore.scopes`), WriteResource shows them as an optional
 * `scope` argument — the enum of their names, each name's description in
 * the schema — and passes `scope` to the store's `write` as given; the
 * reference's `scope` is the store's answer; a `ResourceRefused` is the
 * fixed refusal `resource_scope_refused`, never stating the store's reason;
 * a store offering none leaves WriteResource without `scope`; a malformed
 * set refuses the server's (and the exporter's) construction; two servers
 * over different stores each show their own scopes; a script's own
 * WriteResource carries `scope` the same way.
 *
 * Runs in `npm test`: in-memory stores, recording connections, a fake
 * runner child; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  MemoryResourceStore,
  standaloneResourceStore,
} from '../../../../server-runtime/src/resourceStore';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { RESOURCE_SCOPE_REFUSED_WORDS } from '../../../lib/auth/serverRefusal';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type { HandlerEntry } from '../../../lib/handlers/interfaces';
import { closeInstance } from '../../../lib/instanceClose';
import {
  type IResourceStore,
  RESOURCE_SCOPES_REFUSAL_WORDS,
  type ResourceInput,
  type ResourceReference,
  type ResourceRefused,
  type ResourceScopeInfo,
  type ResourceTooLarge,
} from '../../../lib/resources/index';
import type { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import type { SessionKey } from '../../../lib/state/sessionKeys';
import { LiveSessionKeys } from '../../../lib/state/sessionKeys';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import { recordingConnection } from '../../helpers/recordingConnection';
import { clientOf } from '../backgroundRuns/harness';
import {
  type FakeChild,
  type Stand,
  sapConnection,
  stand,
  until,
} from '../scriptRuns/runHarness';

afterEach(resetProcessLatchForTests);

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'mcp-test-resource-scopes-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const TWO_SCOPES: readonly ResourceScopeInfo[] = [
  {
    name: 'user',
    description: 'kept for the calling user across sessions',
    kinds: ['transfer', 'script', 'checkpoint'],
  },
  {
    name: 'team',
    description: 'shared with the team',
    kinds: ['checkpoint'],
  },
];

/**
 * A store that offers `scopes`, records every write's input and answers
 * `answer(input)` — a hub-like store of an embedder's own.
 */
class OfferingStore implements IResourceStore {
  readonly inputs: ResourceInput[] = [];
  private readonly memory = new MemoryResourceStore();

  constructor(
    readonly scopes: readonly ResourceScopeInfo[] | undefined,
    private readonly answer?: (
      input: ResourceInput,
      written: ResourceReference,
    ) => ResourceReference | ResourceRefused,
  ) {}

  async write(
    key: SessionKey,
    input: ResourceInput,
  ): Promise<ResourceReference | ResourceTooLarge | ResourceRefused> {
    this.inputs.push(input);
    const written = await this.memory.write(key, input);
    if ('refused' in written || this.answer === undefined) return written;
    return this.answer(input, written);
  }

  read(key: SessionKey | undefined, uri: string) {
    return this.memory.read(key, uri);
  }

  list(key: SessionKey | undefined) {
    return this.memory.list(key);
  }

  discard(key: SessionKey | undefined, uri: string) {
    return this.memory.discard(key, uri);
  }

  endSession(key: SessionKey) {
    return this.memory.endSession(key);
  }
}

/** A script-run owner over `resources`, as the launchers build one. */
function ownerWith(resources: IResourceStore): ScriptRunOwner {
  return Object.assign(stand().owner, { resources });
}

function serverOver(resources: IResourceStore): EmbeddableMcpServer {
  const owner = ownerWith(resources);
  return new EmbeddableMcpServer({
    connection: recordingConnection(),
    systemType: 'onprem',
    scriptRunPrincipal: 'ALICE',
    handlersRegistry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
    scriptRuns: { owner, tools: 'full', scope: 'all' },
    liveSessionKeys: new LiveSessionKeys({ stores: [resources] }),
  });
}

/** One instance over `resources` and a client of it. */
async function servedOver(resources: IResourceStore) {
  const server = serverOver(resources);
  const client = await clientOf(server);
  return {
    ...client,
    /** WriteResource's listed input schema. */
    async writeSchema() {
      const { tools } = await client.list();
      const tool = tools.find((listed) => listed.name === 'WriteResource');
      assert.ok(tool !== undefined, 'WriteResource is listed');
      return tool.inputSchema;
    },
    close: async () => {
      await client.close();
      await closeInstance(server);
    },
  };
}

/** The `scope` property of a listed schema, as JSON Schema data. */
function scopeProperty(schema: {
  properties?: Record<string, object> | undefined;
}): {
  enum?: unknown;
  description?: unknown;
  type?: unknown;
} {
  const property = schema.properties?.scope;
  assert.ok(property !== undefined, 'scope is listed');
  return property;
}

describe('WriteResource shows the scopes the store offers', () => {
  it('a store offering two scopes: an optional scope argument, the enum of their names, each description', async () => {
    const served = await servedOver(new OfferingStore(TWO_SCOPES));
    try {
      const schema = await served.writeSchema();
      const scope = scopeProperty(schema);
      assert.deepEqual(scope.enum, ['user', 'team']);
      assert.equal(scope.type, 'string');
      assert.equal(
        scope.description,
        'Where the resource is kept; absent, the server chooses. user: kept for the calling user across sessions; team: shared with the team',
      );
      assert.equal(schema.required?.includes('scope') ?? false, false);
    } finally {
      await served.close();
    }
  });

  it('a store offering none, or an empty list: no scope argument, the schema of a store without scopes', async () => {
    const plain = await servedOver(new MemoryResourceStore());
    const absent = await servedOver(new OfferingStore(undefined));
    const empty = await servedOver(new OfferingStore([]));
    try {
      const today = await plain.writeSchema();
      assert.deepEqual(Object.keys(today.properties ?? {}), [
        'kind',
        'text',
        'mime_type',
      ]);
      assert.deepEqual(await absent.writeSchema(), today);
      assert.deepEqual(await empty.writeSchema(), today);
    } finally {
      await plain.close();
      await absent.close();
      await empty.close();
    }
  });

  it('two servers over different stores each show their own scopes', async () => {
    const hub = await servedOver(new OfferingStore(TWO_SCOPES));
    const ours = await servedOver(
      standaloneResourceStore({ directory: join(root, 'dir') }),
    );
    try {
      assert.deepEqual(scopeProperty(await hub.writeSchema()).enum, [
        'user',
        'team',
      ]);
      assert.deepEqual(scopeProperty(await ours.writeSchema()).enum, [
        'session',
        'global',
      ]);
    } finally {
      await hub.close();
      await ours.close();
    }
  });
});

describe('WriteResource passes scope through and maps the refusal', () => {
  it("scope reaches the store's write as given; the reference's scope is the store's answer", async () => {
    const store = new OfferingStore(TWO_SCOPES, (_input, written) => ({
      ...written,
      scope: 'elsewhere',
    }));
    const served = await servedOver(store);
    try {
      const write = await served.call('WriteResource', {
        kind: 'checkpoint',
        text: 'x',
        scope: 'team',
      });
      assert.equal(write.isError, false);
      assert.equal(write.payload.scope, 'elsewhere');
      assert.equal(store.inputs.at(-1)?.scope, 'team');
      await served.call('WriteResource', { text: 'y' });
      assert.equal(store.inputs.at(-1)?.scope, undefined);
    } finally {
      await served.close();
    }
  });

  it('a scope the store does not offer is refused by the schema before the store is asked', async () => {
    const store = new OfferingStore(TWO_SCOPES);
    const served = await servedOver(store);
    try {
      const write = await served.call('WriteResource', {
        text: 'x',
        scope: 'nowhere',
      });
      assert.equal(write.isError, true);
      assert.equal(store.inputs.length, 0);
    } finally {
      await served.close();
    }
  });

  it("ResourceRefused is the fixed refusal resource_scope_refused; the store's reason is never stated", async () => {
    const reason = 'REASON-ONLY-THE-STORE-KNOWS';
    const store = new OfferingStore(TWO_SCOPES, (input) => {
      const refused = { refused: 'scope' as const, scope: 'user', reason };
      assert.equal(input.scope, 'user');
      return refused;
    });
    const served = await servedOver(store);
    try {
      const write = await served.call('WriteResource', {
        text: 'x',
        scope: 'user',
      });
      assert.equal(write.isError, true);
      assert.equal(write.payload.error, 'resource_scope_refused');
      assert.equal(write.payload.message, RESOURCE_SCOPE_REFUSED_WORDS);
      assert.equal(JSON.stringify(write.payload).includes(reason), false);
    } finally {
      await served.close();
    }
  });
});

describe('a malformed set of scopes refuses the construction', () => {
  const malformed: Record<string, unknown> = {
    'a duplicate name': [
      { name: 'user', description: 'one', kinds: ['transfer'] },
      { name: 'user', description: 'two', kinds: ['script'] },
    ],
    'an empty name': [{ name: '', description: 'none', kinds: ['transfer'] }],
    'an unknown kind': [
      { name: 'user', description: 'one', kinds: ['transfer', 'archive'] },
    ],
    'a name that is not a string': [
      { name: 7, description: 'seven', kinds: [] },
    ],
    'a description that is not a string': [
      { name: 'user', kinds: ['transfer'] },
    ],
    'not a list': { name: 'user', description: 'one', kinds: ['transfer'] },
  };
  /** A store whose `scopes` is `scopes`, as an embedder's value outside the types. */
  const storeOffering = (scopes: unknown): IResourceStore =>
    Object.defineProperty(new MemoryResourceStore(), 'scopes', {
      value: scopes,
    });
  const refused = (thrown: unknown) =>
    thrown instanceof TypeError &&
    thrown.message === RESOURCE_SCOPES_REFUSAL_WORDS;

  for (const [what, scopes] of Object.entries(malformed)) {
    it(`${what}: the server and the exporter are refused in fixed words`, () => {
      assert.throws(() => serverOver(storeOffering(scopes)), refused);
      const s = stand();
      Object.assign(s.owner, { resources: storeOffering(scopes) });
      assert.throws(() => exporterOf(s), refused);
    });
  }

  it('a well-formed set builds both', () => {
    assert.doesNotThrow(() => serverOver(new OfferingStore(TWO_SCOPES)));
    const s = stand();
    Object.assign(s.owner, { resources: new OfferingStore(TWO_SCOPES) });
    assert.doesNotThrow(() => exporterOf(s));
  });
});

// ---- the exporter and a script's own call ----

function exporterOf(s: Stand): HandlerExporter {
  return new HandlerExporter({
    systemType: 'onprem',
    scriptRuns: {
      owner: s.owner,
      tools: { admit: () => ({ allowed: true }) },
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

/** The answer the child got to its call `id`. */
async function answerTo(
  child: FakeChild,
  id: number,
): Promise<{ content: { text: string }[]; isError?: boolean }> {
  let found: { content: { text: string }[]; isError?: boolean } | undefined;
  await until(() => {
    for (const message of child.sent) {
      if (message.type === 'answer' && message.id === id) {
        found = message.result;
        return true;
      }
    }
    return false;
  });
  assert.ok(found !== undefined);
  return found;
}

describe('the exporter and script runs carry scope the same way', () => {
  it("the exporter's WriteResource lists the store's scopes and passes scope through", async () => {
    const s = stand();
    const store = new OfferingStore(TWO_SCOPES);
    Object.assign(s.owner, { resources: store });
    const entries = exporterOf(s).getHandlerEntries();
    const write = entries.find(
      (entry) => entry.toolDefinition.name === 'WriteResource',
    );
    assert.ok(write !== undefined);
    assert.ok('scope' in write.toolDefinition.inputSchema.shape);
    await caller(entries)('WriteResource', {
      kind: 'checkpoint',
      text: 'x',
      scope: 'team',
    });
    assert.equal(store.inputs.at(-1)?.scope, 'team');
  });

  it("a script's own WriteResource carries scope to the store; a refusal reaches the script in fixed words", async () => {
    const s = stand();
    const store = new OfferingStore(TWO_SCOPES, (input, written) =>
      input.scope === 'team' ? { refused: 'scope', scope: 'team' } : written,
    );
    Object.assign(s.owner, { resources: store });
    const call = caller(exporterOf(s).getHandlerEntries());
    const before = s.runner.children.length;
    const answer = call('RunScript', { script: 'return 1' });
    await until(() => s.runner.children.length === before + 1);
    const child = s.runner.children[before];
    assert.ok(child !== undefined);
    child.ready();
    await answer;
    child.call(1, 'WriteResource', { text: 'x', scope: 'user' });
    const written = await answerTo(child, 1);
    assert.notEqual(written.isError, true, written.content[0]?.text);
    assert.equal(store.inputs.at(-1)?.scope, 'user');
    child.call(2, 'WriteResource', {
      kind: 'checkpoint',
      text: 'x',
      scope: 'team',
    });
    const refused = await answerTo(child, 2);
    assert.equal(refused.isError, true);
    assert.ok(
      refused.content[0]?.text.includes(RESOURCE_SCOPE_REFUSED_WORDS),
      refused.content[0]?.text,
    );
    child.done(1);
  });
});
