/**
 * Named resources through the tools (design §7): `WriteResource` and
 * `WriteScript` take an optional `name` and `description`, printable text on
 * one line, and pass them to the store as given; `ReadResource` answers
 * them with the reference; `ListResources` takes no argument and lists
 * every resource with `uri`, `name`, `description`, `kind`, `scope` and
 * `bytes`, a key present only when it has a value; a refused name stores
 * nothing; names may repeat; the answer is the store's reference, never the
 * input echoed.
 *
 * Runs in `npm test`: in-memory stores, recording connections; nothing
 * leaves the process.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { standaloneResourceStore } from '../../../../server-runtime/src/resourceStore';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { closeInstance } from '../../../lib/instanceClose';
import {
  type IResourceStore,
  RESOURCE_NAME_WORDS,
  type ResourceRecord,
  type ResourceReference,
} from '../../../lib/resources/index';
import type { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { LiveSessionKeys } from '../../../lib/state/sessionKeys';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import { recordingConnection } from '../../helpers/recordingConnection';
import { clientOf } from '../backgroundRuns/harness';
import { stand } from '../scriptRuns/runHarness';

afterEach(resetProcessLatchForTests);

type Client = Awaited<ReturnType<typeof clientOf>>;

/** One long session on an embedder's instance over `resources`. */
async function session(resources: IResourceStore): Promise<Client> {
  const owner: ScriptRunOwner = Object.assign(stand().owner, { resources });
  const server = new EmbeddableMcpServer({
    connection: recordingConnection(),
    systemType: 'onprem',
    scriptRunPrincipal: 'ALICE',
    handlersRegistry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
    scriptRuns: { owner, tools: 'full', scope: 'all' },
    liveSessionKeys: new LiveSessionKeys({ stores: [resources] }),
  });
  const client = await clientOf(server);
  return {
    ...client,
    close: async () => {
      await client.close();
      await closeInstance(server);
    },
  };
}

const NAME = 'OBJECT_A / PART_B';
const DESCRIPTION = 'the source of one part, lines 1 to 9';

describe('named resources', () => {
  it('WriteResource keeps a name and a description; ReadResource and ListResources answer them', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const write = await one.call('WriteResource', {
        text: 'abc',
        name: NAME,
        description: DESCRIPTION,
      });
      assert.equal(write.isError, false);
      const uri = String(write.payload.uri);
      assert.deepEqual(write.payload, {
        uri,
        name: NAME,
        kind: 'transfer',
        scope: 'session',
        bytes: 3,
      });
      assert.deepEqual((await one.call('ReadResource', { uri })).payload, {
        uri,
        name: NAME,
        description: DESCRIPTION,
        kind: 'transfer',
        scope: 'session',
        mime_type: 'text/plain',
        bytes: 3,
        text: 'abc',
      });
      assert.deepEqual((await one.call('ListResources', {})).payload, {
        resources: [
          {
            uri,
            name: NAME,
            description: DESCRIPTION,
            kind: 'transfer',
            scope: 'session',
            bytes: 3,
          },
        ],
      });
    } finally {
      await one.close();
    }
  });

  it('an unnamed resource lists with uri, kind, scope and bytes only', async () => {
    const one = await session(standaloneResourceStore());
    try {
      await one.call('WriteResource', { text: 'abc' });
      const listed = (await one.call('ListResources', {})).payload.resources;
      assert.ok(Array.isArray(listed));
      const [entry] = listed;
      assert.deepEqual(Object.keys(entry), ['uri', 'kind', 'scope', 'bytes']);
      const named = await one.call('WriteResource', {
        text: 'd',
        name: NAME,
        description: DESCRIPTION,
      });
      const both = (await one.call('ListResources', {})).payload.resources;
      assert.ok(Array.isArray(both));
      assert.deepEqual(
        Object.keys(both.find((e) => e.uri === named.payload.uri)),
        ['uri', 'name', 'description', 'kind', 'scope', 'bytes'],
      );
    } finally {
      await one.close();
    }
  });

  it('a refused name or description stores nothing', async () => {
    const one = await session(standaloneResourceStore());
    try {
      for (const args of [
        { text: 'a', name: '   ' },
        { text: 'a', name: 'A\nB' },
        { text: 'a', name: 'A\u2028B' },
        { text: 'a', description: 'A\u0007B' },
      ]) {
        const refused = await one.call('WriteResource', args);
        assert.equal(refused.isError, true, JSON.stringify(args));
        assert.ok(
          JSON.stringify(refused.content).includes(RESOURCE_NAME_WORDS),
          JSON.stringify(refused.content),
        );
      }
      const script = await one.call('WriteScript', {
        script: 'return 1',
        name: '',
      });
      assert.equal(script.isError, true);
      assert.deepEqual(
        (await one.call('ListResources', {})).payload.resources,
        [],
      );
    } finally {
      await one.close();
    }
  });

  it('a long, non-Latin name with slashes and inner spaces is kept as given', async () => {
    const one = await session(standaloneResourceStore());
    const name = ` ОБ_ЄКТ  /  ${'部分'.repeat(148)}`;
    assert.equal(name.length, 308);
    try {
      const write = await one.call('WriteResource', { text: 'a', name });
      assert.equal(write.payload.name, name);
      const uri = String(write.payload.uri);
      assert.equal(
        (await one.call('ReadResource', { uri })).payload.name,
        name,
      );
      const listed = (await one.call('ListResources', {})).payload.resources;
      assert.ok(Array.isArray(listed));
      assert.equal(listed[0]?.name, name);
    } finally {
      await one.close();
    }
  });

  it('two resources of one name: two URIs, both listed', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const first = await one.call('WriteResource', { text: '1', name: NAME });
      const second = await one.call('WriteResource', { text: '2', name: NAME });
      assert.notEqual(first.payload.uri, second.payload.uri);
      const listed = (await one.call('ListResources', {})).payload.resources;
      assert.ok(Array.isArray(listed));
      assert.deepEqual(
        listed.map((entry) => [entry.uri, entry.name]),
        [
          [first.payload.uri, NAME],
          [second.payload.uri, NAME],
        ],
      );
    } finally {
      await one.close();
    }
  });

  it('ListResources lists every resource, named and unnamed, and takes no argument', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const uris = [
        await one.call('WriteResource', { text: 'a', name: NAME }),
        await one.call('WriteResource', { kind: 'checkpoint', text: 'b' }),
        await one.call('WriteResource', {
          kind: 'checkpoint',
          text: 'c',
          name: 'OBJECT_C',
          description: DESCRIPTION,
        }),
      ].map((write) => write.payload.uri);
      const listed = (await one.call('ListResources', {})).payload.resources;
      assert.ok(Array.isArray(listed));
      assert.deepEqual(
        listed.map((entry) => entry.uri),
        uris,
      );
      const tool = (await one.list()).tools.find(
        (candidate) => candidate.name === 'ListResources',
      );
      assert.ok(tool !== undefined);
      assert.deepEqual(Object.keys(tool.inputSchema.properties ?? {}), []);
    } finally {
      await one.close();
    }
  });

  it('the write acknowledgement answers uri, name, kind, scope and bytes, whatever the description', async () => {
    // The bound of one resource is at least 4 MiB, so a description near it
    // is large data: the acknowledgement's shape and size are proved instead
    // — they do not grow with the description (here of '"', which JSON
    // escapes), so a committed write always returns its URI within one
    // transport frame.
    const one = await session(standaloneResourceStore());
    try {
      const short = await one.call('WriteResource', {
        text: 'a',
        name: NAME,
        description: '"',
      });
      const long = await one.call('WriteResource', {
        text: 'a',
        name: NAME,
        description: '"'.repeat(10_000),
      });
      for (const write of [short, long]) {
        assert.equal(write.isError, false);
        assert.deepEqual(Object.keys(write.payload), [
          'uri',
          'name',
          'kind',
          'scope',
          'bytes',
        ]);
      }
      assert.equal(
        JSON.stringify(long.content).length,
        JSON.stringify(short.content).length,
      );
      const read = await one.call('ReadResource', { uri: long.payload.uri });
      assert.equal(read.payload.description, '"'.repeat(10_000));
    } finally {
      await one.close();
    }
  });

  it('the description asks for a short summary; ListResources states the frame ceiling', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const tools = (await one.list()).tools;
      for (const name of ['WriteResource', 'WriteScript']) {
        const tool = tools.find((candidate) => candidate.name === name);
        assert.ok(tool !== undefined);
        const description = tool.inputSchema.properties?.description;
        assert.ok(typeof description === 'object' && description !== null);
        assert.match(
          String(Reflect.get(description, 'description')),
          /^A short summary of what is in the resource, in one line/,
        );
      }
      const list = tools.find(
        (candidate) => candidate.name === 'ListResources',
      );
      assert.ok(list !== undefined);
      assert.match(
        String(list.description),
        /exceed one transport frame, about 9 MiB on stdio; keep descriptions short\./,
      );
    } finally {
      await one.close();
    }
  });

  it('WriteScript keeps a name and a description', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const write = await one.call('WriteScript', {
        script: 'return 1',
        name: NAME,
        description: DESCRIPTION,
      });
      assert.equal(write.payload.kind, 'script');
      assert.equal(write.payload.name, NAME);
      assert.deepEqual(Object.keys(write.payload), [
        'uri',
        'name',
        'kind',
        'scope',
        'bytes',
      ]);
      const read = await one.call('ReadResource', { uri: write.payload.uri });
      assert.equal(read.payload.name, NAME);
      assert.equal(read.payload.description, DESCRIPTION);
    } finally {
      await one.close();
    }
  });

  it('an embedder store that keeps no names answers unnamed references', async () => {
    const records = new Map<string, ResourceRecord>();
    const keepsNoNames: IResourceStore = {
      async write(_key, input): Promise<ResourceReference> {
        const uri = `embedder:${records.size}`;
        records.set(uri, {
          uri,
          kind: input.kind,
          scope: 'session',
          mime_type: 'text/plain',
          bytes: Buffer.byteLength(input.text),
          text: input.text,
        });
        return {
          uri,
          kind: input.kind,
          scope: 'session',
          mime_type: 'text/plain',
          bytes: Buffer.byteLength(input.text),
        };
      },
      async read(_key, uri) {
        return records.get(uri);
      },
      async list() {
        return [...records.values()].map(({ text: _text, ...rest }) => rest);
      },
      async discard(_key, uri) {
        return records.delete(uri);
      },
      async endSession() {},
    };
    const one = await session(keepsNoNames);
    try {
      const write = await one.call('WriteResource', {
        text: 'abc',
        name: NAME,
        description: DESCRIPTION,
      });
      assert.equal(write.isError, false);
      assert.equal('name' in write.payload, false);
      assert.equal('description' in write.payload, false);
      assert.deepEqual((await one.call('ListResources', {})).payload, {
        resources: [
          { uri: 'embedder:0', kind: 'transfer', scope: 'session', bytes: 3 },
        ],
      });
    } finally {
      await one.close();
    }
  });
});
