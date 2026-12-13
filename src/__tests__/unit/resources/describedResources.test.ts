/**
 * Described resources through the tools: `WriteResource` and `WriteScript`
 * take an optional `description`, printable text on one line, and pass it
 * to the store as given; a write answers `uri`, `kind`, `scope` and `bytes`;
 * `ReadResource` answers the description with the reference;
 * `ListResources` takes only an optional `query` and lists every resource with `uri`,
 * `description`, `kind`, `scope` and `bytes`, a key present only when it
 * has a value; a refused description stores nothing; descriptions may
 * repeat; a `name` is no argument: it is neither kept nor listed; what is
 * answered is the store's reference, never the input echoed.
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
  RESOURCE_DESCRIPTION_WORDS,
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

/** The listed entries of `ListResources`. */
async function listed(one: Client): Promise<Record<string, unknown>[]> {
  const resources = (await one.call('ListResources', {})).payload.resources;
  assert.ok(Array.isArray(resources));
  return resources;
}

const DESCRIPTION = 'OBJECT_A / PART_B: the source of one part, lines 1 to 9';

describe('described resources', () => {
  it('WriteResource keeps a description; ReadResource and ListResources answer it', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const write = await one.call('WriteResource', {
        text: 'abc',
        description: DESCRIPTION,
      });
      assert.equal(write.isError, false);
      const uri = String(write.payload.uri);
      assert.deepEqual(write.payload, {
        uri,
        kind: 'transfer',
        scope: 'session',
        bytes: 3,
      });
      assert.deepEqual((await one.call('ReadResource', { uri })).payload, {
        uri,
        description: DESCRIPTION,
        kind: 'transfer',
        scope: 'session',
        mime_type: 'text/plain',
        bytes: 3,
        text: 'abc',
      });
      assert.deepEqual(await listed(one), [
        {
          uri,
          description: DESCRIPTION,
          kind: 'transfer',
          scope: 'session',
          bytes: 3,
        },
      ]);
    } finally {
      await one.close();
    }
  });

  it('a name is no argument: it is neither kept nor listed', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const tools = (await one.list()).tools;
      for (const toolName of ['WriteResource', 'WriteScript']) {
        const tool = tools.find((candidate) => candidate.name === toolName);
        assert.ok(tool !== undefined);
        assert.equal('name' in (tool.inputSchema.properties ?? {}), false);
      }
      const write = await one.call('WriteResource', {
        text: 'abc',
        name: 'OBJECT_A',
        description: DESCRIPTION,
      });
      const uri = String(write.payload.uri);
      const read = await one.call('ReadResource', { uri });
      assert.equal('name' in read.payload, false);
      const [entry] = await listed(one);
      assert.ok(entry !== undefined);
      assert.deepEqual(Object.keys(entry), [
        'uri',
        'description',
        'kind',
        'scope',
        'bytes',
      ]);
    } finally {
      await one.close();
    }
  });

  it('an undescribed resource lists with uri, kind, scope and bytes only', async () => {
    const one = await session(standaloneResourceStore());
    try {
      await one.call('WriteResource', { text: 'abc' });
      const [entry] = await listed(one);
      assert.ok(entry !== undefined);
      assert.deepEqual(Object.keys(entry), ['uri', 'kind', 'scope', 'bytes']);
    } finally {
      await one.close();
    }
  });

  it('a refused description stores nothing', async () => {
    const one = await session(standaloneResourceStore());
    try {
      for (const args of [
        { text: 'a', description: '   ' },
        { text: 'a', description: 'A\nB' },
        { text: 'a', description: 'A B' },
        { text: 'a', description: 'A\u0007B' },
      ]) {
        const refused = await one.call('WriteResource', args);
        assert.equal(refused.isError, true, JSON.stringify(args));
        assert.ok(
          JSON.stringify(refused.content).includes(RESOURCE_DESCRIPTION_WORDS),
          JSON.stringify(refused.content),
        );
      }
      const script = await one.call('WriteScript', {
        script: 'return 1',
        description: '',
      });
      assert.equal(script.isError, true);
      assert.deepEqual(await listed(one), []);
    } finally {
      await one.close();
    }
  });

  it('a long, non-Latin description with slashes and inner spaces is kept as given', async () => {
    const one = await session(standaloneResourceStore());
    const description = ` ОБ_ЄКТ  /  ${'部分'.repeat(148)}`;
    assert.equal(description.length, 308);
    try {
      const write = await one.call('WriteResource', { text: 'a', description });
      const uri = String(write.payload.uri);
      assert.equal(
        (await one.call('ReadResource', { uri })).payload.description,
        description,
      );
      const [entry] = await listed(one);
      assert.equal(entry?.description, description);
    } finally {
      await one.close();
    }
  });

  it('two resources of one description: two URIs, both listed', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const first = await one.call('WriteResource', {
        text: '1',
        description: DESCRIPTION,
      });
      const second = await one.call('WriteResource', {
        text: '2',
        description: DESCRIPTION,
      });
      assert.notEqual(first.payload.uri, second.payload.uri);
      assert.deepEqual(
        (await listed(one)).map((entry) => [entry.uri, entry.description]),
        [
          [first.payload.uri, DESCRIPTION],
          [second.payload.uri, DESCRIPTION],
        ],
      );
    } finally {
      await one.close();
    }
  });

  it('ListResources lists every resource, described and undescribed, and takes only an optional query', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const uris = [
        await one.call('WriteResource', { text: 'a', description: 'OBJECT_A' }),
        await one.call('WriteResource', { kind: 'checkpoint', text: 'b' }),
        await one.call('WriteResource', {
          kind: 'checkpoint',
          text: 'c',
          description: DESCRIPTION,
        }),
      ].map((write) => write.payload.uri);
      assert.deepEqual(
        (await listed(one)).map((entry) => entry.uri),
        uris,
      );
      const tool = (await one.list()).tools.find(
        (candidate) => candidate.name === 'ListResources',
      );
      assert.ok(tool !== undefined);
      assert.deepEqual(Object.keys(tool.inputSchema.properties ?? {}), [
        'query',
      ]);
      assert.equal(tool.inputSchema.required, undefined);
    } finally {
      await one.close();
    }
  });

  it('the write acknowledgement answers uri, kind, scope and bytes, whatever the description', async () => {
    // The bound of one resource is at least 4 MiB, so a description near it
    // is large data: the acknowledgement's shape and size are proved instead
    // — they do not grow with the description (here of '"', which JSON
    // escapes), so a committed write always returns its URI within one
    // transport frame.
    const one = await session(standaloneResourceStore());
    try {
      const short = await one.call('WriteResource', {
        text: 'a',
        description: '"',
      });
      const long = await one.call('WriteResource', {
        text: 'a',
        description: '"'.repeat(10_000),
      });
      for (const write of [short, long]) {
        assert.equal(write.isError, false);
        assert.deepEqual(Object.keys(write.payload), [
          'uri',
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
      for (const toolName of ['WriteResource', 'WriteScript']) {
        const tool = tools.find((candidate) => candidate.name === toolName);
        assert.ok(tool !== undefined);
        const description = tool.inputSchema.properties?.description;
        assert.ok(typeof description === 'object' && description !== null);
        assert.match(
          String(Reflect.get(description, 'description')),
          /^A short summary of what the resource holds/,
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

  it('WriteScript keeps a description', async () => {
    const one = await session(standaloneResourceStore());
    try {
      const write = await one.call('WriteScript', {
        script: 'return 1',
        description: DESCRIPTION,
      });
      assert.equal(write.payload.kind, 'script');
      assert.deepEqual(Object.keys(write.payload), [
        'uri',
        'kind',
        'scope',
        'bytes',
      ]);
      const read = await one.call('ReadResource', { uri: write.payload.uri });
      assert.equal(read.payload.description, DESCRIPTION);
    } finally {
      await one.close();
    }
  });

  it('an embedder store that keeps no descriptions answers undescribed references', async () => {
    const records = new Map<string, ResourceRecord>();
    const keepsNoDescriptions: IResourceStore = {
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
    const one = await session(keepsNoDescriptions);
    try {
      const write = await one.call('WriteResource', {
        text: 'abc',
        description: DESCRIPTION,
      });
      assert.equal(write.isError, false);
      const read = await one.call('ReadResource', { uri: 'embedder:0' });
      assert.equal('description' in read.payload, false);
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
