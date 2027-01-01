/**
 * The batch read under the shipped profiles: every one but `debug` lists it on both families and transports (core its envelope tools,
 * compact `HandlerBatch`), the reads it takes say so, and a read is recorded
 * with nothing sent, then sent with the others and answered by its number.
 * The debugger's own batch is listed where the debugger is, and the
 * description of a list of names under all three. `tiny` lists none of them.
 *
 * Runs in the unit suite: the launchers in-process (stdio over an in-memory
 * transport, Streamable HTTP on 127.0.0.1:0) beside the ADT stand-in;
 * nothing leaves the machine.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  compactModifyEntries,
  compactRunEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import { SHIPPED_USE_CASES } from '../../../../guides/src/useCases';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { launch as launchHttp } from '../../../../server-runtime/src/http/launcher';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { launch as launchStdio } from '../../../../server-runtime/src/stdio/launcher';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { batchEntries } from '../../../lib/batch/eligibility';
import { ENVELOPE_SENTENCE } from '../../../lib/batch/sentence';
import {
  compactToolSetsOf,
  coreToolSets,
  type ToolSets,
} from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { envelopeResponse, innerRequests } from '../../helpers/batchEnvelope';
import { clientTransport } from '../../helpers/clientTransport';

/** The profiles that describe several objects in one call. */
const DESCRIBES: readonly string[] = [
  'read-code',
  'model',
  'quality',
  'development',
];

/** The prompts of the use cases but those of the user's own work. */
const USE_CASE_PROMPTS = SHIPPED_USE_CASES.filter(
  ({ group }) => group !== 'tiny',
).map(({ group, name }) => `${group}-${name}`);

const FAMILIES = {
  core: coreToolSets,
  compact: compactToolSetsOf({
    readOnly: compactReadOnlyEntries,
    data: compactDataEntries,
    modify: compactModifyEntries,
    run: compactRunEntries,
  }),
} as const;
type Family = keyof typeof FAMILIES;

const BATCH = {
  core: [
    'CreateReadEnvelope',
    'ExecuteReadEnvelope',
    'ListReadEnvelopes',
    'DiscardReadEnvelope',
  ],
  compact: ['HandlerBatch'],
} as const;
const DEBUG_BATCH = {
  core: ['DebugBatchBegin', 'DebugBatchEnd', 'DebugBatchAnswers'],
  compact: ['HandlerDebug'],
} as const;
/**
 * A read a batch takes, and what its description says of it: core's its
 * envelope sentence; compact's nothing of the batch — HandlerBatch alone
 * states the rule (`BATCH_RULE`).
 */
const READ = {
  core: { tool: 'GetClass', args: {}, sentence: ENVELOPE_SENTENCE },
  compact: {
    tool: 'HandlerRead',
    args: { object_type: 'CLASS' },
    sentence: undefined,
  },
} as const;

/** HandlerBatch's statement of the batch rule, and the words no other compact tool says. */
const BATCH_RULE =
  'In batch mode a call that can be recorded is answered by a number, its answer read after the batch ends; any other call is refused.';
const BATCH_WORDS = ['in batch mode', 'recordable', 'Runs outside'];
const Schema = z.object({
  properties: z.record(
    z.string(),
    z.object({
      enum: z.array(z.string()).optional(),
      const: z.string().optional(),
    }),
  ),
});

/** The values the batch sentences of `tools` name that the tool's own schema does not offer. */
function namedUnserved(
  family: Family,
  tools: readonly Pick<Tool, 'name' | 'description' | 'inputSchema'>[],
): { readonly faults: readonly string[]; readonly checked: number } {
  const faults: string[] = [];
  let checked = 0;
  for (const { name, description = '', inputSchema } of tools) {
    const sentence = description.slice(description.lastIndexOf(' When '));
    const words = new Set(sentence.split(/[^A-Za-z_/]+/));
    const { properties } = Schema.parse(inputSchema);
    const rules = batchEntries()
      .filter((entry) => entry.set === family && entry.tool === name)
      .flatMap(({ when }) => when ?? []);
    const offers = (argument: string): readonly string[] => {
      const { enum: several, const: one } = properties[argument] ?? {};
      return several ?? (one === undefined ? [] : [one]);
    };
    const served = new Set(rules.flatMap((rule) => offers(rule.argument)));
    for (const { argument, equals = [], notEquals = [] } of rules) {
      if (offers(argument).length === 0) continue;
      checked += 1;
      for (const value of [...equals, ...notEquals]) {
        if (words.has(value) && !served.has(value)) {
          faults.push(`${name}: ${argument} ${value}`);
        }
      }
    }
  }
  return { faults: [...new Set(faults)], checked };
}

const CLASSES = ['ZCL_DEMO_ONE', 'ZCL_DEMO_TWO'];
const ENVELOPE_PATH = '/communication/batch';

let standIn: AdtStandIn;
let root: string;
let envFile: string;
const savedEnv = { ...process.env };

before(async () => {
  for (const name of Object.keys(process.env)) {
    if (name.startsWith('SAP_') || name.startsWith('MCP_')) {
      delete process.env[name];
    }
  }
  standIn = await adtStandIn();
  // SAP answers an envelope part by part, each with the URL it was asked for.
  standIn.respond(
    ({ method, url }) => method === 'POST' && url.includes(ENVELOPE_PATH),
    ({ headers, body }) => {
      const parts = innerRequests({
        method: 'POST',
        url: ENVELOPE_PATH,
        timeout: 0,
        headers,
        data: body,
      });
      const { status, data } = envelopeResponse(
        parts.map(({ url }) => ({
          status: 200,
          headers: { 'content-type': 'text/plain' },
          body: `" read by ${url}`,
        })),
      );
      return {
        status,
        text: String(data),
        headers: {
          'content-type': 'multipart/mixed; boundary=batch_answer_placeholder',
        },
      };
    },
  );
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'batch-')));
  envFile = path.join(root, 'stand.env');
  fs.writeFileSync(
    envFile,
    [
      `SAP_URL=${standIn.url}`,
      'SAP_CLIENT=100',
      'SAP_AUTH_TYPE=basic',
      'SAP_CONNECTION_TYPE=http',
      'SAP_USERNAME=BATCH_USER',
      'SAP_PASSWORD=batch-password',
      '',
    ].join('\n'),
  );
});
after(async () => {
  await standIn.close();
  fs.rmSync(root, { recursive: true, force: true });
  process.env = { ...savedEnv };
});

const processLike = () =>
  Object.assign(new EventEmitter(), { stdin: new EventEmitter() });
const IDENTITY = { program: 'p', version: '0.0.0', packageName: 'p' };

interface Started {
  readonly client: Client;
  stop(): Promise<void>;
}

async function overStdio(
  tools: ToolSets,
  argv: readonly string[],
): Promise<Started> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const edges = processLike();
  let ended = (): void => {};
  const end = new Promise<void>((resolve) => {
    ended = resolve;
  });
  await launchStdio(
    readCoreConfig(
      [`--env-path=${envFile}`, ...argv],
      process.env,
      null,
      tools,
    ),
    { toolSet: tools, ...IDENTITY },
    {
      browserStrategy: () => {
        throw new Error('no login in this test');
      },
      stderr: () => {},
      exit: () => ended(),
      processLike: edges,
      platform: 'linux',
      transport: serverSide,
    },
  );
  const client = new Client({ name: 'batch', version: '1' });
  await client.connect(clientSide);
  return {
    client,
    stop: async () => {
      await client.close();
      edges.stdin.emit('end');
      await end;
    },
  };
}

async function overHttp(
  tools: ToolSets,
  argv: readonly string[],
): Promise<Started> {
  const server = await launchHttp(
    readHttpConfig(
      ['--host=127.0.0.1', '--port=0', ...argv],
      process.env,
      null,
      tools,
    ),
    { toolSet: tools, ...IDENTITY },
    { stderr: () => {}, exit: () => {}, processLike: processLike() },
  );
  assert.ok(server);
  const client = new Client({ name: 'batch', version: '1' });
  await client.connect(
    clientTransport(
      new StreamableHTTPClientTransport(
        new URL(`http://127.0.0.1:${server.listeningPort()}/mcp/stream/http`),
        {
          requestInit: {
            headers: {
              'x-sap-url': standIn.url,
              'x-sap-client': '100',
              'x-sap-login': 'BATCH_USER',
              'x-sap-password': 'batch-password',
            },
          },
        },
      ),
    ),
  );
  return {
    client,
    stop: async () => {
      await client.close();
      await server.stop();
    },
  };
}
const TRANSPORTS = { stdio: overStdio, http: overHttp } as const;
type Transport = keyof typeof TRANSPORTS;

const Answer = z.object({
  isError: z.boolean().optional(),
  content: z.array(z.object({ type: z.string(), text: z.string() })),
});
const Numbered = z.array(
  z.object({
    number: z.number(),
    isError: z.boolean().optional(),
    content: z.unknown(),
  }),
);
const Handles = z.object({
  state_handle: z.string().optional(),
  envelope_handle: z.string().optional(),
  number: z.number().optional(),
});

async function textOf(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  const answer = Answer.parse(await client.callTool({ name, arguments: args }));
  const text = answer.content.map((each) => each.text).join('\n');
  assert.notEqual(answer.isError, true, `${name}: ${text}`);
  return text;
}
const handlesOf = async (
  ...call: Parameters<typeof textOf>
): Promise<z.output<typeof Handles>> =>
  Handles.parse(JSON.parse(await textOf(...call)));

/** Reads both classes in one batch; answers what came back under each number. */
async function readTogether(
  client: Client,
  family: Family,
  transport: Transport,
): Promise<z.output<typeof Numbered>> {
  const core = family === 'core';
  // Over HTTP the batch is state of a long session.
  const session =
    transport === 'stdio'
      ? {}
      : {
          state_handle: (
            await handlesOf(
              client,
              core ? 'SessionOpen' : 'HandlerSession',
              core ? {} : { action: 'open' },
            )
          ).state_handle,
        };
  const begun = await handlesOf(
    client,
    core ? 'CreateReadEnvelope' : 'HandlerBatch',
    { ...(core ? {} : { action: 'begin' }), ...session },
  );
  const { tool, args } = READ[family];
  const into = core ? { envelope_handle: begun.envelope_handle } : {};
  const before = standIn.requests.length;
  for (const [index, name] of CLASSES.entries()) {
    const recorded = await textOf(client, tool, {
      ...args,
      ...(core ? { class_name: name } : { object_name: name }),
      ...into,
      ...session,
    });
    // An envelope's read answers its number, batch mode's nothing yet.
    if (core) {
      assert.equal(Handles.parse(JSON.parse(recorded)).number, index + 1);
    } else {
      assert.equal(recorded, '');
    }
  }
  assert.deepEqual(
    standIn.requests
      .slice(before)
      .filter(({ url }) => url.includes('zcl_demo')),
    [],
    'a recorded read is not sent',
  );
  const sent = standIn.requests.length;
  if (!core) {
    await textOf(client, 'HandlerBatch', { action: 'end', ...session });
  }
  const answers = await (core
    ? textOf(client, 'ExecuteReadEnvelope', { ...into, ...session })
    : textOf(client, 'HandlerBatch', {
        action: 'answers',
        numbers: [1, 2],
        ...session,
      }));
  assert.equal(
    standIn.requests
      .slice(sent)
      .filter(
        ({ method, url }) => method === 'POST' && url.includes(ENVELOPE_PATH),
      ).length,
    1,
    'one request for both',
  );
  return Numbered.parse(JSON.parse(answers));
}

for (const transport of ['stdio', 'http'] as const) {
  for (const family of ['core', 'compact'] as const) {
    describe(`${family}, ${transport}: the batches a profile lists`, () => {
      const start = (profile: string): Promise<Started> => {
        resetProcessLatchForTests();
        return TRANSPORTS[transport](FAMILIES[family], [
          '--system-type=onprem',
          '--set=ro',
          `--profile=${profile}`,
        ]);
      };

      for (const profile of [
        'read-code',
        'model',
        'changes',
        'quality',
        'support',
        'debug',
        'development',
      ]) {
        it(`${profile}: several reads go in one request`, async () => {
          const { client, stop } = await start(profile);
          try {
            const { tools } = await client.listTools();
            const listed = new Map(tools.map((tool) => [tool.name, tool]));
            for (const name of BATCH[family]) {
              assert.equal(listed.has(name), profile !== 'debug', name);
            }
            for (const name of DEBUG_BATCH[family]) {
              assert.equal(
                listed.has(name),
                profile === 'debug' || profile === 'development',
                name,
              );
            }
            if (family === 'core') {
              assert.equal(
                listed.has('DescribeByList'),
                DESCRIBES.includes(profile),
              );
            } else {
              assert.equal(
                JSON.stringify(
                  listed.get('HandlerSearch')?.inputSchema,
                ).includes('"describe"'),
                DESCRIBES.includes(profile),
              );
            }
            // `debug` reads no batch: its reads are followed one by one.
            if (profile === 'debug') return;
            const { tool, sentence } = READ[family];
            const description = listed.get(tool)?.description ?? '';
            if (sentence === undefined) {
              for (const words of BATCH_WORDS) {
                assert.ok(!description.includes(words), description);
              }
              assert.ok(
                listed.get('HandlerBatch')?.description?.includes(BATCH_RULE),
              );
            } else {
              assert.ok(description.includes(sentence), description);
            }
            const answers = await readTogether(client, family, transport);
            assert.deepEqual(
              answers.map(({ number, isError }) => [number, isError === true]),
              [
                [1, false],
                [2, false],
              ],
            );
            for (const [index, name] of CLASSES.entries()) {
              assert.ok(
                JSON.stringify(answers[index]).toUpperCase().includes(name),
                JSON.stringify(answers[index]),
              );
            }
          } finally {
            await stop();
          }
        });
      }

      it('tiny: none', async () => {
        const { client, stop } = await start('tiny');
        try {
          const { tools } = await client.listTools();
          const names = tools.map(({ name }) => name);
          assert.deepEqual(
            names.filter((name) =>
              [
                ...BATCH[family],
                ...DEBUG_BATCH[family],
                'DescribeByList',
                'HandlerSearch',
              ].includes(name),
            ),
            [],
          );
        } finally {
          await stop();
        }
      });
    });
  }
}

/** What a server of `family` started with `argv` lists: each tool's description and schema, and its prompts. */
async function listedWith(family: Family, argv: readonly string[]) {
  resetProcessLatchForTests();
  const { client, stop } = await overStdio(FAMILIES[family], [
    '--system-type=onprem',
    '--set=rw',
    '--profile=full',
    ...argv,
  ]);
  try {
    const { tools } = await client.listTools();
    const { prompts } = client.getServerCapabilities()?.prompts
      ? await client.listPrompts()
      : { prompts: [] };
    return {
      tools: new Map(tools.map((tool) => [tool.name, tool])),
      prompts: prompts.map(({ name }) => name),
    };
  } finally {
    await stop();
  }
}
const allowing = (...names: readonly string[]): readonly string[] => [
  '--default-action=deny',
  `--allow-actions=${names.join(',')}`,
];

describe('a read offers recording only where a batch can be opened and sent', () => {
  for (const denied of ['CreateReadEnvelope', 'ExecuteReadEnvelope']) {
    it(`core without ${denied}: neither the sentence nor envelope_handle`, async () => {
      const { tools } = await listedWith('core', [`--deny-actions=${denied}`]);
      const read = tools.get('GetClass');
      assert.ok(read);
      assert.ok(!read.description?.includes('envelope_handle'));
      assert.ok(!('envelope_handle' in (read.inputSchema.properties ?? {})));
    });
  }
  for (const denied of ['HandlerBatch.begin', 'HandlerBatch.end']) {
    it(`compact without ${denied}: no batch sentence`, async () => {
      const { tools } = await listedWith('compact', [
        `--deny-actions=${denied}`,
      ]);
      for (const name of ['HandlerRead', 'HandlerRun']) {
        const { description } = tools.get(name) ?? {};
        assert.ok(description, name);
        assert.ok(!description.includes('in batch mode'), description);
      }
    });
  }
});

describe('under a restriction no compact description says whether it records', () => {
  for (const [allowed, tool] of [
    ['HandlerTest.syntax.FUNCTION_MODULE', 'HandlerTest'],
    ['HandlerWrite.activate.PACKAGE', 'HandlerWrite'],
    ['HandlerWrite.activate.FUNCTION_MODULE', 'HandlerWrite'],
    ['HandlerRead.TABLE_TYPE', 'HandlerRead'],
  ] as const) {
    it(allowed, async () => {
      const { tools } = await listedWith(
        'compact',
        allowing(allowed, 'HandlerBatch'),
      );
      const description = tools.get(tool)?.description ?? '';
      assert.ok(description !== '', tool);
      for (const words of [...BATCH_WORDS, 'any value but']) {
        assert.ok(!description.includes(words), description);
      }
    });
  }
});

describe('a goal is offered where a call of its own reaches it', () => {
  for (const [family, helpers, changes] of [
    [
      'core',
      ['GetAbapKeywordDocumentation', 'DescribeByList'],
      ['GetPackage', 'CreatePackage', 'CheckPackage'],
    ],
    [
      'compact',
      ['HandlerSearch.keyword_documentation', 'HandlerSearch.describe'],
      ['HandlerRead.PACKAGE', 'HandlerWrite.create.PACKAGE'],
    ],
  ] as const) {
    it(`${family}: the keyword documentation and a list of names alone offer none`, async () => {
      const { prompts } = await listedWith(family, allowing(...helpers));
      assert.deepEqual(
        prompts.filter((name) => USE_CASE_PROMPTS.includes(name)),
        [],
      );
    });
    it(`${family}: creating a package offers writing code`, async () => {
      const { prompts } = await listedWith(family, allowing(...changes));
      assert.ok(prompts.includes('development-write-code'), prompts.join(', '));
    });
  }
});

for (const family of ['core', 'compact'] as const) {
  describe(`${family}: the batch sentence names what is served`, () => {
    const denied = family === 'core' ? 'GetTable' : 'HandlerRead.TABLE';
    for (const [title, argv] of [
      ...[
        'read-code',
        'model',
        'changes',
        'quality',
        'support',
        'debug',
        'development',
        'full',
      ].map((profile) => [profile, [`--profile=${profile}`]] as const),
      [
        `full without ${denied}`,
        ['--profile=full', `--deny-actions=${denied}`],
      ] as const,
    ]) {
      it(title, async () => {
        resetProcessLatchForTests();
        const { client, stop } = await overStdio(FAMILIES[family], [
          '--system-type=onprem',
          '--set=rw',
          ...argv,
        ]);
        try {
          const { tools } = await client.listTools();
          const { faults, checked } = namedUnserved(family, tools);
          assert.deepEqual(faults, []);
          if (family === 'core') {
            assert.ok(checked > 0);
          } else {
            // Compact describes no batch: HandlerBatch states the rule.
            const get = tools.find(({ name }) => name === 'HandlerRead');
            for (const words of BATCH_WORDS) {
              assert.ok(!(get?.description ?? '').includes(words));
            }
          }
        } finally {
          await stop();
        }
      });
    }
  });
}
