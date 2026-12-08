import assert from 'node:assert/strict';
import { it, mock } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { compactToolSet } from '../../../../compact/src/launcher';
import { CompactReadOnlyHandlersGroup } from '../../../../compact-readonly-entries/src/group';
import { EmbeddableMcpServer } from '../../../embeddable/EmbeddableMcpServer';
import {
  handleGetNodeStructure,
  TOOL_DEFINITION as NodeStructure,
} from '../../../handlers/system/low/handleGetNodeStructure';
import { handleGetObjectOutline } from '../../../handlers/system/readonly/handleGetObjectOutline';
import {
  parseAllowedEntry,
  parseDeniedEntry,
} from '../../../lib/access/deniedActions';
import { withoutDenied } from '../../../lib/access/withoutDenied';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../lib/batch/availability';
import { CompactBackgroundRunHandlersGroup } from '../../../lib/compact/backgroundRuns/group';
import { defineTool } from '../../../lib/handlers';
import type {
  HandlerContext,
  IHandlerGroup,
  ToolArgs,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { isJsonObject, jsonAt, parseJson } from '../../../lib/json';
import { registerFreshConnectionFactory } from '../../../lib/packageSessions';
import { declareSystemKind } from '../../../lib/systemKind';
import type { ToolResultLike } from '../../../lib/toolResult';
import { registryOf } from '../../../lib/toolSet';
import { servedDefinition } from '../../../lib/variantToolSet';
import { corpusBody } from '../../helpers/adtCorpus';
import { batchStand } from '../../helpers/batchStand';
import { recordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import { world } from '../../helpers/sourcePartsWorld';
import { realRunner, sapConnection, stand } from '../scriptRuns/runHarness';
import { checkedAnswer, rejectsAnswer } from './checkAnswer';

const variants = ['onprem', 'cloud'] as const;
type Variant = (typeof variants)[number];
const details = ['terse', 'medium', 'full', 'raw'] as const;
const source = 'first.\r\nsecond.\r\n';
const metadata =
  '<adtcore:metadata xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:name="PACKAGE"/></adtcore:metadata>';
const packageMetadata = corpusBody(
  'read-metadata-package--01-packages-zmcpshrpkg',
);
const nodeDocument = corpusBody('read-object-tree-structure--01-nodestructure');
const nodeObjects = corpusBody('read-object-tree-structure--02-nodestructure');
const incompleteNode =
  '<asx:abap xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><TREE_CONTENT><SEU_ADT_REPOSITORY_OBJ_NODE><OBJECT_TYPE/><OBJECT_NAME>Error loading node:</OBJECT_NAME><TECH_NAME>SAP_TEXT</TECH_NAME></SEU_ADT_REPOSITORY_OBJ_NODE><SEU_ADT_REPOSITORY_OBJ_NODE><OBJECT_TYPE>TABL/DT</OBJECT_TYPE><OBJECT_URI>/sap/bc/adt/ddic/tables/object</OBJECT_URI></SEU_ADT_REPOSITORY_OBJ_NODE></TREE_CONTENT></DATA></asx:values></asx:abap>';
const emptyNode =
  '<asx:abap xmlns:asx="http://www.sap.com/abapxml"><asx:values><DATA><TREE_CONTENT/></DATA></asx:values></asx:abap>';
const searchDocument = corpusBody(
  'read-package-quick-search-mask--01-quick-search',
);
const references = corpusBody(
  'read-where-used-list-structure--01-informationsystem-usagereferences',
);

function context(variant: Variant, ...data: string[]) {
  const connection = recordingConnection(data.map((body) => ({ data: body })));
  declareSystemKind(connection, variant);
  const batchAvailability = createBatchAvailability();
  batchAvailability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
  return { connection, systemType: variant, batchAvailability };
}
const nodeEntry = defineTool(NodeStructure, handleGetNodeStructure);
function entry(variant: Variant, name: string) {
  if (name === 'GetNodeStructureLow') return nodeEntry;
  const result = servedEntries(variant).get(name);
  assert.ok(result, name);
  return result;
}
function schema(variant: Variant, name: string) {
  const result = servedDefinition(
    entry(variant, name).toolDefinition,
    variant,
  )?.outputSchema;
  assert.ok(result, name);
  return result;
}

function legacy(result: ToolResultLike) {
  return { content: result.content, isError: result.isError };
}
async function parity(
  variant: Variant,
  compact: string,
  compactArgs: ToolArgs,
  full: string,
  fullArgs: ToolArgs,
  compactContext: HandlerContext,
  fullContext: HandlerContext,
  operation: string,
) {
  const expected = await entry(variant, full).call(fullContext, fullArgs);
  const actual = await entry(variant, compact).call(
    compactContext,
    compactArgs,
  );
  assert.deepEqual(legacy(actual), legacy(expected));
  assert.notEqual(actual.isError, true, JSON.stringify(actual));
  await checkedAnswer(schema(variant, full), expected);
  await checkedAnswer(schema(variant, compact), actual);
  const expectedAnswer = expected.structuredContent?.answer;
  assert.ok(expectedAnswer !== undefined && isJsonObject(expectedAnswer));
  assert.deepEqual(actual.structuredContent, {
    answer: { ...expectedAnswer, operation },
  });
  return actual;
}

for (const variant of variants) {
  it(`${variant}: all system listing details and package contents reuse the direct answer`, async () => {
    for (const detail of details) {
      for (const test of [
        {
          action: 'search_object',
          full: 'SearchObject',
          args: { object_name: 'OBJECT*', detail },
          bodies: [searchDocument],
        },
        {
          action: 'where_used',
          full: 'GetWhereUsed',
          args: { object_type: 'TABL/DS', object_name: 'OBJECT', detail },
          bodies: [references],
        },
      ]) {
        const a = context(variant, ...test.bodies);
        const b = context(variant, ...test.bodies);
        await parity(
          variant,
          'HandlerSystem',
          { ...test.args, action: test.action },
          test.full,
          test.args,
          a,
          b,
          test.action,
        );
        assert.deepEqual(a.connection.requests, b.connection.requests);
      }
      const a = context(variant, emptyNode);
      const b = context(variant, emptyNode);
      const args = {
        package_name: 'PACKAGE',
        include_descriptions: false,
        detail,
      };
      await parity(
        variant,
        'HandlerGet',
        { ...args, object_type: 'PACKAGE', part: 'contents' },
        'GetPackageContents',
        args,
        a,
        b,
        'PACKAGE.contents',
      );
      assert.deepEqual(a.connection.requests, b.connection.requests);
    }
  });

  it(`${variant}: table/class source, metadata, size and ranges preserve reads and text`, async () => {
    for (const test of [
      { member: 'TABLE', full: 'GetTable', name: { table_name: 'OBJECT' } },
      { member: 'CLASS', full: 'GetClass', name: { class_name: 'OBJECT' } },
    ]) {
      for (const part of ['source', 'metadata', 'size'] as const) {
        const a = context(variant, part === 'metadata' ? metadata : source);
        const b = context(variant, part === 'metadata' ? metadata : source);
        const args = {
          ...test.name,
          part,
          ...(part === 'source' ? { start_line: 2, end_line: 2 } : {}),
        };
        const actual = await parity(
          variant,
          'HandlerGet',
          { ...args, object_type: test.member },
          test.full,
          args,
          a,
          b,
          test.member + '.' + part,
        );
        assert.equal(a.connection.requests.length, 1);
        assert.deepEqual(a.connection.requests, b.connection.requests);
        const value = actual.structuredContent?.answer;
        assert.ok(value && isJsonObject(value));
        await rejectsAnswer(schema(variant, 'HandlerGet'), {
          answer: {
            ...value,
            operation: test.member + (part === 'source' ? '.size' : '.source'),
          },
        });
      }
    }
  });

  it(`${variant}: node structure details, actual IDs, shared records, and blank ambiguity`, async () => {
    for (const detail of details) {
      for (const body of [nodeDocument, nodeObjects, incompleteNode]) {
        const a = context(variant, body);
        const b = context(variant, body);
        const args = {
          parent_type: 'DEVC/K',
          parent_name: 'PACKAGE',
          detail,
          with_short_descriptions: body !== nodeDocument,
        };
        const read = await parity(
          variant,
          'HandlerGet',
          {
            part: 'node_structure',
            object_adt_type: args.parent_type,
            object_name: args.parent_name,
            detail,
            with_short_descriptions: args.with_short_descriptions,
          },
          'GetNodeStructureLow',
          args,
          a,
          b,
          'node_structure',
        );
        assert.deepEqual(a.connection.requests, b.connection.requests);
        assert.equal(a.connection.requests.length, 1);
        if (detail !== 'raw') {
          assert.equal(
            jsonAt(read.structuredContent, 'answer', 'data', 'node_id'),
            '000000',
          );
          const c = context(variant, body);
          const byType = await entry(variant, 'GetObjectsByType').call(c, {
            ...args,
            parent_tech_name: 'PACKAGE',
            node_id: '000000',
          });
          const items = jsonAt(
            read.structuredContent,
            'answer',
            'data',
            'items',
          );
          const other = jsonAt(
            byType.structuredContent,
            'answer',
            'data',
            'items',
          );
          assert.ok(Array.isArray(items) && Array.isArray(other));
          if (body === incompleteNode) {
            assert.equal(
              jsonAt(
                read.structuredContent,
                'answer',
                'data',
                'totals',
                'not_loaded',
              ),
              1,
            );
            assert.ok(
              items.some(
                (item) =>
                  jsonAt(item, 'object_name') === null &&
                  jsonAt(item, 'role') === 'result',
              ),
            );
          }
          // Only GetObjectsByType's parent includes its caller-supplied technical name.
          assert.deepEqual(
            items.map((item) => {
              assert.ok(isJsonObject(item));
              const { parent: _parent, ...rest } = item;
              return rest;
            }),
            other.map((item) => {
              assert.ok(isJsonObject(item));
              const { parent: _parent, ...rest } = item;
              return rest;
            }),
          );
        }
      }
      const a = context(variant, '');
      const compact = await entry(variant, 'HandlerGet').call(a, {
        part: 'node_structure',
        object_adt_type: 'DEVC/K',
        object_name: 'PACKAGE',
        node_id: '29',
        detail,
      });
      await checkedAnswer(schema(variant, 'HandlerGet'), compact);
      assert.equal(a.connection.requests.length, 1);
      const b = context(variant, '', packageMetadata);
      const low = await entry(variant, 'GetNodeStructureLow').call(b, {
        parent_type: 'DEVC/K',
        parent_name: 'PACKAGE',
        node_id: '29',
        detail,
      });
      await checkedAnswer(schema(variant, 'GetNodeStructureLow'), low);
      assert.notEqual(low.isError, true, JSON.stringify(low));
      assert.equal(b.connection.requests.length, 2);
      if (detail === 'raw') {
        assert.deepEqual(
          jsonAt(compact.structuredContent, 'answer', 'data', 'responses'),
          [{ status: 200, body: '' }],
        );
        assert.deepEqual(
          jsonAt(low.structuredContent, 'answer', 'data', 'responses'),
          [
            { status: 200, body: '' },
            { status: 200, body: packageMetadata },
          ],
        );
      } else {
        assert.match(
          String(jsonAt(compact.structuredContent, 'answer', 'data', 'blank')),
          /package holds no objects/,
        );
        assert.equal(
          jsonAt(compact.structuredContent, 'answer', 'data', 'node_id'),
          '29',
        );
        assert.equal(
          jsonAt(low.structuredContent, 'answer', 'data', 'blank'),
          undefined,
        );
      }
    }
  });

  it(`${variant}: partial targets and outline views, including index pages`, async () => {
    const args = { object_name: 'zprog' };
    const compact = { ...args, object_type: 'PROGRAM' };
    const full = { ...args, object_type: 'PROG/P' };
    for (const view of ['kinds', 'parts'] as const) {
      const a = world({}, variant);
      const b = world({}, variant);
      await parity(
        variant,
        'HandlerGetPartial',
        { ...compact, view },
        'GetObjectOutline',
        { ...full, view },
        { connection: a },
        { connection: b },
        view,
      );
      assert.deepEqual(a.lines(), b.lines());
    }
    const targets = [{ address: { type: 'PROG/PU', name: 'CALC' } }];
    const a = world({}, variant);
    const b = world({}, variant);
    await parity(
      variant,
      'HandlerGetPartial',
      { ...compact, targets },
      'GetSourcePart',
      { ...full, targets },
      { connection: a },
      { connection: b },
      'targets',
    );
    assert.deepEqual(a.lines(), b.lines());
    const page = async (offset: number) => {
      const connection = world({}, variant);
      const result = await entry(variant, 'HandlerGetPartial').call(
        { connection },
        { ...compact, view: 'index', limit: 1, offset },
      );
      assert.notEqual(result.isError, true, JSON.stringify(result));
      await checkedAnswer(schema(variant, 'HandlerGetPartial'), result);
      const fullWorld = world({}, variant);
      const expected = await handleGetObjectOutline(
        { connection: fullWorld },
        { object_type: 'PROG/P', object_name: 'zprog', detail: 'terse' },
        { limit: 1, offset },
      );
      assert.deepEqual(legacy(result), legacy(expected));
      const answer = expected.structuredContent?.answer;
      assert.ok(answer !== undefined && isJsonObject(answer));
      assert.deepEqual(result.structuredContent, {
        answer: { ...answer, operation: 'index' },
      });
      assert.deepEqual(connection.lines(), fullWorld.lines());
      return result;
    };
    const first = await page(0);
    const next = jsonAt(
      first.structuredContent,
      'answer',
      'data',
      'next_offset',
    );
    assert.equal(next, 1);
    const second = await page(1);
    assert.notDeepEqual(
      jsonAt(first.structuredContent, 'answer', 'data', 'elements'),
      jsonAt(second.structuredContent, 'answer', 'data', 'elements'),
    );
    const old = parseJson(second.content?.[0]?.text ?? '');
    // The native index view has the same pagination convention in both channels.
    assert.equal(
      jsonAt(second.structuredContent, 'answer', 'data', 'offset'),
      1,
    );
    assert.ok(old !== undefined);
  });

  it(`${variant}: mixed unstructured successes explicitly identify the dispatched route`, async () => {
    const args = { program_name: 'OBJECT' };
    const a = context(variant, source);
    const b = context(variant, source);
    const full = await entry(variant, 'GetProgram').call(b, args);
    const compact = await entry(variant, 'HandlerGet').call(a, {
      ...args,
      object_type: 'PROGRAM',
    });
    assert.notEqual(compact.isError, true);
    assert.deepEqual(legacy(compact), legacy(full));
    await checkedAnswer(schema(variant, 'HandlerGet'), compact);
    assert.deepEqual(compact.structuredContent, {
      answer: { kind: 'unstructured', operation: 'PROGRAM.source' },
    });
    await rejectsAnswer(schema(variant, 'HandlerGet'), {
      answer: { kind: 'unstructured', operation: 'TABLE.source' },
    });
    const trans = await entry(variant, 'HandlerSystem').call(
      context(variant, ''),
      { action: 'transports', user: 'USER' },
    );
    assert.notEqual(trans.isError, true, JSON.stringify(trans));
    await checkedAnswer(schema(variant, 'HandlerSystem'), trans);
    assert.deepEqual(trans.structuredContent, {
      answer: { kind: 'unstructured', operation: 'transports' },
    });
    await rejectsAnswer(schema(variant, 'HandlerSystem'), {
      answer: { kind: 'unstructured', operation: 'search_object' },
    });
  });
}

it('deny-list narrowing removes the output operations and partial root types it removes from input', async () => {
  const groups = compactToolSet.groups(noConnectionContext(), 'stdio', {
    dataTools: false,
  });
  const denied = [
    'HandlerGet.TABLE',
    'HandlerSystem.search_object',
    'HandlerGetPartial.PROGRAM',
  ].map((name) => parseDeniedEntry(name, 'test'));
  const narrowed = withoutDenied(groups, denied).flatMap((group) =>
    group.getHandlers(),
  );
  for (const variant of variants) {
    for (const name of ['HandlerGet', 'HandlerSystem', 'HandlerGetPartial']) {
      const found = narrowed.find((each) => each.toolDefinition.name === name);
      assert.ok(found);
      const reduced = servedDefinition(
        found.toolDefinition,
        variant,
      )?.outputSchema;
      assert.ok(reduced);
      const ctx = context(
        variant,
        name === 'HandlerSystem' ? searchDocument : source,
      );
      const original =
        name === 'HandlerGetPartial'
          ? await entry(variant, name).call(
              { connection: world({}, variant) },
              { object_type: 'PROGRAM', object_name: 'zprog', view: 'kinds' },
            )
          : await entry(variant, name).call(
              ctx,
              name === 'HandlerGet'
                ? { object_type: 'TABLE', table_name: 'OBJECT' }
                : { action: 'search_object', object_name: 'OBJECT*' },
            );
      assert.notEqual(original.isError, true, JSON.stringify(original));
      assert.ok(original.structuredContent);
      await rejectsAnswer(reduced, original.structuredContent);
    }
  }
});

it('real SDK lists and delivers compact schemas only when opted in', async () => {
  for (const variant of variants) {
    const legacyAnswer: object[] = [];
    for (const structuredContent of [false, true]) {
      const server = new McpServer({
        name: 'compact-structured',
        version: '1',
      });
      const client = new Client({ name: 'compact-test', version: '1' });
      const ctx = { connection: world({}, variant), systemType: variant };
      const bodies = [searchDocument, source, source];
      registerFreshConnectionFactory(ctx.connection, async () => {
        const body = bodies.shift();
        assert.ok(body !== undefined);
        return context(variant, body).connection;
      });
      const group = new CompactReadOnlyHandlersGroup(ctx);
      group.registerHandlersOnCall(server, async () => ctx, {
        structuredContent,
      });
      const [ct, st] = InMemoryTransport.createLinkedPair();
      try {
        await Promise.all([server.connect(st), client.connect(ct)]);
        const tools = (await client.listTools()).tools;
        assert.deepEqual(
          tools
            .filter((tool) => tool.outputSchema !== undefined)
            .map((tool) => tool.name)
            .sort(),
          structuredContent
            ? ['HandlerGet', 'HandlerGetPartial', 'HandlerSystem']
            : [],
        );
        const calls = [
          {
            name: 'HandlerSystem',
            arguments: { action: 'search_object', object_name: 'OBJECT*' },
          },
          {
            name: 'HandlerGet',
            arguments: { object_type: 'TABLE', table_name: 'OBJECT' },
          },
          {
            name: 'HandlerGet',
            arguments: { object_type: 'PROGRAM', program_name: 'OBJECT' },
          },
          {
            name: 'HandlerGetPartial',
            arguments: {
              object_type: 'PROGRAM',
              object_name: 'zprog',
              view: 'index',
              limit: 1,
            },
          },
        ];
        for (const [index, call] of calls.entries()) {
          const result = await client.callTool(call);
          assert.notEqual(result.isError, true, JSON.stringify(result));
          assert.ok(Array.isArray(result.content));
          if (!structuredContent) {
            assert.equal(Object.hasOwn(result, 'structuredContent'), false);
            legacyAnswer.push(result.content);
          } else {
            assert.deepEqual(result.content, legacyAnswer[index]);
            assert.ok(
              schema(variant, call.name).safeParse(result.structuredContent)
                .success,
            );
          }
        }
      } finally {
        await client.close();
        await server.close();
      }
    }
  }
});

it('compact set: QuickJS reads search records with the MCP delivery switch off and on', async () => {
  for (const structuredContent of [false, true]) {
    const run = stand({ runner: realRunner() });
    const fresh = async () => {
      const connection = sapConnection('compact-run', 'RUN_USER');
      const initial = connection.makeAdtRequest.bind(connection);
      const recorded = recordingConnection([{ data: searchDocument }]);
      connection.makeAdtRequest = (options) =>
        options.url.includes('systeminformation')
          ? initial(options)
          : recorded.makeAdtRequest(options);
      return connection;
    };
    const finished = new Promise<void>((resolve) => {
      const finish = run.store.finish.bind(run.store);
      run.store.finish = (key, handle, answer) => {
        const kept = finish(key, handle, answer);
        resolve();
        return kept;
      };
    });
    const server = new EmbeddableMcpServer({
      connection: sapConnection('compact-start', 'RUN_USER'),
      freshConnection: fresh,
      systemType: 'onprem',
      structuredContent,
      handlersRegistry: registryOf(compactToolSet, 'stdio', {
        dataTools: false,
      }),
      scriptRuns: { owner: run.owner, tools: 'compact', scope: 'all' },
    });
    const client = new Client({ name: 'compact-script', version: '1' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([client.connect(ct), server.connect(st)]);
      const started = await client.callTool({
        name: 'HandlerScriptRun',
        arguments: {
          script: [
            'const result = await mcp.call("HandlerSystem", { action: "search_object", object_name: "OBJECT*" });',
            'const { operation, data } = result.structuredContent.answer;',
            'return { operation, names: data.items.map(item => item.object_name), count: data.totals.items };',
          ].join('\n'),
        },
      });
      assert.notEqual(started.isError, true, JSON.stringify(started));
      const handle = jsonAt(
        parseJson(firstText(CallToolResultSchema.parse(started).content)),
        'handle',
      );
      assert.ok(typeof handle === 'string');
      await finished;
      const result = await client.callTool({
        name: 'HandlerScriptGet',
        arguments: { handle },
      });
      const read = parseJson(
        firstText(CallToolResultSchema.parse(result).content),
      );
      assert.equal(jsonAt(read, 'state'), 'finished', JSON.stringify(read));
      assert.equal(jsonAt(read, 'result', 'operation'), 'search_object');
      const names = jsonAt(read, 'result', 'names');
      assert.ok(Array.isArray(names) && names.length > 0);
      assert.equal(jsonAt(read, 'result', 'count'), names.length);
    } finally {
      await client.close();
      await server.close();
    }
  }
});

function firstText(
  content: ReturnType<typeof CallToolResultSchema.parse>['content'],
) {
  const first = content[0];
  assert.ok(first?.type === 'text');
  return first.text;
}

it('compact background and batch acknowledgments validate and retrieval retains the operation', async () => {
  for (const structuredContent of [false, true]) {
    const backgroundRuns = new InMemoryBackgroundRuns();
    const s = await batchStand({
      tools: ['HandlerGet', 'HandlerSystem', 'HandlerGetPartial'],
      groups: [new CompactBackgroundRunHandlersGroup(noConnectionContext())],
      part: (request) => ({
        status: 200,
        body:
          request.url.includes('quickSearch') ||
          request.url.toLowerCase().includes('quicksearch')
            ? searchDocument
            : source,
        headers: { 'content-type': 'text/plain' },
      }),
      backgroundRuns,
      freshConnections: true,
      structuredContent,
    });
    try {
      const listed = (await s.list()).tools;
      for (const name of ['HandlerBatch', 'HandlerBackgroundRunGet'])
        assert.equal(
          listed.find((tool) => tool.name === name)?.outputSchema,
          undefined,
        );
      const partial = listed.find((tool) => tool.name === 'HandlerGetPartial');
      assert.ok(partial);
      if (structuredContent) {
        const json = JSON.stringify(partial.outputSchema);
        assert.ok(!json.includes('background_started'));
        assert.ok(!json.includes('batch_recorded'));
        assert.ok(!json.includes('envelope_recorded'));
      }
      const started = await s.call('HandlerSystem', {
        action: 'search_object',
        object_name: 'OBJECT*',
        background: true,
      });
      assert.notEqual(started.isError, true, JSON.stringify(started));
      const data = parseJson(started.content?.[0]?.text ?? '');
      const handle = jsonAt(data, 'run_handle');
      assert.ok(typeof handle === 'string');
      assert.deepEqual(
        started.structuredContent,
        structuredContent
          ? { answer: { kind: 'background_started', data } }
          : undefined,
      );
      const key = s.server.sessionKey;
      assert.ok(key);
      while (backgroundRuns.get(key, handle)?.state === 'running') {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      const reading = await s.call('HandlerBackgroundRunGet', {
        run_handle: handle,
      });
      assert.notEqual(reading.isError, true, JSON.stringify(reading));
      if (structuredContent) {
        assert.equal(
          jsonAt(reading.structuredContent, 'answer', 'operation'),
          'search_object',
        );
        await checkedAnswer(schema('onprem', 'HandlerSystem'), reading);
      } else assert.equal(reading.structuredContent, undefined);

      s.begin();
      const recorded = await s.call('HandlerGet', {
        object_type: 'TABLE',
        table_name: 'OBJECT',
        part: 'source',
        background: false,
      });
      assert.notEqual(recorded.isError, true, JSON.stringify(recorded));
      assert.deepEqual(recorded.content, []);
      assert.deepEqual(
        recorded.structuredContent,
        structuredContent
          ? { answer: { kind: 'batch_recorded', data: {} } }
          : undefined,
      );
      await s.end();
      const result = await s.call('HandlerBatch', {
        action: 'answers',
        number: 1,
      });
      assert.notEqual(result.isError, true, JSON.stringify(result));
      if (structuredContent) {
        assert.equal(
          jsonAt(result.structuredContent, 'answer', 'operation'),
          'TABLE.source',
        );
        await checkedAnswer(schema('onprem', 'HandlerGet'), result);
      } else assert.equal(result.structuredContent, undefined);
    } finally {
      await s.close();
      mock.restoreAll();
      resetProcessLatchForTests();
    }
  }
});

it('denying an ADT code narrows the structured node parent without narrowing child codes', async () => {
  const group = new CompactReadOnlyHandlersGroup(noConnectionContext());
  const entryOf = (groups: readonly IHandlerGroup[]) => {
    const found = groups
      .flatMap((each) => each.getHandlers())
      .find((each) => each.toolDefinition.name === 'HandlerGet');
    assert.ok(found);
    return found;
  };
  const restricted = entryOf(
    withoutDenied([group], [parseDeniedEntry('HandlerGet.CLAS/OC', 'test')]),
  );
  for (const variant of variants) {
    const reduced = servedDefinition(
      restricted.toolDefinition,
      variant,
    )?.outputSchema;
    assert.ok(reduced);
    const result = await entry(variant, 'HandlerGet').call(
      context(variant, nodeDocument),
      {
        part: 'node_structure',
        object_adt_type: 'CLAS/OC',
        object_name: 'OBJECT',
      },
    );
    assert.notEqual(result.isError, true);
    assert.ok(result.structuredContent);
    await rejectsAnswer(reduced, result.structuredContent);
    const allowed = await restricted.call(context(variant, nodeDocument), {
      part: 'node_structure',
      object_adt_type: 'DEVC/K',
      object_name: 'OBJECT',
    });
    await checkedAnswer(reduced, allowed);
    // CLAS/OC is still a returned child type, not the denied parent address.
    const items = jsonAt(allowed.structuredContent, 'answer', 'data', 'items');
    assert.ok(
      Array.isArray(items) &&
        items.some((item) => jsonAt(item, 'object_type') === 'CLAS/OC'),
    );
  }
});

it('acknowledgments follow the remaining routes rather than a tool name alone', async () => {
  const allowed = ['HandlerSystem.transports', 'HandlerGet.UNIT_TEST'].map(
    (name) => parseAllowedEntry(name, 'test'),
  );
  const groups = withoutDenied(
    [new CompactReadOnlyHandlersGroup(noConnectionContext())],
    [],
    {
      defaultAction: 'deny',
      allowedActions: allowed,
    },
  );
  const s = await batchStand({
    tools: [],
    groups: [
      ...groups,
      new CompactBackgroundRunHandlersGroup(noConnectionContext()),
    ],
    backgroundRuns: new InMemoryBackgroundRuns(),
    part: () => ({ status: 200, body: '' }),
    structuredContent: true,
  });
  try {
    const tools = (await s.list()).tools;
    const get = tools.find((tool) => tool.name === 'HandlerGet');
    const system = tools.find((tool) => tool.name === 'HandlerSystem');
    assert.ok(get?.outputSchema && system?.outputSchema);
    const getSchema = JSON.stringify(get.outputSchema);
    const systemSchema = JSON.stringify(system.outputSchema);
    assert.ok(getSchema.includes('batch_recorded'));
    assert.ok(!getSchema.includes('background_started'));
    assert.ok(systemSchema.includes('background_started'));
    assert.ok(!systemSchema.includes('batch_recorded'));
  } finally {
    await s.close();
    mock.restoreAll();
    resetProcessLatchForTests();
  }
});
