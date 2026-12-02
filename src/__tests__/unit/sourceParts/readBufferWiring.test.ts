/**
 * Who holds the read buffer, and which connections read through it
 * (ARCHITECTURE.md "Transport Servers"). One call's members factory (`codeAnalyzerOf`) decides per
 * connection it is called with: the call's own connection, over HTTP, reads
 * through the context's buffer; any other connection (an envelope or batch
 * view over it) and an RFC connection read whole, as today — no
 * `If-None-Match` is ever sent through them. An embedder's instance makes
 * its own buffer when none is given, takes the one given, and has none with
 * `readBuffer: false`; two instances never share one.
 *
 * The reads are a class's source over the real adt-clients members on
 * `recordingConnection`: buffered, a call reads the class metadata first and
 * the next call sends it conditionally (`If-None-Match`), a `304` standing
 * for the kept source; whole, every call reads `source/main` alone.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { AnalyzerMembers } from '@mcp-abap-adt/adt-code-analyzer';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as z from 'zod';
import {
  EmbeddableMcpServer,
  type EmbeddableMcpServerOptions,
} from '../../../embeddable/EmbeddableMcpServer';
import { carryConnectionKind } from '../../../lib/connectionKind';
import { BaseHandlerGroup } from '../../../lib/handlers/base/BaseHandlerGroup';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '../../../lib/handlers/interfaces';
import { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import { codeAnalyzerOf } from '../../../lib/sourceParts/codeAnalyzer';
import { InstanceReadBuffer } from '../../../lib/sourceParts/readBuffer';
import type {
  CodeAnalyzer,
  CodeAnalyzerFactory,
} from '../../../lib/sourceParts/types';
import { HeldLocks } from '../../../lib/state/heldLocks';
import { declareSystemKind } from '../../../lib/systemKind';
import {
  type RecordingConnection,
  recordingConnection,
} from '../../helpers/recordingConnection';

const unused = async (): Promise<never> => {
  throw new Error('not called here');
};
const stubAnalyzer: CodeAnalyzer = {
  outline: unused,
  resolve: unused,
  part: unused,
  interfaces: unused,
};

const CLASS_SOURCE = 'CLASS zcl_wired DEFINITION PUBLIC.\nENDCLASS.';
const CLASS_URL = '/sap/bc/adt/oo/classes/zcl_wired';
const SOURCE_URL = `${CLASS_URL}/source/main`;

/** Two calls' answers when the buffer is used: metadata + source, then a metadata 304. */
const BUFFERED_ANSWERS = [
  { status: 200, data: '<class:abapClass/>', headers: { etag: 'm1' } },
  { status: 200, data: CLASS_SOURCE, headers: { etag: 's1' } },
  { status: 304, data: '', headers: { etag: 'm1' } },
];
/** Two calls' answers when the source is read whole. */
const WHOLE_ANSWERS = [
  { status: 200, data: CLASS_SOURCE, headers: { etag: 's1' } },
  { status: 200, data: CLASS_SOURCE, headers: { etag: 's1' } },
];

/** What a buffered pair of calls sends: the second metadata read is conditional. */
const BUFFERED_SENT = [
  [CLASS_URL, '-'],
  [SOURCE_URL, '-'],
  [CLASS_URL, 'm1'],
];
/** What a whole pair of calls sends: the source twice, never conditional. */
const WHOLE_SENT = [
  [SOURCE_URL, '-'],
  [SOURCE_URL, '-'],
];

function sent(connection: RecordingConnection): string[][] {
  return connection.requests.map((request) => [
    request.url,
    request.headers?.['If-None-Match'] ??
      request.headers?.['if-none-match'] ??
      '-',
  ]);
}

async function readClass(members: AnalyzerMembers): Promise<string> {
  const answer = await members.sources.class.read(
    { className: 'ZCL_WIRED' },
    undefined,
  );
  assert.ok(answer.ok);
  return String(answer.getResult().value.data);
}

/** An HTTP connection the call holds, declared on premise. */
function httpConnection(
  answers: Parameters<typeof recordingConnection>[0],
): RecordingConnection {
  const connection = recordingConnection(answers);
  declareSystemKind(connection, 'onprem');
  return connection;
}

/** The members `codeAnalyzerOf`'s factory builds over `over`, in one call. */
function membersOf(
  context: Pick<HandlerContext, 'connection' | 'readBuffer'>,
  over: RecordingConnection,
): AnalyzerMembers {
  let members: AnalyzerMembers | undefined;
  codeAnalyzerOf({
    ...context,
    codeAnalyzer: (client) => {
      members = client(over);
      return stubAnalyzer;
    },
  });
  if (members === undefined) throw new Error('the factory was not called');
  return members;
}

/** A new buffer under one scope key, as a call's context carries it. */
const scopeOf = (scopeKey: string) =>
  new InstanceReadBuffer({ maxMegabytes: 1 }).scope(scopeKey);

describe('which connections read through the buffer (codeAnalyzerOf)', () => {
  it("the call's own HTTP connection gets buffered members", async () => {
    const readBuffer = scopeOf('INSTANCE_A');
    const own = httpConnection(BUFFERED_ANSWERS);
    const first = await readClass(
      membersOf({ connection: own, readBuffer }, own),
    );
    const second = await readClass(
      membersOf({ connection: own, readBuffer }, own),
    );
    assert.equal(first, CLASS_SOURCE);
    assert.equal(second, CLASS_SOURCE);
    assert.deepStrictEqual(sent(own), BUFFERED_SENT);
  });

  // The analyzer here is a stub: this proves the factory's rule (another
  // connection object reads whole). That AdtCodeAnalyzer calls the factory
  // over a different object for its navigation $batch is the analyzer's
  // contract (adt-code-analyzer), not proven here.
  it('an envelope connection reads whole', async () => {
    const readBuffer = scopeOf('INSTANCE_A');
    const own = httpConnection(BUFFERED_ANSWERS);
    // A view over the call's connection: another object, its kind carried.
    const envelope = recordingConnection(WHOLE_ANSWERS);
    carryConnectionKind(envelope, own);
    for (let call = 0; call < 2; call += 1) {
      // One factory per call, called over both connections, as the analyzer
      // does for its outline and its navigation $batch.
      let factory: Parameters<CodeAnalyzerFactory>[0] | undefined;
      codeAnalyzerOf({
        connection: own,
        readBuffer,
        codeAnalyzer: (client) => {
          factory = client;
          return stubAnalyzer;
        },
      });
      if (factory === undefined) throw new Error('the factory was not called');
      assert.equal(await readClass(factory(envelope)), CLASS_SOURCE);
      assert.equal(await readClass(factory(own)), CLASS_SOURCE);
    }
    assert.deepStrictEqual(sent(envelope), WHOLE_SENT);
    // The same factory's members over the call's own connection still buffer.
    assert.deepStrictEqual(sent(own), BUFFERED_SENT);
  });

  it('an RFC connection reads whole', async () => {
    const readBuffer = scopeOf('INSTANCE_A');
    const rfc = Object.assign(httpConnection(WHOLE_ANSWERS), {
      getConfig: () => ({ connectionType: 'rfc' as const }),
    });
    await readClass(membersOf({ connection: rfc, readBuffer }, rfc));
    await readClass(membersOf({ connection: rfc, readBuffer }, rfc));
    assert.deepStrictEqual(sent(rfc), WHOLE_SENT);
  });

  it('no buffer in the context: the call reads whole', async () => {
    const own = httpConnection(WHOLE_ANSWERS);
    await readClass(membersOf({ connection: own }, own));
    await readClass(membersOf({ connection: own }, own));
    assert.deepStrictEqual(sent(own), WHOLE_SENT);
  });
});

describe('whose entries a call reads: the scope', () => {
  it('two scopes on one buffer never share an entry', async () => {
    const kept = new InstanceReadBuffer({ maxMegabytes: 1 });
    const a = httpConnection(BUFFERED_ANSWERS);
    const b = httpConnection(BUFFERED_ANSWERS);
    for (let call = 0; call < 2; call += 1)
      await readClass(
        membersOf({ connection: a, readBuffer: kept.scope('A') }, a),
      );
    // B reads the same class on the same buffer: its first read is whole.
    for (let call = 0; call < 2; call += 1)
      await readClass(
        membersOf({ connection: b, readBuffer: kept.scope('B') }, b),
      );
    assert.deepStrictEqual(sent(a), BUFFERED_SENT);
    assert.deepStrictEqual(sent(b), BUFFERED_SENT);
  });

  it('the same scope reuses what it kept, over another connection', async () => {
    const kept = new InstanceReadBuffer({ maxMegabytes: 1 });
    const first = httpConnection(BUFFERED_ANSWERS.slice(0, 2));
    await readClass(
      membersOf({ connection: first, readBuffer: kept.scope('A') }, first),
    );
    const second = httpConnection(BUFFERED_ANSWERS.slice(2));
    await readClass(
      membersOf({ connection: second, readBuffer: kept.scope('A') }, second),
    );
    assert.deepStrictEqual(sent(second), [[CLASS_URL, 'm1']]);
  });

  it('an object scope key is its own, apart from another object and from any string', async () => {
    const kept = new InstanceReadBuffer({ maxMegabytes: 1 });
    const one = httpConnection(BUFFERED_ANSWERS);
    for (let call = 0; call < 2; call += 1)
      await readClass(
        membersOf({ connection: one, readBuffer: kept.scope(one) }, one),
      );
    const other = httpConnection(BUFFERED_ANSWERS);
    for (let call = 0; call < 2; call += 1)
      await readClass(
        membersOf({ connection: other, readBuffer: kept.scope(other) }, other),
      );
    const named = httpConnection(BUFFERED_ANSWERS);
    for (let call = 0; call < 2; call += 1)
      await readClass(
        membersOf({ connection: named, readBuffer: kept.scope('o0|') }, named),
      );
    assert.deepStrictEqual(sent(one), BUFFERED_SENT);
    assert.deepStrictEqual(sent(other), BUFFERED_SENT);
    assert.deepStrictEqual(sent(named), BUFFERED_SENT);
  });
});

/**
 * A tool whose handler takes the call's analyzer (`codeAnalyzerOf`) and
 * reads the class through the members the embedder's factory built over
 * the call's connection.
 */
function wiredServer(
  connection: RecordingConnection,
  options: Pick<
    EmbeddableMcpServerOptions,
    'readBuffer' | 'readBufferOnlyWhileHolding' | 'heldLocks'
  > = {},
): EmbeddableMcpServer {
  let members: AnalyzerMembers | undefined;
  const probe = defineTool(
    {
      name: 'ReadWired',
      description: 'reads ZCL_WIRED through the call analyzer members',
      inputSchema: z.object({}),
    },
    async (context: HandlerContext) => {
      codeAnalyzerOf(context);
      if (members === undefined) throw new Error('no members built');
      return {
        content: [{ type: 'text' as const, text: await readClass(members) }],
      };
    },
  );
  class WiredGroup extends BaseHandlerGroup {
    protected groupName = 'read-buffer-wiring';
    getHandlers(): HandlerEntry[] {
      return [probe];
    }
  }
  const codeAnalyzer: CodeAnalyzerFactory = (client, own) => {
    members = client(own);
    return stubAnalyzer;
  };
  return new EmbeddableMcpServer({
    connection,
    systemType: 'onprem',
    handlersRegistry: new CompositeHandlersRegistry([
      new WiredGroup({ connection, logger: undefined }),
    ]),
    codeAnalyzer,
    ...options,
  });
}

/** Calls `ReadWired` `times` times on `server`, each answer the class source. */
async function callTimes(
  server: EmbeddableMcpServer,
  times: number,
): Promise<void> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'wiring', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    for (let i = 0; i < times; i += 1) {
      const answer = (await client.callTool({
        name: 'ReadWired',
        arguments: {},
      })) as { content?: Array<{ text?: string }>; isError?: boolean };
      assert.notEqual(answer.isError, true, JSON.stringify(answer));
      assert.equal(answer.content?.[0]?.text, CLASS_SOURCE);
    }
  } finally {
    await client.close();
  }
}

describe("the embedder's buffer (EmbeddableMcpServer readBuffer)", () => {
  beforeEach(() => {
    mock.method(console, 'error', () => {});
    mock.method(process.stderr, 'write', () => true);
  });
  afterEach(() => {
    mock.restoreAll();
  });

  it("an embedder's codeAnalyzer factory receives buffered members", async () => {
    const connection = httpConnection(BUFFERED_ANSWERS);
    await callTimes(wiredServer(connection), 2);
    assert.deepStrictEqual(sent(connection), BUFFERED_SENT);
  });

  it('the buffer given is the one read through', async () => {
    const readBuffer = new InstanceReadBuffer({ maxMegabytes: 1 });
    const connection = httpConnection(BUFFERED_ANSWERS);
    await callTimes(wiredServer(connection, { readBuffer }), 2);
    assert.deepStrictEqual(sent(connection), BUFFERED_SENT);
  });

  it('readBuffer: false gives none', async () => {
    const connection = httpConnection(WHOLE_ANSWERS);
    await callTimes(wiredServer(connection, { readBuffer: false }), 2);
    assert.deepStrictEqual(sent(connection), WHOLE_SENT);
  });

  it('two instances given the same buffer keep apart: each reads through its own scope', async () => {
    // A buffer is made for one instance; given to two anyway, the second
    // instance's first read is still not conditional, though the first
    // instance kept the same class in that buffer.
    const readBuffer = new InstanceReadBuffer({ maxMegabytes: 1 });
    const first = httpConnection(BUFFERED_ANSWERS);
    await callTimes(wiredServer(first, { readBuffer }), 2);
    const second = httpConnection(BUFFERED_ANSWERS);
    await callTimes(wiredServer(second, { readBuffer }), 2);
    assert.deepStrictEqual(sent(first), BUFFERED_SENT);
    assert.deepStrictEqual(sent(second), BUFFERED_SENT);
  });

  it('absent gives one per instance', async () => {
    // Each instance fills its own: the second instance's first read is not
    // conditional, though the first instance kept the same class.
    const first = httpConnection(BUFFERED_ANSWERS);
    await callTimes(wiredServer(first), 2);
    const second = httpConnection(BUFFERED_ANSWERS);
    await callTimes(wiredServer(second), 2);
    assert.deepStrictEqual(sent(first), BUFFERED_SENT);
    assert.deepStrictEqual(sent(second), BUFFERED_SENT);
  });

  it('readBufferOnlyWhileHolding: an instance holding no state reads whole', async () => {
    const connection = httpConnection(WHOLE_ANSWERS);
    await callTimes(
      wiredServer(connection, { readBufferOnlyWhileHolding: true }),
      2,
    );
    assert.deepStrictEqual(sent(connection), WHOLE_SENT);
  });

  it('readBufferOnlyWhileHolding: an instance holding a lock reads through its buffer', async () => {
    const heldLocks = new HeldLocks();
    heldLocks.hold('LOCK_HANDLE');
    const connection = httpConnection(BUFFERED_ANSWERS);
    await callTimes(
      wiredServer(connection, { readBufferOnlyWhileHolding: true, heldLocks }),
      2,
    );
    assert.deepStrictEqual(sent(connection), BUFFERED_SENT);
  });

  it('readBufferOnlyWhileHolding: a lock released before the calls reads whole', async () => {
    const heldLocks = new HeldLocks();
    heldLocks.hold('LOCK_HANDLE');
    heldLocks.release('LOCK_HANDLE');
    const connection = httpConnection(WHOLE_ANSWERS);
    await callTimes(
      wiredServer(connection, { readBufferOnlyWhileHolding: true, heldLocks }),
      2,
    );
    assert.deepStrictEqual(sent(connection), WHOLE_SENT);
  });

  it('readBufferOnlyWhileHolding: false is the default: every call reads through the buffer', async () => {
    const connection = httpConnection(BUFFERED_ANSWERS);
    await callTimes(
      wiredServer(connection, { readBufferOnlyWhileHolding: false }),
      2,
    );
    assert.deepStrictEqual(sent(connection), BUFFERED_SENT);
  });
});
