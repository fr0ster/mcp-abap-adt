/**
 * The one port to the resource store (spec §2.3, §2.4, §11 "Sessions" and
 * "In-flight"): `resourceTools` binds a store to one session key through
 * the live-key registry, so nothing reaches a bare store.
 *
 * - Under a live key every operation reaches the store with that key; a key
 *   that is not live (unknown, retired) is refused `state_unavailable`
 *   with the store never asked.
 * - Without a key (a call outside a long session) the store is asked with
 *   none; a write is refused `long_session_required`.
 * - A store's failure is `resource_store_unavailable`.
 * - A write of a kind not among the store's is refused
 *   `resource_kind_not_kept`, the store not asked.
 * - A write in flight when the session ends completes, and its record is
 *   dropped by the end; a global write in flight completes and stays.
 * - A script run's own resource calls go under the key captured at its
 *   start, and are refused once that session ended.
 *
 * Runs in `npm test`; temporary directories, nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { standaloneResourceStore } from '../../../../server-runtime/src/resourceStore';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  resourceKindNotKeptWords,
  serverRefusalOf,
} from '../../../lib/auth/serverRefusal';
import { closeInstance } from '../../../lib/instanceClose';
import {
  type IResourceStore,
  RESOURCE_KINDS,
  type ResourceInput,
} from '../../../lib/resources/index';
import { resourceTools } from '../../../lib/resources/port';
import {
  LiveSessionKeys,
  type SessionKey,
} from '../../../lib/state/sessionKeys';
import {
  defaultProfileRules,
  fullToolSet,
  registryOf,
} from '../../../lib/toolSet';
import { ownProfile } from '../../helpers/ownDocuments';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { deferred, sapConnection, stand } from '../scriptRuns/runHarness';

afterEach(resetProcessLatchForTests);

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'mcp-test-resource-port-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const refusalCode = (error: unknown) => serverRefusalOf(error)?.code;

/** A store that records the key of every operation it is asked. */
function recordingStore(inner: IResourceStore) {
  const asked: Array<[string, SessionKey | undefined]> = [];
  const store: IResourceStore = {
    write: (key, input) => {
      asked.push(['write', key]);
      return inner.write(key, input);
    },
    read: (key, uri) => {
      asked.push(['read', key]);
      return inner.read(key, uri);
    },
    list: (key) => {
      asked.push(['list', key]);
      return inner.list(key);
    },
    discard: (key, uri) => {
      asked.push(['discard', key]);
      return inner.discard(key, uri);
    },
    endSession: (key) => inner.endSession(key),
  };
  return { store, asked };
}

describe('the live-key port', () => {
  it('under a live key every operation reaches the store with that key', async () => {
    const keys = new LiveSessionKeys();
    const key = keys.begin();
    const { store, asked } = recordingStore(standaloneResourceStore());
    const tools = resourceTools({
      profileRules: defaultProfileRules('core'),
      store,
      kinds: RESOURCE_KINDS,
      keys,
      key,
    });
    const written = await tools.write({ kind: 'transfer', text: 't' });
    assert.equal((await tools.read(written.uri)).text, 't');
    assert.deepEqual(await tools.list(), [written]);
    assert.equal(await tools.discard(written.uri), written.uri);
    assert.deepEqual(asked, [
      ['write', key],
      ['read', key],
      ['list', key],
      // Whether a stored prompt needs it: its kind is read first.
      ['read', key],
      ['discard', key],
    ]);
  });

  it('an unknown and a retired key are refused state_unavailable for every operation; the store is never asked', async () => {
    const keys = new LiveSessionKeys();
    const retired = keys.begin();
    keys.retire(retired);
    const unknown = new LiveSessionKeys().begin();
    const { store, asked } = recordingStore(standaloneResourceStore());
    for (const key of [retired, unknown]) {
      const tools = resourceTools({
        profileRules: defaultProfileRules('core'),
        store,
        kinds: RESOURCE_KINDS,
        keys,
        key,
      });
      const uri = 'mcp-abap://resource/0123456789abcdef0123456789abcdef';
      for (const operation of [
        () => tools.write({ kind: 'transfer', text: 't' }),
        () => tools.read(uri),
        () => tools.list(),
        () => tools.discard(uri),
      ]) {
        await assert.rejects(
          operation(),
          (error) => refusalCode(error) === 'state_unavailable',
        );
      }
    }
    assert.deepEqual(asked, []);
  });

  it('a kind the store does not offer is refused resource_kind_not_kept; the store is never asked', async () => {
    const keys = new LiveSessionKeys();
    const { store, asked } = recordingStore(standaloneResourceStore());
    const key = keys.begin();
    const kinds = ['checkpoint', 'guide'] as const;
    const tools = resourceTools({
      profileRules: defaultProfileRules('core'),
      store,
      kinds,
      keys,
      key,
    });
    for (const kind of ['script', 'profile'] as const) {
      await assert.rejects(tools.write({ kind, text: 't' }), (error) => {
        const refusal = serverRefusalOf(error);
        assert.equal(refusal?.code, 'resource_kind_not_kept');
        assert.equal(refusal.words, resourceKindNotKeptWords(kinds));
        return true;
      });
    }
    assert.deepEqual(asked, []);
    assert.equal(
      (
        await tools.write({
          kind: 'guide',
          text: '---\nname: a\ndescription: b\n---\n',
        })
      ).kind,
      'guide',
    );
  });

  it('a write cancelled while a profile is judged by the stored ones is not made', async () => {
    const keys = new LiveSessionKeys();
    const cancel = new AbortController();
    const { store, asked } = recordingStore(standaloneResourceStore());
    const tools = resourceTools({
      store: {
        ...store,
        list: (key) => {
          cancel.abort();
          return store.list(key);
        },
      },
      kinds: RESOURCE_KINDS,
      profileRules: defaultProfileRules('core'),
      keys,
      key: keys.begin(),
      signal: cancel.signal,
    });
    await assert.rejects(tools.write({ kind: 'profile', text: ownProfile() }));
    assert.deepEqual(
      asked.map(([operation]) => operation),
      ['list'],
    );
  });

  it('an ended session is told so before the kind is judged', async () => {
    const keys = new LiveSessionKeys();
    const key = keys.begin();
    keys.retire(key);
    const { store, asked } = recordingStore(standaloneResourceStore());
    const tools = resourceTools({
      profileRules: defaultProfileRules('core'),
      store,
      kinds: ['guide'],
      keys,
      key,
    });
    await assert.rejects(
      tools.write({ kind: 'checkpoint', text: 't' }),
      (error) => refusalCode(error) === 'state_unavailable',
    );
    assert.deepEqual(asked, []);
  });

  it("a store's reference that is an object of its own class, its fields getters, is answered whole", async () => {
    class Row {
      get uri() {
        return 'row:1';
      }
      get kind() {
        return 'script' as const;
      }
      get scope() {
        return 'user';
      }
      get mime_type() {
        return 'text/javascript';
      }
      get bytes() {
        return 1;
      }
      get description() {
        return 'a row';
      }
    }
    const keys = new LiveSessionKeys();
    const store: IResourceStore = {
      write: async () => new Row(),
      read: async () => undefined,
      list: async () => [],
      discard: async () => false,
      endSession: async () => undefined,
    };
    const tools = resourceTools({
      profileRules: defaultProfileRules('core'),
      store,
      kinds: RESOURCE_KINDS,
      keys,
      key: keys.begin(),
    });
    const written = await tools.write({ kind: 'script', text: 'x' });
    assert.equal(written.uri, 'row:1');
    assert.equal(written.bytes, 1);
  });

  it('without a key the store is asked with none, and a write is refused long_session_required', async () => {
    const keys = new LiveSessionKeys();
    const { store, asked } = recordingStore(standaloneResourceStore());
    const tools = resourceTools({
      profileRules: defaultProfileRules('core'),
      store,
      kinds: RESOURCE_KINDS,
      keys,
      key: undefined,
    });
    await assert.rejects(
      tools.write({ kind: 'transfer', text: 't' }),
      (error) => refusalCode(error) === 'long_session_required',
    );
    assert.deepEqual(await tools.list(), []);
    await assert.rejects(
      tools.read('mcp-abap://resource/0123456789abcdef0123456789abcdef'),
      (error) => refusalCode(error) === 'resource_not_available',
    );
    assert.deepEqual(asked, [
      ['list', undefined],
      ['read', undefined],
    ]);
  });

  it('a store that throws is resource_store_unavailable', async () => {
    const keys = new LiveSessionKeys();
    const failing: IResourceStore = {
      write: async () => {
        throw new Error('disk on fire /secret/path');
      },
      read: async () => {
        throw new Error('no');
      },
      list: async () => {
        throw new Error('no');
      },
      discard: async () => {
        throw new Error('no');
      },
      endSession: async () => undefined,
    };
    const tools = resourceTools({
      profileRules: defaultProfileRules('core'),
      store: failing,
      kinds: RESOURCE_KINDS,
      keys,
      key: keys.begin(),
    });
    await assert.rejects(
      tools.write({ kind: 'transfer', text: 't' }),
      (error) => refusalCode(error) === 'resource_store_unavailable',
    );
    await assert.rejects(
      tools.list(),
      (error) => refusalCode(error) === 'resource_store_unavailable',
    );
  });
});

/** A store whose writes wait for `release()` once they have arrived. */
function gatedStore(inner: IResourceStore) {
  const gate = deferred();
  const arrived: string[] = [];
  const store: IResourceStore = {
    ...inner,
    read: (key, uri) => inner.read(key, uri),
    list: (key) => inner.list(key),
    discard: (key, uri) => inner.discard(key, uri),
    endSession: (key) => inner.endSession(key),
    write: async (key, input: ResourceInput) => {
      arrived.push(input.kind);
      await gate.promise;
      return inner.write(key, input);
    },
  };
  return { store, arrived, release: () => gate.resolve() };
}

describe('a session ends while a write is in flight', () => {
  it('the session write completes and is dropped by the end; the global write completes and stays', async () => {
    const inner = standaloneResourceStore({ directory: join(root, 'dir') });
    const { store, arrived, release } = gatedStore(inner);
    const keys = new LiveSessionKeys({ stores: [store] });
    const key = keys.begin();
    const tools = resourceTools({
      profileRules: defaultProfileRules('core'),
      store,
      kinds: RESOURCE_KINDS,
      keys,
      key,
    });
    const session = tools.write({ kind: 'transfer', text: 'in flight' });
    const global = tools.write({ kind: 'script', text: 'return 9' });
    while (arrived.length < 2) await new Promise((r) => setImmediate(r));

    const retired = keys.retire(key);
    assert.ok(retired !== undefined);
    // Requested after the retirement: refused, nothing asked.
    await assert.rejects(
      tools.write({ kind: 'script', text: 'late' }),
      (error) => refusalCode(error) === 'state_unavailable',
    );
    let ended = false;
    const end = retired
      .end(async () => undefined)
      .then(() => {
        ended = true;
      });
    await new Promise((r) => setImmediate(r));
    assert.equal(ended, false, 'the end waits for the writes in flight');
    release();
    const [sessionRef, globalRef] = await Promise.all([session, global]);
    await end;
    assert.equal(await inner.read(key, sessionRef.uri), undefined);
    assert.deepEqual(
      (await inner.list(key)).map((ref) => ref.uri),
      [globalRef.uri],
    );
    assert.equal(
      (await inner.read(undefined, globalRef.uri))?.text,
      'return 9',
    );
    assert.equal(arrived.length, 2);
  });
});

/** An embedder's instance whose script-run start is within the test's reach. */
class RunSourceServer extends TestMcpServer {
  source(signal: AbortSignal) {
    return this.scriptRunSource(signal);
  }
}

describe("a script run's own resource calls", () => {
  it('go under the key of the session that started the run; one in flight at the end completes and is dropped; later ones are refused', async () => {
    const inner = standaloneResourceStore();
    let hold: Promise<void> | undefined;
    const store: IResourceStore = {
      read: (key, uri) => inner.read(key, uri),
      list: (key) => inner.list(key),
      discard: (key, uri) => inner.discard(key, uri),
      endSession: (key) => inner.endSession(key),
      write: async (key, input) => {
        if (hold !== undefined) await hold;
        return inner.write(key, input);
      },
    };
    const owner = Object.assign(stand().owner, { resources: store });
    const server = new RunSourceServer({
      connection: sapConnection('starting', 'SAP_USER'),
      freshConnection: async () => sapConnection('run', 'SAP_USER'),
      systemType: 'onprem',
      scriptRunPrincipal: 'ALICE',
      handlersRegistry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
      scriptRuns: { owner, tools: 'full', scope: 'all' },
    });
    const key = server.sessionKey;
    assert.ok(key !== undefined);
    const started = await server.source(new AbortController().signal);
    assert.ok('snapshot' in started);
    const resources = started.snapshot.resources;
    assert.ok(resources !== undefined);
    const run = resources(new AbortController().signal);

    const before = await run.write({ kind: 'transfer', text: 'from the run' });
    assert.equal((await inner.read(key, before.uri))?.text, 'from the run');

    const gate = deferred();
    hold = gate.promise;
    const inFlight = run.write({ kind: 'transfer', text: 'in flight' });
    await new Promise((r) => setImmediate(r));
    const closing = closeInstance(server);
    await new Promise((r) => setImmediate(r));
    gate.resolve();
    hold = undefined;
    const landed = await inFlight;
    await closing;
    assert.equal(server.sessionKey, undefined);
    assert.equal(await inner.read(key, landed.uri), undefined);
    assert.deepEqual(await inner.list(key), []);
    await assert.rejects(
      run.write({ kind: 'transfer', text: 'after the end' }),
      (error) => refusalCode(error) === 'state_unavailable',
    );
    await assert.rejects(
      run.read(before.uri),
      (error) => refusalCode(error) === 'state_unavailable',
    );
    assert.deepEqual(await inner.list(key), []);
  });
});
