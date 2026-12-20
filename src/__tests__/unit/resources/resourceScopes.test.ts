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
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  MemoryResourceStore,
  standaloneResourceStore,
} from '../../../../server-runtime/src/resourceStore';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  RESOURCE_SCOPE_REFUSED_WORDS,
  resourceKindMissingWords,
  resourceKindNotKeptWords,
} from '../../../lib/auth/serverRefusal';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type { HandlerEntry } from '../../../lib/handlers/interfaces';
import { closeInstance } from '../../../lib/instanceClose';
import {
  type IResourceStore,
  offeredResourceScopes,
  RESOURCE_KINDS,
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
import { documentOf, OWN_GUIDE } from '../../helpers/ownDocuments';
import { recordingConnection } from '../../helpers/recordingConnection';
import { TestMcpServer } from '../../helpers/TestMcpServer';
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

/** One scope that takes every kind. */
const EVERY_KIND: readonly ResourceScopeInfo[] = [
  { name: 'user', description: 'the user', kinds: RESOURCE_KINDS },
];

/** How an `OfferingStore` answers a write: its decision, taken before anything is kept. */
interface Decision {
  /** Refuse the write (nothing kept), with this extra field the store alone knows. */
  readonly refuses?: (input: ResourceInput) => string | undefined;
  /** The scope the store answers for a write it kept. */
  readonly answers?: string;
}

/**
 * A store that offers `scopes`, records every write's input and decides on
 * it before keeping anything — a hub-like store of an embedder's own.
 */
class OfferingStore implements IResourceStore {
  readonly inputs: ResourceInput[] = [];
  private readonly memory = new MemoryResourceStore();

  constructor(
    readonly scopes: readonly ResourceScopeInfo[] | undefined,
    private readonly decision: Decision = {},
  ) {}

  async write(
    key: SessionKey,
    input: ResourceInput,
  ): Promise<ResourceReference | ResourceTooLarge | ResourceRefused> {
    this.inputs.push(input);
    const reason = this.decision.refuses?.(input);
    if (reason !== undefined) {
      // Only the store knows why: the reason rides along, unread.
      const refused = {
        refused: 'scope' as const,
        scope: input.scope ?? '',
        reason,
      };
      return refused;
    }
    const written = await this.memory.write(key, input);
    if ('refused' in written || this.decision.answers === undefined) {
      return written;
    }
    return { ...written, scope: this.decision.answers };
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

/** A store with a URI form of its own, unrelated to this project's servers'. */
class HubStore implements IResourceStore {
  readonly scopes: readonly ResourceScopeInfo[] = [
    { name: 'user', description: 'kept for the user', kinds: ['transfer'] },
  ];
  readonly asked: string[] = [];
  private readonly records = new Map<
    string,
    ResourceReference & { text: string }
  >();

  async write(_key: SessionKey, input: ResourceInput) {
    this.asked.push(`write ${input.text}`);
    const uri = `hub://u/${this.records.size + 1}`;
    const record = {
      uri,
      kind: input.kind,
      scope: input.scope ?? 'user',
      mime_type: 'text/plain',
      bytes: input.text.length,
      text: input.text,
    };
    this.records.set(uri, record);
    const { text: _text, ...reference } = record;
    return reference;
  }

  async read(_key: SessionKey | undefined, uri: string) {
    this.asked.push(`read ${uri}`);
    return this.records.get(uri);
  }

  async list() {
    this.asked.push('list');
    return [...this.records.values()].map(
      ({ text: _text, ...reference }) => reference,
    );
  }

  async discard(_key: SessionKey | undefined, uri: string) {
    this.asked.push(`discard ${uri}`);
    return this.records.delete(uri);
  }

  async endSession() {}
}

/** A script-run owner over `resources`, as the launchers build one. */
function ownerWith(resources: IResourceStore): ScriptRunOwner {
  return Object.assign(stand().owner, { resources });
}

function serverOver(resources: IResourceStore): TestMcpServer {
  const owner = ownerWith(resources);
  return new TestMcpServer({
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
    /** The names of the listed tools. */
    async toolNames() {
      return (await client.list()).tools.map((tool) => tool.name);
    },
    /** The listed input schema of a writing tool. */
    async writeSchema(name: 'WriteResource' | 'WriteScript' = 'WriteResource') {
      const { tools } = await client.list();
      const tool = tools.find((listed) => listed.name === name);
      assert.ok(tool !== undefined, `${name} is listed`);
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
        'description',
      ]);
      assert.deepEqual(await absent.writeSchema(), today);
      assert.deepEqual(await empty.writeSchema(), today);
    } finally {
      await plain.close();
      await absent.close();
      await empty.close();
    }
  });

  it("the store's scopes are read once, at construction: a later change to them lists nothing new", async () => {
    let reads = 0;
    const offered: ResourceScopeInfo[] = [
      { name: 'user', description: 'kept for the user', kinds: ['transfer'] },
    ];
    const store = new MemoryResourceStore();
    Object.defineProperty(store, 'scopes', {
      get: () => {
        reads += 1;
        return offered;
      },
    });
    const served = await servedOver(store);
    try {
      offered.push({ name: 'later', description: 'added', kinds: [] });
      const first = offered[0];
      assert.ok(first !== undefined);
      offered[0] = { ...first, description: 'changed' };
      const scope = scopeProperty(await served.writeSchema());
      assert.deepEqual(scope.enum, ['user']);
      assert.ok(String(scope.description).includes('kept for the user'));
      await served.writeSchema();
      assert.equal(reads, 1);
    } finally {
      await served.close();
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

describe('WriteScript takes scope as WriteResource does', () => {
  /** Two scopes that take a script, and one that does not. */
  const SCRIPTS: readonly ResourceScopeInfo[] = [
    { name: 'user', description: 'kept for the user', kinds: ['script'] },
    { name: 'notes', description: 'for notes', kinds: ['checkpoint'] },
    { name: 'team', description: 'shared', kinds: ['script', 'guide'] },
  ];

  it("where the store has more than one: WriteResource's words and values, and the store is asked for the one named", async () => {
    const store = standaloneResourceStore({ directory: join(root, 'two') });
    const served = await servedOver(store);
    try {
      const scope = scopeProperty(await served.writeSchema('WriteScript'));
      assert.deepEqual(scope, scopeProperty(await served.writeSchema()));
      assert.deepEqual(scope.enum, ['session', 'global']);
      for (const [given, kept] of [
        [{}, 'global'],
        [{ scope: 'global' }, 'global'],
        [{ scope: 'session' }, 'session'],
      ] as const) {
        const write = await served.call('WriteScript', {
          script: 'return 1',
          ...given,
        });
        assert.equal(write.isError, false, JSON.stringify(write.payload));
        assert.equal(write.payload.scope, kept);
      }
      const unknown = await served.call('WriteScript', {
        script: 'return 1',
        scope: 'elsewhere',
      });
      assert.equal(unknown.isError, true);
    } finally {
      await served.close();
    }
  });

  it('only the scopes that take a script are offered; a scope the store refuses is refused in the fixed words', async () => {
    const store = new OfferingStore(SCRIPTS, {
      refuses: ({ scope }) => (scope === 'team' ? 'no team' : undefined),
    });
    const served = await servedOver(store);
    try {
      const scope = scopeProperty(await served.writeSchema('WriteScript'));
      assert.deepEqual(scope.enum, ['user', 'team']);
      assert.equal(String(scope.description).includes('notes'), false);
      const refused = await served.call('WriteScript', {
        script: 'return 1',
        scope: 'team',
      });
      assert.equal(refused.isError, true);
      assert.ok(
        JSON.stringify(refused.payload).includes(RESOURCE_SCOPE_REFUSED_WORDS),
      );
      assert.equal(store.inputs[0]?.scope, 'team');
    } finally {
      await served.close();
    }
  });

  it('where the store has one, or names none, there is no scope argument and none is passed', async () => {
    for (const scopes of [undefined, EVERY_KIND]) {
      const store = new OfferingStore(scopes);
      const served = await servedOver(store);
      try {
        const schema = await served.writeSchema('WriteScript');
        assert.deepEqual(Object.keys(schema.properties ?? {}), [
          'script',
          'description',
        ]);
        await served.call('WriteScript', { script: 'return 1' });
        assert.ok(store.inputs[0] !== undefined);
        assert.equal('scope' in store.inputs[0], false);
      } finally {
        await served.close();
      }
    }
  });
});

describe('both writing tools say where a text is kept and what a change is', () => {
  /** Everything the listed schema of `name` says. */
  const wordsOf = async (
    store: IResourceStore,
    name: 'WriteResource' | 'WriteScript',
  ): Promise<string> => {
    const served = await servedOver(store);
    try {
      const { properties = {} } = await served.writeSchema(name);
      return Object.values(properties)
        .map((property) => String(Reflect.get(property, 'description')))
        .join('\n');
    } finally {
      await served.close();
    }
  };

  it('the answer gives the URI and a change is a new copy, whatever the store', async () => {
    for (const store of [
      new OfferingStore(undefined),
      new OfferingStore(EVERY_KIND),
      new OfferingStore(TWO_SCOPES),
    ]) {
      for (const name of ['WriteResource', 'WriteScript'] as const) {
        const words = await wordsOf(store, name);
        assert.ok(
          words.includes(
            'The answer gives its URI. A change is written as a new copy with a URI of its own.',
          ),
          `${name}: ${words}`,
        );
      }
    }
  });

  it("where it is kept is in the store's words; only a store without scopes leaves it unsaid", async () => {
    const UNSAID = "Where it is kept is the server's store's.";
    for (const name of ['WriteResource', 'WriteScript'] as const) {
      const one = await wordsOf(new OfferingStore(EVERY_KIND), name);
      assert.ok(one.includes('the user'), `${name}: ${one}`);
      assert.equal(one.includes(UNSAID), false, name);
      const two = await wordsOf(
        standaloneResourceStore({ directory: join(root, 'words') }),
        name,
      );
      for (const scope of ['session: kept for', 'global: kept on']) {
        assert.ok(two.includes(scope), `${name}: ${two}`);
      }
      assert.equal(two.includes(UNSAID), false, name);
      const none = await wordsOf(new OfferingStore(undefined), name);
      assert.ok(none.includes(UNSAID), `${name}: ${none}`);
    }
  });
});

describe('WriteResource passes scope through and maps the refusal', () => {
  it("scope reaches the store's write as given; the reference's scope is the store's answer", async () => {
    const store = new OfferingStore(TWO_SCOPES, { answers: 'elsewhere' });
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

  it('the library refuses nothing itself: a kind the named scope does not list reaches the store, which decides', async () => {
    // `team` lists checkpoint only; the store keeps a transfer there anyway.
    const store = new OfferingStore(TWO_SCOPES, { answers: 'team' });
    const served = await servedOver(store);
    try {
      const write = await served.call('WriteResource', {
        kind: 'transfer',
        text: 'x',
        scope: 'team',
      });
      assert.equal(write.isError, false, JSON.stringify(write.payload));
      assert.equal(write.payload.scope, 'team');
      assert.equal(write.payload.kind, 'transfer');
      assert.deepEqual(
        store.inputs.map((input) => [input.kind, input.scope]),
        [['transfer', 'team']],
      );
    } finally {
      await served.close();
    }
  });

  it("the library parses no URI: a store's own URI form is written, listed, read and discarded unchanged", async () => {
    const store = new HubStore();
    const served = await servedOver(store);
    try {
      const write = await served.call('WriteResource', {
        text: 'hub text',
        scope: 'user',
      });
      assert.equal(write.isError, false, JSON.stringify(write.payload));
      assert.equal(write.payload.uri, 'hub://u/1');
      assert.equal(write.payload.scope, 'user');
      assert.deepEqual(
        (await served.call('ListResources', {})).payload.resources,
        [write.payload],
      );
      const read = await served.call('ReadResource', { uri: 'hub://u/1' });
      assert.equal(read.isError, false, JSON.stringify(read.payload));
      assert.equal(read.payload.text, 'hub text');
      const discarded = await served.call('DiscardResource', {
        uri: 'hub://u/1',
      });
      assert.equal(discarded.payload.discarded, 'hub://u/1');
      assert.deepEqual(store.asked, [
        'write hub text',
        'list',
        'read hub://u/1',
        'discard hub://u/1',
      ]);
    } finally {
      await served.close();
    }
  });

  it('guide, profile and prompt reach the store as given; a store refusing the kind is answered as refused, nothing kept', async () => {
    const taking = new OfferingStore(EVERY_KIND);
    const refusing = new OfferingStore(EVERY_KIND, {
      refuses: (input) =>
        ['transfer', 'script', 'checkpoint'].includes(input.kind)
          ? undefined
          : 'a kind of later releases',
    });
    const one = await servedOver(taking);
    const other = await servedOver(refusing);
    try {
      for (const kind of ['guide', 'profile', 'prompt'] as const) {
        const args = { kind, text: documentOf(kind) };
        const write = await one.call('WriteResource', args);
        assert.equal(write.isError, false, JSON.stringify(write.payload));
        assert.equal(write.payload.kind, kind);
        assert.equal(taking.inputs.at(-1)?.kind, kind);
        const refused = await other.call('WriteResource', args);
        assert.equal(refused.isError, true);
        assert.equal(refused.payload.error, 'resource_scope_refused');
        assert.equal(refused.payload.message, RESOURCE_SCOPE_REFUSED_WORDS);
        // The call named no scope, so the words speak of none it asked for.
        const words = String(refused.payload.message);
        for (const stated of ['asked', 'requested', 'given', 'named']) {
          assert.equal(words.includes(stated), false, words);
        }
      }
      const { payload } = await other.call('ListResources', {});
      assert.deepEqual(payload.resources, []);
      const kept = await other.call('WriteResource', {
        kind: 'checkpoint',
        text: 'x',
      });
      assert.equal(kept.isError, false, JSON.stringify(kept.payload));
    } finally {
      await one.close();
      await other.close();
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
    const store = new OfferingStore(TWO_SCOPES, {
      refuses: (input) => (input.scope === 'user' ? reason : undefined),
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
      assert.equal(store.inputs.at(-1)?.scope, 'user');
      // The store refused before keeping anything.
      assert.deepEqual(
        (await served.call('ListResources', {})).payload.resources,
        [],
      );
    } finally {
      await served.close();
    }
  });
});

describe('a store is asked only for the kinds its scopes list', () => {
  const LISTED: readonly ResourceScopeInfo[] = [
    { name: 'a', description: 'a', kinds: ['prompt', 'checkpoint'] },
    { name: 'b', description: 'b', kinds: ['checkpoint', 'guide'] },
  ];
  const KEPT = ['checkpoint', 'guide', 'prompt'] as const;

  /** The `kind` property of WriteResource's listed schema, as JSON Schema data. */
  async function kindProperty(served: Awaited<ReturnType<typeof servedOver>>) {
    const schema = await served.writeSchema();
    const kind: { enum?: unknown; default?: unknown } | undefined =
      schema.properties?.kind;
    assert.ok(kind !== undefined);
    return { enum: kind.enum, default: kind.default };
  }

  it('the kinds of every scope together are offered and written; any other is refused in words, the store not asked; WriteScript is not served', async () => {
    const store = new OfferingStore(LISTED);
    const served = await servedOver(store);
    try {
      const kind = await kindProperty(served);
      assert.deepEqual(kind.enum, KEPT);
      assert.equal(kind.default, undefined);
      for (const other of ['transfer', 'script', 'profile']) {
        const refused = await served.call('WriteResource', {
          kind: other,
          text: 'x',
        });
        assert.equal(refused.isError, true);
        const text = JSON.stringify(refused.payload);
        assert.ok(text.includes(resourceKindNotKeptWords(KEPT)), text);
      }
      const missing = await served.call('WriteResource', { text: 'x' });
      assert.equal(missing.isError, true);
      const missingWords = JSON.stringify(missing.payload);
      assert.ok(
        missingWords.includes(resourceKindMissingWords(KEPT)),
        missingWords,
      );
      assert.equal(missingWords.includes('keeps no resource'), false);
      const names = await served.toolNames();
      assert.equal(names.includes('WriteResource'), true);
      assert.equal(names.includes('WriteScript'), false);
      const script = await served.call('WriteScript', { script: 'return 1' });
      assert.equal(script.isError, true);
      assert.equal(store.inputs.length, 0);
      for (const kept of KEPT) {
        const write = await served.call('WriteResource', {
          kind: kept,
          text: documentOf(kept),
        });
        assert.equal(write.isError, false, JSON.stringify(write.payload));
      }
      assert.deepEqual(
        store.inputs.map((input) => input.kind),
        KEPT,
      );
    } finally {
      await served.close();
    }
  });

  it('scopes that list no kind offer none: neither write tool is served, by the server or the exporter; the rest are', async () => {
    const store = new OfferingStore([
      { name: 'db', description: 'a database', kinds: [] },
    ]);
    const served = await servedOver(store);
    try {
      const names = await served.toolNames();
      for (const name of ['WriteResource', 'WriteScript']) {
        assert.equal(names.includes(name), false, name);
        const write = await served.call(name, {
          kind: 'prompt',
          text: 'x',
          script: 'return 1',
          scope: 'db',
        });
        assert.equal(write.isError, true);
      }
      for (const name of ['ReadResource', 'ListResources', 'DiscardResource']) {
        assert.equal(names.includes(name), true, name);
      }
    } finally {
      await served.close();
    }
    const s = stand();
    Object.assign(s.owner, { resources: store });
    const handed = exporterOf(s)
      .getHandlerEntries()
      .map((entry) => entry.toolDefinition.name);
    assert.equal(handed.includes('WriteResource'), false);
    assert.equal(handed.includes('WriteScript'), false);
    assert.equal(handed.includes('ReadResource'), true);
    assert.equal(store.inputs.length, 0);
  });

  for (const [label, scopes] of [
    ['without scopes', undefined],
    ['with an empty list of scopes', []],
  ] as const) {
    it(`a store ${label} is offered and asked for every kind`, async () => {
      const store = new OfferingStore(scopes);
      const served = await servedOver(store);
      try {
        assert.deepEqual((await kindProperty(served)).enum, RESOURCE_KINDS);
        for (const kind of RESOURCE_KINDS) {
          const write = await served.call('WriteResource', {
            kind,
            text: documentOf(kind),
          });
          assert.equal(write.payload.kind, kind);
        }
        assert.equal(store.inputs.length, RESOURCE_KINDS.length);
      } finally {
        await served.close();
      }
    });
  }

  it("a script's own WriteResource and the exporter's refuse the same, the store not asked", async () => {
    const s = stand();
    const store = new OfferingStore(LISTED);
    Object.assign(s.owner, { resources: store });
    const call = caller(exporterOf(s).getHandlerEntries());
    await assert.rejects(
      async () => call('WriteResource', { kind: 'profile', text: 'x' }),
      (error) =>
        error instanceof Error &&
        error.message.includes(resourceKindNotKeptWords(KEPT)),
    );
    const before = s.runner.children.length;
    const answer = call('RunScript', { script: 'return 1', wait: false });
    await until(() => s.runner.children.length === before + 1);
    const child = s.runner.children[before];
    assert.ok(child !== undefined);
    child.ready();
    await answer;
    child.call(1, 'WriteResource', { kind: 'profile', text: 'x' });
    const refused = await answerTo(child, 1);
    assert.equal(refused.isError, true);
    const text = refused.content[0]?.text ?? '';
    assert.ok(text.includes(resourceKindNotKeptWords(KEPT)), text);
    assert.equal(store.inputs.length, 0);
    child.done(1);
  });

  it("our launchers' store offers every kind, transfer by default", async () => {
    const served = await servedOver(standaloneResourceStore());
    try {
      const kind = await kindProperty(served);
      assert.deepEqual(kind.enum, RESOURCE_KINDS);
      assert.equal(kind.default, 'transfer');
    } finally {
      await served.close();
    }
  });

  it('a first write into a read-only directory is refused in the usual words; the old records stay readable', async () => {
    // Permissions do not hold for root.
    if (process.platform === 'win32' || process.getuid?.() === 0) return;
    const seeding = await servedOver(
      standaloneResourceStore({ directory: root }),
    );
    let uri: unknown;
    try {
      uri = (await seeding.call('WriteScript', { script: 'return 26' })).payload
        .uri;
    } finally {
      await seeding.close();
    }
    await chmod(root, 0o500);
    const served = await servedOver(
      standaloneResourceStore({ directory: root }),
    );
    try {
      for (const kind of ['guide', 'profile', 'prompt'] as const) {
        const refused = await served.call('WriteResource', {
          kind,
          text: documentOf(kind),
        });
        assert.equal(refused.isError, true);
        assert.equal(refused.payload.error, 'resource_store_unavailable');
        assert.equal(
          refused.payload.message,
          'resource storage is unavailable or refused the operation',
        );
      }
      const read = await served.call('ReadResource', { uri });
      assert.equal(read.payload.text, 'return 26');
    } finally {
      await served.close();
      await chmod(root, 0o700);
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

  it('the snapshot is frozen whether scopes are absent, empty or offered', () => {
    for (const store of [
      new MemoryResourceStore(),
      new OfferingStore([]),
      new OfferingStore(TWO_SCOPES),
    ]) {
      assert.equal(Object.isFrozen(offeredResourceScopes(store)), true);
    }
  });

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
    const store = new OfferingStore([...EVERY_KIND, ...TWO_SCOPES.slice(1)], {
      refuses: (input) => (input.scope === 'team' ? 'not here' : undefined),
    });
    Object.assign(s.owner, { resources: store });
    const call = caller(exporterOf(s).getHandlerEntries());
    const before = s.runner.children.length;
    const answer = call('RunScript', { script: 'return 1', wait: false });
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
    const text = refused.content[0]?.text ?? '';
    assert.ok(text.includes(RESOURCE_SCOPE_REFUSED_WORDS), text);
    assert.ok(text.includes('resource_scope_refused'), text);
    child.call(3, 'WriteResource', { kind: 'guide', text: OWN_GUIDE });
    const guide = await answerTo(child, 3);
    assert.notEqual(guide.isError, true, guide.content[0]?.text);
    assert.equal(store.inputs.at(-1)?.kind, 'guide');
    child.done(1);
  });
});
