/**
 * The tiny binaries' prompts (spec §6): written for scripts, listed on the
 * tiny kinds only. tiny lists `analyse-object`, `where-used-impact` and
 * `change-object`; tiny-ro the first two, its scripts changing nothing.
 * Each text points to the script guide (`mcp-abap://guide/scripts`) and the
 * library's catalog, tells the model to run a fitting library script by
 * its URI or to write one, and to pass data through resources — and names
 * no tool the model is not served: never a direct call. `change-object`
 * names the activation, done by the script. With the library switched off
 * (`--script-library=off`) no catalog is named and the text says to write
 * a script.
 *
 * Runs in the unit suite: the real stdio launcher over an in-memory
 * transport, inspection mode (no destination); nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { launch as launchStdio } from '../../../../server-runtime/src/stdio/launcher';
import {
  fullToolSet,
  registryOf,
  type ToolSet,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from '../../../lib/toolSet';
import { toolsNamed } from '../../helpers/promptArguments';

const GUIDE = 'mcp-abap://guide/scripts';
const CATALOG = 'mcp-abap://library/analytics';
const TINY = ['analyse-object', 'where-used-impact', 'change-object'];
const TINY_RO = ['analyse-object', 'where-used-impact'];

const savedEnv = process.env;
afterEach(() => {
  process.env = savedEnv;
});

/** Every tool name the full set serves: a text naming one calls it. */
const KNOWN = new Set(
  registryOf(fullToolSet, 'stdio', { dataTools: true })
    .getHandlerGroups()
    .flatMap((group) =>
      group.getHandlers().map((entry) => entry.toolDefinition.name),
    ),
);

/** A client of the stdio launcher of `toolSet`, started with `argv`. */
async function tinyClient(
  toolSet: ToolSet,
  argv: readonly string[] = [],
): Promise<Client> {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(savedEnv)) {
    if (!key.startsWith('SAP_') && !key.startsWith('MCP_')) clean[key] = value;
  }
  process.env = { ...clean, SAP_SYSTEM_TYPE: 'onprem' };
  const exits: number[] = [];
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await launchStdio(
    readCoreConfig([...argv], process.env, null, toolSet),
    {
      toolSet,
      program: 'mcp-abap-adt-tiny',
      version: '0.0.0',
      packageName: '@mcp-abap-adt/tiny',
    },
    {
      browserStrategy: () => {
        throw new Error('no login in this test');
      },
      stderr: () => {},
      exit: (code) => {
        exits.push(code);
      },
      processLike: Object.assign(new EventEmitter(), {
        stdin: new EventEmitter(),
      }),
      platform: 'linux',
      transport: serverSide,
    },
  );
  assert.deepEqual(exits, []);
  const client = new Client({ name: 'tiny-prompts', version: '1' });
  await client.connect(clientSide);
  return client;
}

/** The text `prompts/get` answers for `name`. */
async function textOf(
  client: Client,
  name: string,
  args: Record<string, string>,
): Promise<string> {
  const { messages } = await client.getPrompt({ name, arguments: args });
  return messages
    .map(({ content }) => (content.type === 'text' ? content.text : ''))
    .join('\n');
}

const ARGS: Readonly<Record<string, Record<string, string>>> = {
  'analyse-object': { object_type: 'CLAS', name: 'ZCL_TINY_DEMO' },
  'where-used-impact': { object_type: 'CLAS', name: 'ZCL_TINY_DEMO' },
  'change-object': {
    object_type: 'CLAS',
    name: 'ZCL_TINY_DEMO',
    change: 'rename the method RUN to EXECUTE',
  },
};

describe('the tiny prompts', () => {
  it('tiny lists the three prompts, tiny-ro two', async () => {
    for (const [set, expected] of [
      [tinyToolSet, TINY],
      [tinyReadOnlyToolSet, TINY_RO],
    ] as const) {
      const client = await tinyClient(set);
      try {
        const listed = (await client.listPrompts()).prompts.map(
          (prompt) => prompt.name,
        );
        assert.deepEqual(listed, expected);
      } finally {
        await client.close();
      }
    }
  });

  it('each text points to the script guide and the library catalog, and names no tool the model is not served', async () => {
    for (const set of [tinyToolSet, tinyReadOnlyToolSet]) {
      const client = await tinyClient(set);
      try {
        const served = new Set(
          (await client.listTools()).tools.map((tool) => tool.name),
        );
        for (const { name } of (await client.listPrompts()).prompts) {
          const args = ARGS[name];
          assert.ok(args !== undefined, name);
          const text = await textOf(client, name, args);
          assert.ok(text.includes(GUIDE), `${name}: ${text}`);
          assert.ok(text.includes(CATALOG), `${name}: ${text}`);
          assert.ok(text.includes('script_uri'), `${name}: ${text}`);
          assert.ok(text.includes('WriteScript'), `${name}: ${text}`);
          assert.ok(text.includes('resource'), `${name}: ${text}`);
          assert.ok(text.includes(JSON.stringify(args.name)), text);
          assert.deepEqual(
            toolsNamed(text, KNOWN).filter((tool) => !served.has(tool)),
            [],
            `${name} names a tool the model is not served`,
          );
        }
      } finally {
        await client.close();
      }
    }
  });

  it('change-object on tiny names the activation, done by a script', async () => {
    const client = await tinyClient(tinyToolSet);
    try {
      const text = await textOf(
        client,
        'change-object',
        ARGS['change-object'] ?? {},
      );
      assert.ok(text.includes('activate'), text);
      // Every step's answer checked: a failed read or write ends the
      // script with that answer, and nothing is activated after it.
      assert.ok(text.includes('isError'), text);
      assert.ok(
        text.includes('After a failed read or write nothing is activated.'),
        text,
      );
      assert.ok(
        text.includes(JSON.stringify('rename the method RUN to EXECUTE')),
      );
    } finally {
      await client.close();
    }
  });

  it('with the library switched off, the texts say to write a script and name no catalog', async () => {
    const client = await tinyClient(tinyToolSet, ['--script-library=off']);
    try {
      const listed = (await client.listPrompts()).prompts.map(
        (prompt) => prompt.name,
      );
      assert.deepEqual(listed, TINY);
      for (const name of listed) {
        const text = await textOf(client, name, ARGS[name] ?? {});
        assert.ok(text.includes(GUIDE), `${name}: ${text}`);
        assert.equal(text.includes('mcp-abap://library'), false, text);
        assert.ok(text.includes('Write a script'), `${name}: ${text}`);
      }
    } finally {
      await client.close();
    }
  });

  it('--deny-actions=WriteResource: no text asks a script to write a resource', async () => {
    const client = await tinyClient(tinyToolSet, [
      '--deny-actions=WriteResource',
    ]);
    try {
      const text = await textOf(
        client,
        'analyse-object',
        ARGS['analyse-object'] ?? {},
      );
      assert.equal(text.includes('WriteResource'), false, text);
      assert.equal(text.includes('as resources'), false, text);
      assert.ok(text.includes('as its result'), text);
    } finally {
      await client.close();
    }
  });

  it('--allow-actions=ActivateObjects: a script cannot read or update source, so change-object is not listed', async () => {
    const client = await tinyClient(tinyToolSet, [
      '--allow-actions=ActivateObjects',
    ]);
    try {
      // No prompt is left: the server lists none and offers no prompts at all.
      const listed =
        client.getServerCapabilities()?.prompts === undefined
          ? []
          : (await client.listPrompts()).prompts.map((prompt) => prompt.name);
      assert.equal(listed.includes('change-object'), false, listed.join(' '));
      assert.equal(listed.includes('analyse-object'), false, listed.join(' '));
    } finally {
      await client.close();
    }
  });

  it("a blank argument is refused in the prompts' words", async () => {
    const client = await tinyClient(tinyToolSet);
    try {
      await assert.rejects(
        textOf(client, 'analyse-object', { object_type: 'CLAS', name: ' ' }),
        /analyse-object: name is required\./,
      );
    } finally {
      await client.close();
    }
  });
});
