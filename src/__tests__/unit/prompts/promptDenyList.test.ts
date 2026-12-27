/**
 * Test 4: the deny list reaches the prompts through the tools the server
 * lists. Each entry is applied as a launcher applies it (`restrictedStart`,
 * whose registry is `withoutDenied`'s), the server started as a launcher
 * starts it on `onprem`, and the listing, the completion and the answer
 * read over a client. The prompt module reads no deny entry: nothing under
 * `src/lib/prompts/` imports from `src/lib/access/` (Biome's
 * `noRestrictedImports`, `biome.json`).
 */

import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { InMemoryBackgroundRuns } from '../../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { compactToolSet } from '../../../../compact/src/launcher';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import {
  parseAllowedEntry,
  parseDeniedEntry,
} from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { EMPTIED_INCLUDE_TYPES } from '../../../lib/compact/compactSchemas';
import { LOCKED_AS } from '../../../lib/prompts/objectRows';
import {
  fullToolSet,
  restrictedStart,
  type ToolSet,
} from '../../../lib/toolSet';

/** A client of `set`'s stdio server on `onprem`, `denied` applied as a launcher applies it. */
async function clientOf(
  set: ToolSet,
  denied: readonly string[],
  allowed?: readonly string[],
): Promise<Client> {
  const { registry } = restrictedStart(
    set,
    'stdio',
    { dataTools: false },
    {
      deniedActions: denied.map((entry) => parseDeniedEntry(entry, 'test')),
      ...(allowed === undefined
        ? {}
        : {
            allowedActions: allowed.map((entry) =>
              parseAllowedEntry(entry, 'test'),
            ),
          }),
      lists: {},
    },
  );
  const server = new StdioServer(registry, undefined, {
    backgroundRuns: new InMemoryBackgroundRuns(),
    // The operation prompts on (`--tool-prompts=on`): this file is about them.
    toolPrompts: true,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  const client = new Client({ name: 'prompt-deny-list', version: '1' });
  await client.connect(clientSide);
  return client;
}

/** The values `prompt`'s `object_type` completes on `client`'s server. */
async function served(client: Client, prompt: string): Promise<string[]> {
  const { completion } = await client.complete({
    ref: { type: 'ref/prompt', name: prompt },
    argument: { name: 'object_type', value: '' },
  });
  return completion.values;
}

/**
 * `prompts/get` of `prompt` with `args` answers no error but the line
 * naming the object_type given as not served and listing `served`.
 */
async function assertAsked(
  client: Client,
  prompt: string,
  args: Record<string, string>,
  served: readonly string[],
): Promise<void> {
  const { messages } = await client.getPrompt({
    name: prompt,
    arguments: args,
  });
  const content = messages[0]?.content;
  assert.ok(content && 'text' in content);
  assert.equal(
    content.text,
    `The object_type ${JSON.stringify(args.object_type)} is not served by this server. The ${prompt} prompt takes: ${served.join(', ')}. Ask the user which one they want, then call it again.`,
  );
}

const names = async (client: Client): Promise<string[]> =>
  (await client.listPrompts()).prompts.map(({ name }) => name);

describe('test 4: the deny list, through the listed tools', () => {
  const saved = process.env.SAP_SYSTEM_TYPE;
  const opened: Client[] = [];
  const open = async (
    set: ToolSet,
    denied: readonly string[],
    allowed?: readonly string[],
  ) => {
    const client = await clientOf(set, denied, allowed);
    opened.push(client);
    return client;
  };

  before(() => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
    process.env.SAP_SYSTEM_TYPE = 'onprem';
  });

  after(async () => {
    for (const client of opened) await client.close();
    if (saved === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = saved;
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  for (const [set, family, entry] of [
    [fullToolSet, 'core', 'CreateClass'],
    [compactToolSet, 'compact', 'HandlerWrite.create.CLASS'],
  ] as const) {
    it(`${entry} takes class out of ${family}'s create`, async () => {
      const allowed = await served(await open(set, []), 'create');
      assert.ok(allowed.includes('class'));
      const denied = await open(set, [entry]);
      const left = await served(denied, 'create');
      assert.deepEqual(
        left,
        allowed.filter((type) => type !== 'class'),
      );
      await assertAsked(
        denied,
        'create',
        { object_type: 'class', name: 'SOME_CLASS' },
        left,
      );
    });
  }

  it("HandlerWrite's lock and unlock of CLASS take the class and what is locked as it out of compact's update; the delete keeps them", async () => {
    const allowed = await open(compactToolSet, []);
    const updates = await served(allowed, 'update');
    const deletes = await served(allowed, 'delete');
    // The types locked as the class that the update serves.
    const lockedAsClass = new Set(
      ['CLASS', ...Object.keys(LOCKED_AS)]
        .map((type) => type.toLowerCase())
        .filter((type) => updates.includes(type)),
    );
    assert.ok(lockedAsClass.has('class'));
    assert.ok(lockedAsClass.has('behavior_implementation'));
    // A class's local include is a prompt type, written as CLASS with its
    // include (2026-12-27: typing never cuts functionality), and locked as
    // the class.
    // UNIT_TEST too: the class's test include, as in core's row (§12.8,
    // the regroup's second-wave review, 2026-12-27).
    for (const type of EMPTIED_INCLUDE_TYPES) {
      assert.equal(updates.includes(type.toLowerCase()), true, type);
      assert.equal(deletes.includes(type.toLowerCase()), true, type);
      assert.equal(lockedAsClass.has(type.toLowerCase()), true, type);
    }
    const denied = await open(compactToolSet, [
      'HandlerWrite.lock.CLASS',
      'HandlerWrite.unlock.CLASS',
    ]);
    const updatesLeft = await served(denied, 'update');
    assert.deepEqual(
      updatesLeft,
      updates.filter((type) => !lockedAsClass.has(type)),
    );
    // A delete takes no lock: the pair leaves it whole, but for a class's
    // local includes, deleted by an empty write under the class's lock.
    assert.deepEqual(
      await served(denied, 'delete'),
      deletes.filter(
        (type) =>
          !EMPTIED_INCLUDE_TYPES.some(
            (emptied) => emptied.toLowerCase() === type,
          ),
      ),
    );
    await assertAsked(
      denied,
      'update',
      { object_type: 'class', name: 'SOME_CLASS' },
      updatesLeft,
    );
  });

  it('omits compact update when its lock cannot be released', async () => {
    const client = await open(compactToolSet, ['HandlerWrite.unlock']);
    const prompts = await names(client);
    assert.ok(prompts.includes('get'));
    assert.ok(!prompts.includes('update'));
  });

  it('lists compact updates only for targets with both lock actions granted', async () => {
    const client = await open(
      compactToolSet,
      ['*'],
      [
        'HandlerRead.CLASS',
        'HandlerRead.PROGRAM',
        'HandlerWrite.update.CLASS',
        'HandlerWrite.update.PROGRAM',
        'HandlerWrite.lock.CLASS',
        'HandlerWrite.unlock.CLASS',
        'HandlerWrite.lock',
      ],
    );
    // A local include's update is the class's update with include
    // (2026-12-27): granted with CLASS's.
    assert.deepEqual(await served(client, 'update'), [
      'class',
      'local_test_class',
      'local_types',
      'local_definitions',
      'local_macros',
      'unit_test',
    ]);
  });

  for (const [set, family, entry] of [
    [fullToolSet, 'core', 'Create*'],
    [compactToolSet, 'compact', 'HandlerWrite'],
  ] as const) {
    it(`${entry} takes the create prompt out of ${family}`, async () => {
      assert.ok((await names(await open(set, []))).includes('create'));
      const denied = await open(set, [entry]);
      const listed = await names(denied);
      assert.ok(!listed.includes('create'));
      assert.ok(listed.includes('get'));
      await assert.rejects(
        denied.getPrompt({
          name: 'create',
          arguments: { object_type: 'class', name: 'SOME_CLASS' },
        }),
        (error: Error) => {
          assert.ok(error instanceof McpError);
          assert.equal(error.code, ErrorCode.InvalidParams);
          return true;
        },
      );
    });
  }
});
