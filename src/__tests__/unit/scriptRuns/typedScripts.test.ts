/**
 * A script's typed header on the server (`@script`, `@input`): `RunScript`
 * and `RunScripts` (compact `HandlerScript` `run`) check a run's `args`
 * against the script's `@input` before anything starts — a refusal names
 * each missing or invalid field and quotes the input the script takes —,
 * and `WriteScript` keeps a typed script with its interface on one line as
 * its description, which `ListResources` shows. A script without a typed
 * header runs unchecked.
 *
 * Runs in the unit suite on fake runner children (`runHarness.ts`):
 * nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { clientOf } from '../backgroundRuns/harness';
import { sapConnection, stand, until } from './runHarness';

afterEach(resetProcessLatchForTests);

const INPUT = {
  type: 'object',
  properties: {
    text: { type: 'string', description: 'The text whose words are counted.' },
    letter_case: { enum: ['fold', 'keep'] },
  },
  required: ['text', 'letter_case'],
};

const TYPED = [
  '/**',
  ' * @script word-stats',
  ' * @description Counts the words of a text; returns the count; stores nothing.',
  ` * @input ${JSON.stringify(INPUT)}`,
  ' * @output {"type": "object", "properties": {"words": {"type": "integer"}}}',
  ' */',
  'return { words: args.text.split(" ").length };',
].join('\n');

const SIGNATURE =
  'word-stats(text: string, letter_case: "fold"|"keep") → { words: integer } — Counts the words of a text; returns the count; stores nothing.';

async function server(tools: 'full' | 'compact' = 'full') {
  const s = stand();
  const owner = Object.assign(s.owner, {
    resources: new MemoryResourceStore(),
  });
  const client = await clientOf(
    new TestMcpServer({
      connection: sapConnection('starting', 'SAP_USER'),
      freshConnection: async () => sapConnection('run', 'SAP_USER'),
      systemType: 'onprem',
      scriptRunPrincipal: 'ALICE',
      ...(tools === 'full'
        ? {
            handlersRegistry: registryOf(fullToolSet, 'stdio', {
              dataTools: false,
            }),
          }
        : {}),
      scriptRuns: { owner, tools, scope: 'all' },
    }),
  );
  return { s, client };
}

describe('a typed script on the server', () => {
  it('WriteScript keeps its interface on one line alone, a given description ignored, and ListResources shows it', async () => {
    const { client } = await server();
    try {
      const written = await client.call('WriteScript', { script: TYPED });
      assert.equal(written.isError, false, JSON.stringify(written.payload));
      const listed = await client.call('ListResources', {
        query: 'word-stats',
      });
      const resources = listed.payload.resources;
      assert.ok(Array.isArray(resources));
      assert.deepEqual(
        resources.map((each: { description?: string }) => each.description),
        [SIGNATURE],
      );
      // One name, one script: the old one goes first.
      await client.call('DiscardResource', { uri: written.payload.uri });
      const described = await client.call('WriteScript', {
        script: TYPED,
        description: 'my copy',
      });
      const read = await client.call('ReadResource', {
        uri: described.payload.uri,
      });
      assert.equal(read.payload.description, SIGNATURE);
      await client.call('DiscardResource', { uri: described.payload.uri });
      const viaResource = await client.call('WriteResource', {
        kind: 'script',
        text: TYPED,
        description: 'my copy',
      });
      const readBack = await client.call('ReadResource', {
        uri: viaResource.payload.uri,
      });
      assert.equal(readBack.payload.description, SIGNATURE);
    } finally {
      await client.close();
    }
  });

  it('a script without a header keeps the description it was given', async () => {
    const { client } = await server();
    try {
      for (const [tool, args] of [
        ['WriteScript', { script: 'return 1;', description: 'plain one' }],
        [
          'WriteResource',
          { kind: 'script', text: 'return 2;', description: 'plain two' },
        ],
      ] as const) {
        const written = await client.call(tool, args);
        const read = await client.call('ReadResource', {
          uri: written.payload.uri,
        });
        assert.equal(read.payload.description, args.description, tool);
      }
    } finally {
      await client.close();
    }
  });

  it('WriteScript and WriteResource refuse a header that cannot be read, nothing written', async () => {
    const { client } = await server();
    try {
      const broken = TYPED.replace(' * @input ', ' * @input {');
      for (const [tool, args] of [
        ['WriteScript', { script: broken }],
        ['WriteResource', { kind: 'script', text: broken }],
      ] as const) {
        const answer = await client.call(tool, args);
        assert.equal(answer.isError, true, tool);
        assert.equal(answer.payload.error, 'script_header_invalid', tool);
        assert.ok(
          String(answer.payload.message).includes('@input is not JSON'),
        );
      }
      const listed = await client.call('ListResources', {});
      assert.deepEqual(listed.payload.resources, []);
    } finally {
      await client.close();
    }
  });

  it('RunScript refuses args its @input breaks: each field named, the input quoted, nothing started', async () => {
    const { s, client } = await server();
    try {
      const uri = (await client.call('WriteScript', { script: TYPED })).payload
        .uri;
      for (const call of [
        { script_uri: uri, args: { letter_case: 'upper' } },
        { script: TYPED, args: { letter_case: 'upper' } },
      ]) {
        const answer = await client.call('RunScript', call);
        assert.equal(answer.isError, true);
        assert.equal(answer.payload.error, 'script_args_invalid');
        const message = String(answer.payload.message);
        assert.ok(message.includes('args.text: required'), message);
        assert.ok(
          message.includes('args.letter_case: must be one of "fold", "keep"'),
          message,
        );
        assert.ok(
          message.includes(`It takes: ${JSON.stringify(INPUT)}`),
          message,
        );
      }
      assert.equal(s.runner.children.length, 0);
      const start = client.call('RunScript', {
        script_uri: uri,
        args: { text: 'a b', letter_case: 'fold' },
        wait: false,
      });
      await until(() => s.runner.children.length === 1);
      const child = s.runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      assert.equal((await start).payload.state, 'running');
      child.done({ words: 2 });
    } finally {
      await client.close();
    }
  });

  it('RunScripts refuses the call whole, the item named; nothing started', async () => {
    const { s, client } = await server();
    try {
      const uri = (await client.call('WriteScript', { script: TYPED })).payload
        .uri;
      const answer = await client.call('RunScripts', {
        runs: [
          { script: 'return 1' },
          { script_uri: uri, args: { text: 'x' } },
        ],
      });
      assert.equal(answer.isError, true);
      assert.equal(answer.payload.error, 'script_args_invalid');
      assert.ok(
        String(answer.payload.message).includes(
          'runs[1].args.letter_case: required',
        ),
        String(answer.payload.message),
      );
      assert.equal(s.runner.children.length, 0);
    } finally {
      await client.close();
    }
  });

  it('compact HandlerScript run checks the same', async () => {
    const { s, client } = await server('compact');
    try {
      const answer = await client.call('HandlerScript', {
        action: 'run',
        runs: [{ script: TYPED, args: {} }],
      });
      assert.equal(answer.payload.error, 'script_args_invalid');
      assert.equal(s.runner.children.length, 0);
    } finally {
      await client.close();
    }
  });

  it('a script without a typed header runs unchecked', async () => {
    const { s, client } = await server();
    try {
      const start = client.call('RunScript', {
        script: '/** A plain comment. */\nreturn args',
        args: { anything: 1 },
        wait: false,
      });
      await until(() => s.runner.children.length === 1);
      const child = s.runner.children[0];
      assert.ok(child !== undefined);
      child.ready();
      assert.equal((await start).payload.state, 'running');
      child.done(1);
    } finally {
      await client.close();
    }
  });
});
