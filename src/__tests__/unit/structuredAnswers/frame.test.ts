import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { withoutDenied } from '../../../lib/access/withoutDenied';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { failureAnswerFromPayload } from '../../../lib/auth/answerFailure';
import { answerBackgroundStarted } from '../../../lib/backgroundRuns/answers';
import { longToolInTheCall } from '../../../lib/backgroundRuns/tools';
import { batchAnswersAnswer } from '../../../lib/batch/answers';
import { InstanceEnvelopes } from '../../../lib/batch/InstanceEnvelopes';
import {
  answerArm,
  answerEnvelope,
  answerWithStructure,
  BackgroundStartedArm,
  BaseHandlerGroup,
  BatchRecordedArm,
  CompositeHandlersRegistry,
  defineTool,
  EnvelopeRecordedArm,
  ErrorArm,
  itemError,
  outputJsonSchema,
  projectedAnswer,
  scriptEligible,
  typedFailurePayload,
  withAcknowledgments,
  withStructuredFailure,
} from '../../../lib/handlers';
import { HighLevelHandlersGroup } from '../../../lib/handlers/groups/HighLevelHandlersGroup';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { jsonAt, parseJson } from '../../../lib/json';
import { plainToolAnswer } from '../../../lib/toolResult';
import { return_error } from '../../../lib/utils';
import { servedDefinition } from '../../../lib/variantToolSet';
import { batchStand } from '../../helpers/batchStand';
import { recordingConnection } from '../../helpers/recordingConnection';
import { TestMcpServer } from '../../helpers/TestMcpServer';

const schema = answerEnvelope(
  z.discriminatedUnion('kind', [
    answerArm(z.object({ value: z.string() })),
    ErrorArm,
  ]),
);
const definition = {
  name: 'StructuredTest',
  description: 'Read a test value.',
  inputSchema: z.object({ value: z.string() }),
  outputSchema: schema,
};
const entry = defineTool(definition, async (_context, args) =>
  projectedAnswer(
    args,
    ({ value }) => ({
      isError: false,
      content: [{ type: 'text', text: value }],
    }),
    ({ value }) => ({ answer: { kind: 'answer', data: { value } } }),
  ),
);
const value = 'two channels\nwith an escape: "';
const structuredContent = { answer: { kind: 'answer', data: { value } } };
const content = [{ type: 'text' as const, text: value }];
class Group extends BaseHandlerGroup {
  protected groupName = 'Structured';
  getHandlers() {
    return [entry];
  }
}
async function clientOf(server: McpServer) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'structured-test', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

describe('structured answer frame', () => {
  it('direct definition and paired answer carry the schema and value', async () => {
    assert.equal(entry.toolDefinition.outputSchema, schema);
    assert.equal(scriptEligible(entry), true);
    const result = await entry.call(noConnectionContext(), { value });
    assert.deepEqual(result, { isError: false, content, structuredContent });
    assert.deepEqual(plainToolAnswer({ result }), {
      content,
      structuredContent,
    });
    assert.equal(schema.safeParse(result.structuredContent).success, true);
    assert.equal(
      schema.safeParse({ answer: { kind: 'answer', data: {} } }).success,
      false,
    );
    assert.equal(
      schema.safeParse({ answer: { kind: 'error', errors: [] } }).success,
      false,
    );
  });

  it('the variant can override the schema', () => {
    const other = answerEnvelope(answerArm(z.object({ number: z.number() })));
    const variant = {
      description: definition.description,
      inputSchema: definition.inputSchema,
    };
    const stated = {
      ...definition,
      variants: { onprem: variant, cloud: { ...variant, outputSchema: other } },
    };
    assert.equal(servedDefinition(stated, 'cloud')?.outputSchema, other);
    assert.equal(servedDefinition(stated, 'onprem')?.outputSchema, schema);
  });

  it('paired response adapter calls one typed read and preserves both projections', async () => {
    let readings = 0;
    const read = { value };
    const result = await answerWithStructure(
      { tool: definition.name, detail: 'full' },
      async () => {
        readings += 1;
        return { ok: true as const, getResult: () => ({ value: read }) };
      },
      (received) => {
        assert.equal(received, read);
        return received.value;
      },
      (received) => {
        assert.equal(received, read);
        return { answer: { kind: 'answer', data: received } };
      },
    );
    assert.equal(readings, 1);
    assert.deepEqual(result, { isError: false, content, structuredContent });
  });

  it('plain failures retain words and typed named failures retain their codes', () => {
    const result = return_error('read did not complete');
    assert.deepEqual(typedFailurePayload(result), {
      message: 'read did not complete',
    });
    const paired = withStructuredFailure(result);
    const parsed = answerEnvelope(ErrorArm).parse(paired.structuredContent);
    assert.equal(parsed.answer.errors[0]?.code, 'read_failed');
    assert.deepEqual(paired.content, result.content);
    assert.equal(
      itemError({
        message: 'refused',
        messages: [
          {
            type: 'E',
            text: 'refused',
            t100: { id: 'MESSAGE_CLASS', no: '001' },
          },
        ],
      }).code,
      'MESSAGE_CLASS/001',
    );
  });

  it('narrowing and the in-call long listing preserve variant schema overrides', () => {
    const cloud = answerEnvelope(answerArm(z.object({ count: z.number() })));
    const inputSchema = z.object({
      object_type: z.enum(['CLASS', 'TABLE']),
      background: z.boolean().optional(),
    });
    const variant = { description: definition.description, inputSchema };
    const stated = {
      ...definition,
      name: 'HandlerRead',
      inputSchema,
      variants: { onprem: variant, cloud: { ...variant, outputSchema: cloud } },
    };
    class NarrowGroup extends BaseHandlerGroup {
      protected groupName = 'Narrow';
      getHandlers() {
        return [
          defineTool(stated, async () => ({ content: [], structuredContent })),
        ];
      }
    }
    const groups = withoutDenied(
      [new NarrowGroup(noConnectionContext())],
      [parseDeniedEntry('HandlerRead.CLASS', 'test')],
    );
    const narrowed = groups
      .flatMap((group) => group.getHandlers())
      .find((each) => each.toolDefinition.name === 'HandlerRead');
    assert.ok(narrowed);
    const inCall = longToolInTheCall(narrowed.toolDefinition);
    assert.equal(inCall.outputSchema, schema);
    assert.equal(servedDefinition(inCall, 'cloud')?.outputSchema, cloud);
    assert.equal(servedDefinition(inCall, 'onprem')?.outputSchema, schema);
  });

  for (const enabled of [false, true]) {
    for (const path of ['group', 'registry', 'exporter', 'server']) {
      it(path + ' structured delivery ' + enabled, async (t) => {
        resetProcessLatchForTests();
        const connection = recordingConnection();
        const context = {
          ...noConnectionContext(),
          connection,
          systemType: 'onprem',
        };
        const group = new Group(context);
        const registry = new CompositeHandlersRegistry([group]);
        const server = new McpServer({ name: 'plain', version: '1' });
        let served: McpServer = server;
        if (path === 'group')
          group.registerHandlers(server, { structuredContent: enabled });
        if (path === 'registry')
          registry.registerAllTools(server, { structuredContent: enabled });
        if (path === 'exporter' || path === 'server') {
          t.mock.method(HighLevelHandlersGroup.prototype, 'getHandlers', () => [
            entry,
          ]);
          const exporter = new HandlerExporter({
            structuredContent: path === 'exporter' ? enabled : !enabled,
            systemType: 'onprem',
            includeReadOnly: false,
            includeSystem: false,
            includeSearch: false,
          });
          const direct = exporter
            .getHandlerEntries()
            .find((each) => each.toolDefinition.name === definition.name);
          assert.ok(direct);
          assert.equal(direct.toolDefinition.outputSchema, schema);
          assert.deepEqual(
            (await direct.call(context, { value })).structuredContent,
            structuredContent,
          );
          if (path === 'exporter')
            exporter.registerOnServer(server, () => connection);
          else
            served = new TestMcpServer({
              connection,
              systemType: 'onprem',
              handlersRegistry: exporter.createRegistry(),
              structuredContent: enabled,
            });
        }
        served.registerTool(
          'HostTool',
          {
            inputSchema: z.object({}),
            outputSchema: z.object({ host: z.boolean() }),
            annotations: { readOnlyHint: true },
          },
          () => ({ content: [], structuredContent: { host: true } }),
        );
        const client = await clientOf(served);
        try {
          const listed = (await client.listTools()).tools;
          const tool = listed.find((item) => item.name === definition.name);
          assert.ok(tool);
          // Core's server lists no output schema (owner, 2026-12-29); an
          // embedder's own registration on its server still does.
          const lists = enabled && path !== 'server';
          assert.equal('outputSchema' in tool, lists);
          if (lists)
            assert.deepEqual(tool.outputSchema, outputJsonSchema(schema));
          const result = await client.callTool({
            name: definition.name,
            arguments: { value },
          });
          assert.deepEqual(result.content, content);
          assert.equal('structuredContent' in result, enabled);
          if (enabled)
            assert.deepEqual(result.structuredContent, structuredContent);
          assert.deepEqual(
            (await client.callTool({ name: 'HostTool', arguments: {} }))
              .structuredContent,
            { host: true },
          );
          assert.equal(
            listed.find((item) => item.name === 'HostTool')?.annotations
              ?.readOnlyHint,
            true,
          );
        } finally {
          await client.close();
          await served.close();
        }
      });
    }
  }
  it('the SDK rejects missing or invalid structured results with a listed schema', async () => {
    const server = new McpServer({ name: 'negative', version: '1' });
    for (const name of ['Missing', 'Invalid']) {
      server.registerTool(
        name,
        { inputSchema: z.object({}), outputSchema: schema },
        () =>
          name === 'Missing'
            ? { content }
            : { content, structuredContent: { answer: {} } },
      );
    }
    const client = await clientOf(server);
    try {
      await client.listTools();
      for (const name of ['Missing', 'Invalid']) {
        const result = await client.callTool({ name, arguments: {} });
        assert.equal(result.isError, true);
        assert.notDeepEqual(result.content, content);
      }
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('errors retain typed original payload and legacy bytes', () => {
    const payload = {
      code: 'range_outside',
      message: 'Outside range',
      line: 4,
    };
    const error = failureAnswerFromPayload(payload);
    assert.equal(typedFailurePayload(error), payload);
    const paired = withStructuredFailure(error);
    assert.deepEqual(paired.content, error.content);
    assert.equal(paired.isError, true);
    assert.equal(schema.safeParse(paired.structuredContent).success, true);
    assert.deepEqual(paired.structuredContent, {
      answer: {
        kind: 'error',
        errors: [
          {
            object_type: null,
            object_name: null,
            code: payload.code,
            message: payload.message,
            // The payload's other fields: its code and message said once.
            details: { line: payload.line },
          },
        ],
      },
    });
  });

  it('registered acknowledgment arms extend rather than change the intrinsic schema', () => {
    const started = answerBackgroundStarted({
      run_handle: 'handle',
      tool: 'GetClass',
      object: '',
      started_at: 'date',
      kind: 'read',
    });
    const arms = withAcknowledgments(schema, [
      BackgroundStartedArm,
      EnvelopeRecordedArm,
      BatchRecordedArm,
    ]);
    assert.equal(schema.safeParse(started.structuredContent).success, false);
    assert.equal(arms.safeParse(started.structuredContent).success, true);
    assert.equal(
      arms.safeParse({
        answer: {
          kind: 'envelope_recorded',
          data: { envelope_handle: 'handle', number: 1 },
        },
      }).success,
      true,
    );
    assert.equal(
      arms.safeParse({ answer: { kind: 'batch_recorded', data: {} } }).success,
      true,
    );
    assert.equal(
      arms.safeParse({
        answer: { kind: 'batch_recorded', data: { number: 1 } },
      }).success,
      false,
    );
    assert.equal(arms.safeParse(structuredContent).success, true);
  });

  it('recorded answers keep payload association without changing serialized text', () => {
    const one = { number: 1, content, structuredContent };
    const two = { number: 2, content, structuredContent: { other: true } };
    const legacy = [
      { number: 1, content },
      { number: 2, content },
    ];
    const several = batchAnswersAnswer([one, two]);
    assert.deepEqual(several.content, [
      { type: 'text', text: JSON.stringify(legacy) },
    ]);
    assert.deepEqual(several.structuredContent, {
      answers: [
        { number: 1, structuredContent },
        { number: 2, structuredContent: two.structuredContent },
      ],
    });
    assert.deepEqual(
      batchAnswersAnswer([one]).structuredContent,
      structuredContent,
    );
  });
});

describe('deferred results over MCP', () => {
  afterEach(() => {
    mock.restoreAll();
    resetProcessLatchForTests();
  });
  for (const enabled of [false, true]) {
    it(
      'envelope, batch and background acknowledgments and results with switch ' +
        enabled,
      async () => {
        const inputSchema = z.object({
          value: z.string(),
          object_type: z.string().optional(),
          part: z.string().optional(),
          background: z.boolean().optional(),
        });
        const read = (name: string) =>
          defineTool(
            { ...definition, name, inputSchema },
            async (context, args) => {
              await context.connection.makeAdtRequest({
                method: 'GET',
                url: '/test/read',
                timeout: 0,
              });
              return entry.call(context, args);
            },
          );
        class DeferredGroup extends BaseHandlerGroup {
          protected groupName = 'Deferred';
          getHandlers() {
            return [
              read('GetClass'),
              read('HandlerRead'),
              read('SearchObject'),
            ];
          }
        }
        const store = new InMemoryBackgroundRuns();
        const s = await batchStand({
          tools: [],
          groups: [new DeferredGroup(noConnectionContext())],
          part: () => ({
            status: 200,
            body: value,
            headers: { 'content-type': 'text/plain' },
          }),
          envelopes: new InstanceEnvelopes({ keepRawParts: false }),
          backgroundRuns: store,
          freshConnections: true,
          structuredContent: enabled,
        });
        try {
          // A core server lists no output schema (owner, 2026-12-29); the
          // acknowledgments and results below carry their structured
          // content all the same.
          const listed = (await s.list()).tools;
          for (const name of [
            'GetClass',
            'HandlerRead',
            'SearchObject',
            'ExecuteReadEnvelope',
            'HandlerBatch',
            'GetBackgroundRun',
          ]) {
            assert.equal(
              listed.find((tool) => tool.name === name)?.outputSchema,
              undefined,
            );
          }
          const created = await s.call('CreateReadEnvelope');
          const handle = jsonAt(
            parseJson(created.content?.[0]?.text ?? ''),
            'envelope_handle',
          );
          assert.equal(typeof handle, 'string');
          const recorded = await s.call('GetClass', {
            value,
            envelope_handle: handle,
          });
          assert.notEqual(recorded.isError, true);
          assert.deepEqual(
            recorded.structuredContent,
            enabled
              ? {
                  answer: {
                    kind: 'envelope_recorded',
                    data: { envelope_handle: handle, number: 1 },
                  },
                }
              : undefined,
          );
          const executed = await s.call('ExecuteReadEnvelope', {
            envelope_handle: handle,
          });
          assert.notEqual(executed.isError, true);
          assert.deepEqual(
            executed.structuredContent,
            enabled ? structuredContent : undefined,
          );
          assert.equal(
            executed.content?.[0]?.text,
            JSON.stringify([{ number: 1, content }]),
          );

          s.begin();
          const batch = await s.call('HandlerRead', {
            value,
            object_type: 'CLASS',
            part: 'source',
            background: false,
          });
          assert.deepEqual(batch.content, []);
          assert.deepEqual(
            batch.structuredContent,
            enabled
              ? { answer: { kind: 'batch_recorded', data: {} } }
              : undefined,
          );
          await s.end();
          const answered = await s.call('HandlerBatch', {
            action: 'answers',
            number: 1,
          });
          assert.deepEqual(
            answered.structuredContent,
            enabled ? structuredContent : undefined,
          );
          assert.equal(
            answered.content?.[0]?.text,
            JSON.stringify([{ number: 1, content }]),
          );

          const started = await s.call('SearchObject', {
            value,
            background: true,
          });
          assert.notEqual(started.isError, true, JSON.stringify(started));
          const data = BackgroundStartedArm.shape.data.parse(
            parseJson(started.content?.[0]?.text ?? ''),
          );
          assert.deepEqual(
            started.structuredContent,
            enabled
              ? { answer: { kind: 'background_started', data } }
              : undefined,
          );
          const key = s.server.sessionKey;
          assert.ok(key);
          // Wait on the run's store, without consuming its read-once answer.
          while (store.get(key, data.run_handle)?.state === 'running') {
            await new Promise<void>((resolve) => setImmediate(resolve));
          }
          const finished = await s.call('GetBackgroundRun', {
            run_handle: data.run_handle,
          });
          assert.deepEqual(
            finished.structuredContent,
            enabled ? structuredContent : undefined,
          );
          assert.deepEqual(finished.content?.slice(1), content);
        } finally {
          await s.close();
        }
      },
    );
  }
});

describe('a compact server lists the schemas core no longer lists', () => {
  afterEach(() => {
    mock.restoreAll();
    resetProcessLatchForTests();
  });
  it('the reads are listed with their schema and its acknowledgment arms', async () => {
    const inputSchema = z.object({
      value: z.string(),
      object_type: z.string().optional(),
      part: z.string().optional(),
      background: z.boolean().optional(),
    });
    class DeferredGroup extends BaseHandlerGroup {
      protected groupName = 'Deferred';
      getHandlers() {
        return ['GetClass', 'HandlerRead', 'SearchObject'].map((name) =>
          defineTool({ ...definition, name, inputSchema }, entry.call),
        );
      }
    }
    const s = await batchStand({
      tools: [],
      groups: [new DeferredGroup(noConnectionContext())],
      part: () => ({ status: 200, body: value }),
      envelopes: new InstanceEnvelopes({ keepRawParts: false }),
      backgroundRuns: new InMemoryBackgroundRuns(),
      freshConnections: true,
      structuredContent: true,
      toolSetKind: 'compact',
    });
    try {
      const listed = (await s.list()).tools;
      const kindsOf = (name: string) =>
        JSON.stringify(listed.find((tool) => tool.name === name)?.outputSchema);
      // Each read lists its schema with the arms of what it may answer
      // instead: a read envelope records GetClass and SearchObject;
      // HandlerRead runs in the background and is recorded by the batch.
      for (const [name, arms] of [
        ['GetClass', ['answer', 'envelope_recorded']],
        ['SearchObject', ['answer', 'envelope_recorded']],
        ['HandlerRead', ['answer', 'background_started', 'batch_recorded']],
      ] as const) {
        const kinds = kindsOf(name);
        for (const arm of arms)
          assert.ok(
            kinds.includes(`"const":"${arm}"`),
            `${name} ${arm}: ${kinds}`,
          );
      }
    } finally {
      await s.close();
    }
  });
});
