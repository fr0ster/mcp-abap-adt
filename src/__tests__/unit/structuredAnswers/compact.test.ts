/**
 * The compact structured answers. A script run on the real QuickJS runner,
 * which forks a child process, is the platform part:
 * `unit/platform/structuredAnswers/compact.test.ts`.
 */
import assert from 'node:assert/strict';
import { it, mock } from 'node:test';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import { compactToolSet } from '../../../../compact/src/launcher';
import { CompactReadOnlyHandlersGroup } from '../../../../compact-readonly-entries/src/group';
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
import { CompactScriptHandlersGroup } from '../../../lib/compact/scriptRuns/group';
import { defineTool } from '../../../lib/handlers';
import type {
  HandlerContext,
  IHandlerGroup,
  ToolArgs,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import {
  isJsonObject,
  jsonAt,
  jsonValueOf,
  parseJson,
} from '../../../lib/json';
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
import { TestMcpServer } from '../../helpers/TestMcpServer';
import {
  assertMediumText,
  assertTerseText,
  checkedAnswer,
  rejectsAnswer,
} from './checkAnswer';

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
function servedSchema(variant: Variant, name: string) {
  return servedDefinition(entry(variant, name).toolDefinition, variant)
    ?.outputSchema;
}
function schema(variant: Variant, name: string) {
  const result = servedSchema(variant, name);
  assert.ok(result, name);
  return result;
}
/**
 * HandlerRead and HandlerSearch serve routes with no structured form, whose
 * answers carry no structured content: so they declare no output schema
 * (MCP: a tool with one must send structured content on every success).
 */
const MIXED = ['HandlerRead', 'HandlerSearch'];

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
  if (MIXED.includes(compact))
    assert.equal(servedSchema(variant, compact), undefined, compact);
  else await checkedAnswer(schema(variant, compact), actual);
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
          'HandlerSearch',
          test.action === 'search_object'
            ? { query: 'OBJECT*', detail, action: test.action }
            : { ...test.args, action: test.action },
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
        // A package's contents: HandlerSearch's flat package tree (26.6.0).
        'HandlerSearch',
        {
          action: 'package_tree',
          package_name: args.package_name,
          flat: true,
          include_descriptions: args.include_descriptions,
          detail,
        },
        'GetPackageContents',
        args,
        a,
        b,
        'package_tree',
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
          'HandlerRead',
          {
            object_name: 'OBJECT',
            part,
            ...(part === 'source' ? { start_line: 2, end_line: 2 } : {}),
            object_type: test.member,
          },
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
      }
    }
  });

  // A node structure is no compact route since 26.6.0: HandlerSearch's
  // object_list lists a node's objects (spec §3), its answers checked with
  // its parity in the search tests.

  it(`${variant}: partial targets and outline views, including index pages`, async () => {
    const args = { object_name: 'zprog' };
    const compact = { ...args, object_type: 'PROGRAM' };
    const full = { ...args, object_type: 'PROG/P' };
    for (const view of ['kinds', 'parts'] as const) {
      const a = world({}, variant);
      const b = world({}, variant);
      await parity(
        variant,
        'HandlerRead',
        { ...compact, outline_view: view, part: 'outline' },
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
      'HandlerRead',
      { ...compact, targets, part: 'elements' },
      'GetSourcePart',
      { ...full, targets },
      { connection: a },
      { connection: b },
      'targets',
    );
    assert.deepEqual(a.lines(), b.lines());
    const page = async (offset: number) => {
      const connection = world({}, variant);
      const result = await entry(variant, 'HandlerRead').call(
        { connection },
        {
          ...compact,
          part: 'outline',
          outline_view: 'index',
          limit: 1,
          offset,
        },
      );
      assert.notEqual(result.isError, true, JSON.stringify(result));
      // HandlerRead is mixed: no output schema of its own to check.
      assert.equal(servedSchema(variant, 'HandlerRead'), undefined);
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

  it(`${variant}: a route with no structured form answers its text alone, no stub`, async () => {
    const args = { program_name: 'OBJECT' };
    const a = context(variant, source);
    const b = context(variant, source);
    const full = await entry(variant, 'GetProgram').call(b, args);
    const compact = await entry(variant, 'HandlerRead').call(a, {
      object_name: args.program_name,
      object_type: 'PROGRAM',
    });
    assert.notEqual(compact.isError, true);
    assert.deepEqual(legacy(compact), legacy(full));
    // No structured content: a client reads the source in the text, never
    // a `{ kind: 'unstructured' }` stub in its place.
    assert.equal(Object.hasOwn(compact, 'structuredContent'), false);
    assert.ok((compact.content?.[0]?.text ?? '').includes('second.'));
    const trans = await entry(variant, 'HandlerSearch').call(
      context(variant, ''),
      { action: 'transports', user: 'USER' },
    );
    assert.notEqual(trans.isError, true, JSON.stringify(trans));
    assert.equal(Object.hasOwn(trans, 'structuredContent'), false);
    for (const name of MIXED)
      assert.equal(servedSchema(variant, name), undefined, name);
  });
}

it('deny-list narrowing removes the partial root types it removes from input; the mixed tools stay without a schema', async () => {
  const groups = compactToolSet.groups(noConnectionContext(), 'stdio', {
    dataTools: false,
  });
  const denied = [
    'HandlerRead.TABLE',
    'HandlerSearch.search_object',
    'HandlerRead.PROGRAM',
  ].map((name) => parseDeniedEntry(name, 'test'));
  const narrowed = withoutDenied(groups, denied).flatMap((group) =>
    group.getHandlers(),
  );
  for (const variant of variants) {
    for (const name of MIXED) {
      const found = narrowed.find((each) => each.toolDefinition.name === name);
      assert.ok(found);
      assert.equal(
        servedDefinition(found.toolDefinition, variant)?.outputSchema,
        undefined,
        name,
      );
    }
    // HandlerRead has no output schema to reduce (it is mixed since
    // 26.6.0): the denied types leave its input, the others stay.
    const found = narrowed.find(
      (each) => each.toolDefinition.name === 'HandlerRead',
    );
    assert.ok(found);
    const served = servedDefinition(found.toolDefinition, variant);
    assert.ok(served);
    const input = z.toJSONSchema(served.inputSchema, { io: 'input' });
    const types = jsonAt(
      jsonValueOf(input),
      'properties',
      'object_type',
      'enum',
    );
    assert.ok(Array.isArray(types));
    assert.equal(types.includes('TABLE'), false);
    assert.equal(types.includes('PROGRAM'), false);
    assert.ok(types.includes('CLASS'));
  }
});

it('real SDK lists no schema and delivers compact structured answers only when opted in', async () => {
  for (const variant of variants) {
    const legacyAnswer: object[] = [];
    for (const structuredContent of [false, true]) {
      const server = new McpServer({
        name: 'compact-structured',
        version: '1',
      });
      const client = new Client({ name: 'compact-test', version: '1' });
      const ctx = { connection: world({}, variant), systemType: variant };
      // One fresh connection per call: the search, the two reads, and the
      // outline (HandlerRead's, 26.6.0) on the source-parts world.
      const connections = [
        () => context(variant, searchDocument).connection,
        () => context(variant, source).connection,
        () => context(variant, source).connection,
        () => world({}, variant),
      ];
      registerFreshConnectionFactory(ctx.connection, async () => {
        const next = connections.shift();
        assert.ok(next !== undefined);
        return next();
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
          // HandlerRead and HandlerSearch are mixed: no output schema.
          [],
        );
        const calls = [
          {
            name: 'HandlerSearch',
            arguments: { action: 'search_object', query: 'OBJECT*' },
          },
          {
            name: 'HandlerRead',
            arguments: { object_type: 'TABLE', object_name: 'OBJECT' },
          },
          {
            name: 'HandlerRead',
            arguments: { object_type: 'PROGRAM', object_name: 'OBJECT' },
          },
          {
            name: 'HandlerRead',
            arguments: {
              object_type: 'PROGRAM',
              object_name: 'zprog',
              outline_view: 'index',
              limit: 1,
              part: 'outline',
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
            // A route with no structured form: its text alone.
            if (
              call.arguments.object_type === 'PROGRAM' &&
              !('part' in call.arguments)
            )
              assert.equal(Object.hasOwn(result, 'structuredContent'), false);
            else
              assert.equal(
                jsonAt(jsonValueOf(result.structuredContent), 'answer', 'kind'),
                'answer',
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

it('HandlerRead and HandlerSearch acknowledgments are their text alone; retrieval retains the operation', async () => {
  for (const structuredContent of [false, true]) {
    const backgroundRuns = new InMemoryBackgroundRuns();
    const s = await batchStand({
      tools: ['HandlerRead', 'HandlerSearch'],
      groups: [new CompactScriptHandlersGroup(noConnectionContext())],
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
      for (const name of ['HandlerBatch', 'HandlerScript'])
        assert.equal(
          listed.find((tool) => tool.name === name)?.outputSchema,
          undefined,
        );
      // HandlerRead is mixed (26.6.0): no output schema, so no
      // acknowledgment shape can leak into one.
      const read = listed.find((tool) => tool.name === 'HandlerRead');
      assert.ok(read);
      assert.equal(read.outputSchema, undefined);
      const started = await s.call('HandlerSearch', {
        action: 'search_object',
        query: 'OBJECT*',
        background: true,
      });
      assert.notEqual(started.isError, true, JSON.stringify(started));
      const data = parseJson(started.content?.[0]?.text ?? '');
      const handle = jsonAt(data, 'run_handle');
      assert.ok(typeof handle === 'string');
      // HandlerSearch declares no output schema (it serves routes with no
      // structured form), so its acknowledgment is its text alone.
      assert.equal(started.structuredContent, undefined);
      const key = s.server.sessionKey;
      assert.ok(key);
      while (backgroundRuns.get(key, handle)?.state === 'running') {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      const reading = await s.call('HandlerScript', {
        action: 'run_get',
        run_handle: handle,
      });
      assert.notEqual(reading.isError, true, JSON.stringify(reading));
      if (structuredContent) {
        assert.equal(
          jsonAt(reading.structuredContent, 'answer', 'operation'),
          'search_object',
        );
      } else assert.equal(reading.structuredContent, undefined);

      s.begin();
      const recorded = await s.call('HandlerRead', {
        object_type: 'TABLE',
        object_name: 'OBJECT',
        part: 'source',
        background: false,
      });
      assert.notEqual(recorded.isError, true, JSON.stringify(recorded));
      assert.deepEqual(recorded.content, []);
      // HandlerRead declares no output schema either: the acknowledgment is
      // its text alone.
      assert.equal(recorded.structuredContent, undefined);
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
      } else assert.equal(result.structuredContent, undefined);
    } finally {
      await s.close();
      mock.restoreAll();
      resetProcessLatchForTests();
    }
  }
});
