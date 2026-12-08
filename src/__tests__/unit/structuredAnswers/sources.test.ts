import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  TOOL_DEFINITION as Class,
  handleGetClass,
} from '../../../handlers/class/high/handleGetClass';
import {
  handleGetSourcePart,
  TOOL_DEFINITION as Part,
} from '../../../handlers/source/readonly/handleGetSourcePart';
import {
  handleGetObjectOutline,
  TOOL_DEFINITION as Outline,
} from '../../../handlers/system/readonly/handleGetObjectOutline';
import {
  handleGetTable,
  TOOL_DEFINITION as Table,
} from '../../../handlers/table/high/handleGetTable';
import type { McpResult } from '../../../lib/answer';
import { BaseHandlerGroup, defineTool } from '../../../lib/handlers';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type {
  HandlerContext,
  HandlerEntry,
  ToolArgs,
} from '../../../lib/handlers/interfaces';
import { cutSource } from '../../../lib/handlers/sourceRange';
import { isJsonObject, jsonAt, parseJson } from '../../../lib/json';
import { defaultScriptTools } from '../../../lib/scriptRuns/scriptTools';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import type { CodeAnalyzer, LocatedPart } from '../../../lib/sourceParts/types';
import { declareSystemKind } from '../../../lib/systemKind';
import { corpusBody } from '../../helpers/adtCorpus';
import { recordingConnection } from '../../helpers/recordingConnection';
import { repositoryRoot } from '../../helpers/repoRoot';
import { CLASS_MAIN, fixture, world } from '../../helpers/sourcePartsWorld';
import { realRunner, sapConnection, stand } from '../scriptRuns/runHarness';
import { checkedAnswer, rejectsAnswer } from './checkAnswer';

const source = 'A.\r\nB.\r\nC.\r\n';
const metadata =
  '<adtcore:metadata xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:name="PACKAGE"/></adtcore:metadata>';
function context(data: string, headers: Record<string, string> = {}) {
  const connection = recordingConnection([{ status: 200, data, headers }]);
  declareSystemKind(connection, 'onprem');
  return { connection, systemType: 'onprem' };
}
const classArgs = { class_name: 'object' };
const tableArgs = { table_name: 'object' };
const classObject = {
  object_type: 'CLAS/OC',
  object_name: 'ZMCP_D1_276D_CL',
} as const;
const program = { object_type: 'PROG/P', object_name: 'zprog' } as const;
const classOutline = corpusBody('read-outline-local-class--01-objectstructure');

// Byte goldens recorded from the pre-structured handlers over the same sanitized world.
const legacy = parseJson(
  readFileSync(
    join(
      repositoryRoot(__dirname),
      'tests',
      'fixtures',
      'source-parts',
      'structured-legacy.json',
    ),
    'utf8',
  ),
);
function expectLegacy(key: string, result: McpResult) {
  const expected = jsonAt(legacy, key);
  assert.ok(expected);
  assert.deepEqual(
    { isError: result.isError, content: result.content },
    expected,
  );
}

it('table and class: whole, ranged, empty, metadata and size keep one read, original text and whole hash', async () => {
  for (const read of [
    {
      schema: Class.outputSchema,
      args: classArgs,
      type: 'CLAS/OC',
      field: 'class_name',
      read: (ctx: HandlerContext, args: object) =>
        handleGetClass(ctx, Class.inputSchema.parse(args)),
    },
    {
      schema: Table.outputSchema,
      args: tableArgs,
      type: 'TABL/DT',
      field: 'table_name',
      read: (ctx: HandlerContext, args: object) =>
        handleGetTable(ctx, Table.inputSchema.parse(args)),
    },
  ]) {
    for (const raw of [source, '']) {
      const ctx = context(raw);
      const result = await read.read(ctx, read.args);
      const { answer } = await checkedAnswer(read.schema, result);
      assert.equal(answer.kind, 'answer');
      assert.equal(answer.data.part, 'source');
      assert.equal(answer.data.object.object_type, read.type);
      assert.equal(answer.data.object.package, null);
      assert.equal(answer.data.line_count, raw === '' ? 0 : 3);
      assert.deepEqual(answer.data.source_part, {
        include: ctx.connection.requests[0]?.url.split('?')[0],
        first_line: raw === '' ? null : 1,
        last_line: raw === '' ? null : 3,
        text: raw,
        source_hash: sourceHash(raw),
      });
      assert.equal(ctx.connection.requests.length, 1);
      assert.equal(
        result.content[0]?.text,
        JSON.stringify({
          success: true,
          [read.field]: 'OBJECT',
          version: 'active',
          part: 'source',
          source: raw,
        }),
      );
      const sizedContext = context(raw, { ETag: '"tag"' });
      const sized = await read.read(sizedContext, {
        ...read.args,
        part: 'size',
      });
      const size = (await checkedAnswer(read.schema, sized)).answer;
      assert.equal(size.kind, 'answer');
      assert.equal(size.data.part, 'size');
      assert.equal(size.data.source_hash, answer.data.source_part.source_hash);
      assert.equal(size.data.bytes, Buffer.byteLength(raw));
      assert.equal(size.data.lines, answer.data.line_count);
      assert.equal(size.data.etag, '"tag"');
      assert.equal(Object.hasOwn(size.data, 'text'), false);
      assert.equal(Object.hasOwn(size.data, 'source_part'), false);
      assert.deepEqual(
        sizedContext.connection.requests,
        ctx.connection.requests,
      );
      assert.equal(
        sized.content[0]?.text,
        JSON.stringify({
          success: true,
          [read.field]: 'OBJECT',
          version: 'active',
          part: 'size',
          source: size.data.include,
          bytes: Buffer.byteLength(raw),
          lines: size.data.lines,
          source_hash: sourceHash(raw),
          etag: '"tag"',
        }),
      );
      await rejectsAnswer(read.schema, {
        answer: { ...size, data: { ...size.data, text: raw } },
      });
    }
    const ctx = context(source);
    const ranged = await read.read(ctx, {
      ...read.args,
      start_line: 1,
      end_line: 2,
    });
    const { answer } = await checkedAnswer(read.schema, ranged);
    assert.equal(answer.kind, 'answer');
    assert.equal(answer.data.part, 'source');
    assert.equal(answer.data.source_part.text, 'A.\r\nB.');
    assert.equal(answer.data.line_count, 3);
    assert.equal(answer.data.start_line, 1);
    assert.equal(answer.data.end_line, 2);
    assert.equal(answer.data.source_part.first_line, 1);
    assert.equal(answer.data.source_part.last_line, 2);
    assert.equal(answer.data.source_part.source_hash, sourceHash(source));
    assert.equal(
      ranged.content[0]?.text,
      JSON.stringify({
        success: true,
        [read.field]: 'OBJECT',
        version: 'active',
        part: 'source',
        source: 'A.\r\nB.',
        start_line: 1,
        end_line: 2,
        line_count: 3,
      }),
    );
    assert.equal(ctx.connection.requests.length, 1);
    for (const document of [metadata, 'not XML']) {
      const metaContext = context(document);
      const meta = await read.read(metaContext, {
        ...read.args,
        part: 'metadata',
      });
      const { answer } = await checkedAnswer(read.schema, meta);
      assert.equal(answer.kind, 'answer');
      assert.equal(answer.data.part, 'metadata');
      assert.equal(answer.data.metadata, document);
      assert.equal(
        answer.data.object.package,
        document === metadata ? 'PACKAGE' : null,
      );
      assert.equal(metaContext.connection.requests.length, 1);
      assert.equal(
        meta.content[0]?.text,
        JSON.stringify({
          success: true,
          [read.field]: 'OBJECT',
          part: 'metadata',
          metadata: document,
        }),
      );
    }
    for (const args of [
      { start_line: 2, end_line: 1 },
      { start_line: 4 },
      { part: 'metadata', start_line: 1 },
      { part: 'size', start_line: 1 },
    ]) {
      const refused = context(source);
      const result = await read.read(refused, { ...read.args, ...args });
      assert.equal(result.isError, true);
      assert.equal(
        (await checkedAnswer(read.schema, result)).answer.kind,
        'error',
      );
      assert.equal(
        refused.connection.requests.length,
        args.start_line === 4 ? 1 : 0,
      );
    }
  }
});

it('standard outline at every detail retains topology and link positions; raw stays unparsed', async () => {
  for (const detail of ['terse', 'medium', 'full', 'raw'] as const) {
    const ctx = context(classOutline);
    const result = await handleGetObjectOutline(ctx, {
      ...classObject,
      detail,
    });
    const { answer } = await checkedAnswer(Outline.outputSchema, result);
    assert.equal(ctx.connection.requests.length, 1);
    if (detail === 'raw') {
      assert.equal(answer.kind, 'raw');
      assert.equal(answer.data.document, classOutline);
      assert.equal(result.content[0]?.text, classOutline);
      continue;
    }
    assert.equal(answer.kind, 'answer');
    assert.equal(answer.data.view, 'standard');
    assert.equal(answer.data.items[0]?.role, 'container');
    assert.equal(answer.data.items[0]?.parent, null);
    const child = answer.data.items.find((each) => each.scope.length > 1);
    assert.ok(child);
    assert.equal(child.parent?.object_name, child.scope.at(-1));
    assert.ok(child.definition?.source);
    if (detail !== 'terse') assert.ok(child.links?.length);
    assert.equal(
      answer.data.totals.items + answer.data.totals.containers,
      answer.data.items.length,
    );
    if ('outline' in answer.data) assert.ok(answer.data.outline);
  }
  const invalid = context('not an outline');
  const refused = await handleGetObjectOutline(invalid, classObject);
  assert.equal(refused.isError, true);
  assert.equal(
    (await checkedAnswer(Outline.outputSchema, refused)).answer.kind,
    'error',
  );
});

it('parts outline hands exact ref and address to GetSourcePart; main hash matches GetClass', async () => {
  const raw = fixture('zcl_main.abap.txt')
    .replaceAll('\r\n', '\n')
    .replaceAll('\n', '\r\n');
  const fresh = () => world({ texts: { [CLASS_MAIN]: raw } });
  const outlineConnection = fresh();
  const outline = await handleGetObjectOutline(
    { connection: outlineConnection },
    {
      ...classObject,
      view: 'parts',
      element_types: ['CLAS/OM'],
    },
  );
  const { answer } = await checkedAnswer(Outline.outputSchema, outline);
  assert.equal(answer.kind, 'answer');
  assert.equal(answer.data.view, 'parts');
  const member = answer.data.elements.find(
    (each) =>
      each.address?.include === CLASS_MAIN &&
      each.address.side === 'implementation',
  );
  assert.ok(member?.ref && member.address);
  const rawElements = jsonAt(
    outline.structuredContent,
    'answer',
    'data',
    'elements',
  );
  assert.ok(Array.isArray(rawElements));
  const rawMember = rawElements.find(
    (each) => jsonAt(each, 'ref') === member.ref,
  );
  assert.ok(rawMember && isJsonObject(rawMember));
  const rawRef = rawMember.ref;
  const rawAddress = rawMember.address;
  assert.equal(typeof rawRef, 'string');
  assert.ok(rawAddress && isJsonObject(rawAddress));
  const whole = await handleGetClass(
    { connection: fresh() },
    { class_name: classObject.object_name },
  );
  const classAnswer = (await checkedAnswer(Class.outputSchema, whole)).answer;
  assert.equal(classAnswer.kind, 'answer');
  assert.equal(classAnswer.data.part, 'source');
  const hash = sourceHash(raw);
  assert.equal(classAnswer.data.source_part.source_hash, hash);
  for (const target of [{ ref: rawRef }, { address: rawAddress }]) {
    const result = await handleGetSourcePart(
      { connection: fresh() },
      Part.inputSchema.parse({ ...classObject, targets: [target] }),
    );
    const { answer } = await checkedAnswer(Part.outputSchema, result);
    assert.equal(answer.kind, 'answer');
    assert.deepEqual(answer.data.errors, []);
    assert.equal(answer.data.parts.length, 1);
    const part = answer.data.parts[0];
    assert.ok(part);
    assert.deepEqual(part.address, member.address);
    assert.equal(part.source_hash, hash);
    assert.equal(part.include, classAnswer.data.source_part.include);
    assert.equal(part.target_index, 0);
    assert.ok(part.first_line !== null && part.last_line !== null);
    const expected = cutSource(raw, {
      start: part.first_line,
      end: part.last_line,
    });
    assert.ok(!(expected instanceof Error));
    assert.equal(part.text, expected.text);
    assert.equal(
      result.content[0]?.text,
      JSON.stringify({
        success: true,
        object_type: classObject.object_type,
        object_name: classObject.object_name,
        version: 'active',
        parts: [
          {
            kind: 'part',
            address: rawAddress,
            include: part.include,
            text: expected.text,
            first_line: part.first_line,
            last_line: part.last_line,
            line_count: part.line_count,
            shares: part.shares,
            source_hash: hash,
            etag: part.etag,
          },
        ],
      }),
    );
  }
  const definition = answer.data.interfaces.find(
    (each) => each.kind === 'definition' && each.include === CLASS_MAIN,
  );
  assert.equal(definition?.source_hash, hash);
});

it('kinds and compact index count the filtered elements; parts errors link to interface and target', async () => {
  const kindsConnection = world();
  const kinds = await handleGetObjectOutline(
    { connection: kindsConnection },
    { ...program, view: 'kinds', detail: 'raw' },
  );
  expectLegacy('kinds', kinds);
  const { answer } = await checkedAnswer(Outline.outputSchema, kinds);
  assert.equal(answer.kind, 'answer');
  assert.equal(answer.data.view, 'kinds');
  assert.equal(
    answer.data.totals.elements,
    answer.data.kinds.reduce((sum, each) => sum + each.count, 0),
  );
  assert.equal(kindsConnection.lines().length, 1);
  const indexConnection = world();
  const index = await handleGetObjectOutline(
    { connection: indexConnection },
    { ...program, element_types: ['PROG/PE'] },
    { offset: 1, limit: 2 },
  );
  expectLegacy('index', index);
  const indexed = (await checkedAnswer(Outline.outputSchema, index)).answer;
  assert.equal(indexed.kind, 'answer');
  assert.equal(indexed.data.view, 'index');
  assert.equal(indexed.data.totals.elements, 5);
  assert.equal(indexed.data.elements.length, 2);
  assert.equal(indexed.data.offset, 1);
  assert.equal(indexed.data.next_offset, 3);
  assert.equal(indexConnection.lines().length, 1);
  const parts = await handleGetObjectOutline(
    { connection: world({ navigation: ['CALC'] }) },
    { ...program, view: 'parts', element_types: ['PROG/PU'] },
  );
  expectLegacy('parts-refusal', parts);
  const partial = (await checkedAnswer(Outline.outputSchema, parts)).answer;
  assert.equal(partial.kind, 'answer');
  assert.equal(partial.data.view, 'parts');
  assert.equal(parts.isError, false);
  const calc = partial.data.elements.find((each) => each.name === 'CALC');
  assert.ok(calc);
  assert.ok(
    partial.data.errors.some(
      (each) => each.details?.interface === calc.interface,
    ),
  );
  assert.ok(
    partial.data.interfaces.some(
      (each) => each.kind === 'statement' && each.source_hash === null,
    ),
  );
});

it('source part range, mixed failures and call refusal retain indices and hash', async () => {
  const call = async (args: object, connection = world()) => {
    const result = await handleGetSourcePart(
      { connection },
      Part.inputSchema.parse({ ...program, ...args }),
    );
    return {
      result,
      answer: (await checkedAnswer(Part.outputSchema, result)).answer,
    };
  };
  const target = { address: { type: 'PROG/PU', name: 'CALC' } };
  const whole = await call({ targets: [target] });
  const sliced = await call({ targets: [target], start_line: 2, end_line: 3 });
  expectLegacy('whole-part', whole.result);
  expectLegacy('range-part', sliced.result);
  assert.equal(whole.answer.kind, 'answer');
  assert.equal(sliced.answer.kind, 'answer');
  const full = whole.answer.data.parts[0];
  const cut = sliced.answer.data.parts[0];
  assert.ok(full && cut);
  assert.equal(cut.source_hash, full.source_hash);
  assert.equal(cut.line_count, full.line_count);
  assert.equal(cut.first_line, (full.first_line ?? 0) + 1);
  assert.equal(cut.last_line, (full.first_line ?? 0) + 2);
  assert.equal(cut.start_line, 2);
  assert.equal(cut.end_line, 3);
  const multi = await call(
    {
      targets: [
        { address: { type: 'PROG/PM', name: 'USER_COMMAND' } },
        target,
        { address: { type: 'PROG/PU', name: 'NOWHERE' } },
      ],
    },
    world({ navigation: ['USER_COMMAND'] }),
  );
  expectLegacy('mixed-targets', multi.result);
  assert.equal(multi.answer.kind, 'answer');
  assert.equal(multi.result.isError, false);
  assert.deepEqual(
    multi.answer.data.errors.map((each) => each.target_index),
    [0, 2],
  );
  assert.deepEqual(
    multi.answer.data.parts.map((each) => each.target_index),
    [1],
  );
  assert.equal(multi.answer.data.errors[1]?.code, 'not_found');
  assert.deepEqual(multi.answer.data.errors[0]?.details?.address, {
    type: 'PROG/PM',
    name: 'USER_COMMAND',
  });
  for (const args of [
    { targets: [] },
    { targets: [target], end_line: 999 },
    { targets: [target, target], start_line: 1 },
  ]) {
    const refused = await call(args);
    assert.equal(refused.result.isError, true);
    assert.equal(refused.answer.kind, 'error');
  }
  await rejectsAnswer(Part.outputSchema, {
    answer: {
      kind: 'answer',
      data: {
        ...multi.answer.data,
        parts: [{ ...full, target_index: undefined }],
      },
    },
  });
});

it('shared-line part retains the containing function group, absolute lines and whole CRLF hash', async () => {
  const connection = recordingConnection();
  declareSystemKind(connection, 'onprem');
  const include =
    '/sap/bc/adt/functions/groups/group/fmodules/member/source/main';
  const located: LocatedPart = {
    address: {
      include,
      type: 'FUGR/FF',
      name: 'MEMBER',
      scope: ['GROUP'],
      side: 'implementation',
    },
    include,
    text: source,
    firstLine: 2,
    lastLine: 2,
    shares: 'line',
  };
  const analyzer: CodeAnalyzer = {
    outline: async () => {
      throw new Error('not called');
    },
    resolve: async () => {
      throw new Error('not called');
    },
    interfaces: async () => {
      throw new Error('not called');
    },
    part: async (object, targets) => {
      assert.deepEqual(object, {
        type: 'FUGR/FF',
        name: 'MEMBER',
        group: 'GROUP',
      });
      assert.deepEqual(targets, [{ address: located.address }]);
      return { kind: 'ok', value: [{ kind: 'ok', value: located }] };
    },
  };
  const result = await handleGetSourcePart(
    { connection, codeAnalyzer: () => analyzer },
    Part.inputSchema.parse({
      object_type: 'FUGR/FF',
      object_name: 'member',
      function_group: 'group',
      targets: [{ address: located.address }],
    }),
  );
  const { answer } = await checkedAnswer(Part.outputSchema, result);
  assert.equal(answer.kind, 'answer');
  assert.deepEqual(answer.data.object.parent, {
    object_type: 'FUGR/F',
    object_name: 'GROUP',
    package: null,
  });
  assert.equal(answer.data.function_group, 'GROUP');
  assert.deepEqual(answer.data.parts[0], {
    kind: 'part',
    address: located.address,
    include,
    first_line: 2,
    last_line: 2,
    line_count: 1,
    text: 'B.',
    source_hash: sourceHash(source),
    shares: 'line',
    target_index: 0,
  });
  assert.equal(connection.requests.length, 0);
});

class SourceGroup extends BaseHandlerGroup {
  protected groupName = 'StructuredSources';
  constructor(
    context: HandlerContext,
    private readonly entry: HandlerEntry,
  ) {
    super(context);
  }
  getHandlers() {
    return [this.entry];
  }
}

it('schemas reject missing success fields, empty errors and unserved arms', async () => {
  for (const schema of [
    Class.outputSchema,
    Table.outputSchema,
    Outline.outputSchema,
    Part.outputSchema,
  ]) {
    await rejectsAnswer(schema, { answer: { kind: 'answer', data: {} } });
    await rejectsAnswer(schema, { answer: { kind: 'error', errors: [] } });
    await rejectsAnswer(schema, { answer: { kind: 'unstructured', data: {} } });
  }
});

it('real SDK lists and delivers the four schemas only when opted in, without changing content', async () => {
  for (const test of [
    {
      entry: defineTool(Class, handleGetClass),
      args: classArgs,
      context: () => context(source),
    },
    ...(['metadata', 'size'] as const).flatMap((part) => [
      {
        entry: defineTool(Class, handleGetClass),
        args: { ...classArgs, part },
        context: () => context(part === 'metadata' ? metadata : source),
      },
      {
        entry: defineTool(Table, handleGetTable),
        args: { ...tableArgs, part },
        context: () => context(part === 'metadata' ? metadata : source),
      },
    ]),
    {
      entry: defineTool(Table, handleGetTable),
      args: tableArgs,
      context: () => context(source),
    },
    ...(['terse', 'medium', 'full', 'raw'] as const).map((detail) => ({
      entry: defineTool(Outline, handleGetObjectOutline),
      args: { ...classObject, detail },
      context: () => context(classOutline),
    })),
    ...(['kinds', 'parts'] as const).map((view) => ({
      entry: defineTool(Outline, handleGetObjectOutline),
      args: { ...classObject, view },
      context: () => ({ connection: world(), systemType: 'onprem' }),
    })),
    {
      entry: defineTool(Part, handleGetSourcePart),
      args: {
        ...classObject,
        targets: [
          { address: { type: 'CLAS/OM', name: 'PUB', side: 'implementation' } },
        ],
      },
      context: () => ({ connection: world(), systemType: 'onprem' }),
    },
  ]) {
    let legacy: object | undefined;
    for (const structuredContent of [false, true]) {
      const server = new McpServer({
        name: 'structured-sources',
        version: '1',
      });
      const client = new Client({
        name: 'structured-sources-test',
        version: '1',
      });
      new SourceGroup(test.context(), test.entry).registerHandlers(server, {
        structuredContent,
      });
      const [ct, st] = InMemoryTransport.createLinkedPair();
      try {
        await Promise.all([client.connect(ct), server.connect(st)]);
        const listed = (await client.listTools()).tools[0];
        assert.ok(listed);
        assert.equal(listed.outputSchema !== undefined, structuredContent);
        const result = await client.callTool({
          name: listed.name,
          arguments: test.args,
        });
        assert.notEqual(result.isError, true, JSON.stringify(result));
        assert.ok(Array.isArray(result.content));
        if (!structuredContent) {
          assert.equal(result.structuredContent, undefined);
          legacy = result.content;
        } else {
          assert.deepEqual(result.content, legacy);
          assert.ok(
            test.entry.toolDefinition.outputSchema?.safeParse(
              result.structuredContent,
            ).success,
          );
        }
      } finally {
        await client.close();
        await server.close();
      }
    }
  }
});

it('a real QuickJS script hands an outline ref to GetSourcePart with either MCP delivery setting', async () => {
  for (const structuredContent of [false, true]) {
    const run = stand({ runner: realRunner() });
    const fresh = async () => {
      const connection = sapConnection('source-run', 'RUN_USER');
      const initial = connection.makeAdtRequest.bind(connection);
      const fixtureConnection = world();
      connection.makeAdtRequest = (options) =>
        options.url.includes('systeminformation')
          ? initial(options)
          : fixtureConnection.makeAdtRequest(options);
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
    const exporter = new HandlerExporter({
      systemType: 'onprem',
      structuredContent,
      scriptRuns: {
        owner: run.owner,
        tools: defaultScriptTools(),
        freshConnection: fresh,
      },
    });
    const entries = exporter.getHandlerEntries();
    const starting = sapConnection('source-start', 'RUN_USER');
    const call = async (name: string, args: ToolArgs) => {
      const entry = entries.find((each) => each.toolDefinition.name === name);
      assert.ok(entry);
      const result = await entry.call({ connection: starting }, args);
      assert.notEqual(result.isError, true, JSON.stringify(result));
      return parseJson(result.content?.[0]?.text ?? '');
    };
    const started = await call('RunScript', {
      script: [
        'const outline = await mcp.call("GetObjectOutline", { ...args.object, view: "parts", element_types: args.types });',
        'const element = outline.structuredContent.answer.data.elements.find(e => e.address?.include === args.include && e.address.side === "implementation");',
        'const part = await mcp.call("GetSourcePart", { ...args.object, targets: [{ ref: element.ref }] });',
        'return { address: element.address, part: part.structuredContent.answer.data.parts[0] };',
      ].join('\n'),
      args: { object: classObject, types: ['CLAS/OM'], include: CLASS_MAIN },
    });
    const handle = jsonAt(started, 'handle');
    assert.equal(typeof handle, 'string');
    await finished;
    const read = await call('GetScriptRun', { handle });
    assert.equal(jsonAt(read, 'state'), 'finished', JSON.stringify(read));
    const result = jsonAt(read, 'result');
    assert.deepEqual(
      jsonAt(result, 'address'),
      jsonAt(result, 'part', 'address'),
    );
    assert.equal(
      jsonAt(result, 'part', 'source_hash'),
      sourceHash(fixture('zcl_main.abap.txt')),
    );
  }
});
