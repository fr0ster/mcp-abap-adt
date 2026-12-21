/**
 * The source structured answers. A script run on the real QuickJS runner,
 * which forks a child process, is the platform part:
 * `unit/platform/structuredAnswers/sources.test.ts`.
 */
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
import { assertMatchObject } from '../../helpers/assertions';
import { recordingConnection } from '../../helpers/recordingConnection';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  CLASS_MAIN,
  fixture,
  PROGRAM,
  world,
} from '../../helpers/sourcePartsWorld';
import {
  assertMediumText,
  assertTerseText,
  checkedAnswer,
  rejectsAnswer,
  typedArm,
} from './checkAnswer';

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
/** Whether a part read answered its typed record (detail full). */
function typedParts<A extends { kind: string; data?: unknown }>(
  answer: A,
): answer is Extract<A, { kind: 'answer'; data: { parts: unknown } }> {
  return (
    answer.kind === 'answer' &&
    !('detail' in answer) &&
    typeof answer.data === 'object' &&
    answer.data !== null &&
    'parts' in answer.data
  );
}

/** The program's text with `statement`'s name moved: its include then holds no statement of that element. */
const movedStatement = (statement: string): string =>
  fixture('zprog.abap.txt')
    .split(statement)
    .join(statement.replace(' ', ' moved_'));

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
        // LF line ends answered; the hash is of SAP's CRLF text.
        text: raw.split('\r\n').join('\n'),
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
          source: raw.split('\r\n').join('\n'),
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
      // bytes: of the text the whole read answers, with LF line ends.
      const answered = raw.split('\r\n').join('\n');
      assert.equal(size.data.bytes, Buffer.byteLength(answered));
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
          bytes: Buffer.byteLength(answered),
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
    assert.equal(answer.data.source_part.text, 'A.\nB.');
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
        // Numbered in the text; the typed record above keeps the bare lines.
        source: '1: A.\n2: B.',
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
    if (detail === 'terse') {
      assertTerseText(result);
      continue;
    }
    if (detail === 'medium') {
      // The outline's medium text answer, its links kept.
      assert.ok(
        JSON.stringify(assertMediumText(result)).includes(
          'definitionIdentifier',
        ),
      );
      continue;
    }
    assert.ok(
      answer.kind === 'answer' && typedArm(answer) && 'view' in answer.data,
    );
    assert.equal(answer.data.view, 'standard');
    assert.equal(answer.data.items[0]?.role, 'container');
    assert.equal(answer.data.items[0]?.parent, null);
    const child = answer.data.items.find((each) => each.scope.length > 1);
    assert.ok(child);
    assert.equal(child.parent?.object_name, child.scope.at(-1));
    assert.ok(child.definition?.source);
    assert.ok(child.links?.length);
    assert.equal(
      answer.data.totals.items + answer.data.totals.containers,
      answer.data.items.length,
    );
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
  assert.ok(
    answer.kind === 'answer' && typedArm(answer) && 'view' in answer.data,
  );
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
      Part.inputSchema.parse({
        ...classObject,
        targets: [target],
        detail: 'full',
      }),
    );
    const { answer } = await checkedAnswer(Part.outputSchema, result);
    assert.ok(typedParts(answer));
    assert.deepEqual(answer.data.errors, []);
    assert.equal(answer.data.parts.length, 1);
    const part = answer.data.parts[0];
    assert.ok(part?.kind === 'part');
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
    // The part's lines answered with LF line ends; its hash is of SAP's text.
    const expectedText = expected.text.split('\r\n').join('\n');
    assert.equal(part.text, expectedText);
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
            text: expectedText,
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
  assert.ok(
    answer.kind === 'answer' && typedArm(answer) && 'view' in answer.data,
  );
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
  // The index says each thing once: the includes listed once, an element
  // naming its include by index; two elements of one type and name carry
  // their ref (not the address it encodes), and the text says how to read.
  const indexText = parseJson(index.content[0]?.text ?? '');
  assert.deepEqual(jsonAt(indexText, 'includes'), [
    '/sap/bc/adt/programs/programs/zprog/source/main',
  ]);
  assert.equal(
    jsonAt(indexText, 'read_with'),
    'Read an element by targets [{address:{type,name}}]; an element listed with a ref by [{ref}] verbatim.',
  );
  const listed = jsonAt(indexText, 'elements');
  assert.ok(Array.isArray(listed));
  assert.equal(listed.length, 2);
  for (const element of listed) {
    assertMatchObject(element, {
      type: 'PROG/PE',
      name: 'END-OF-SELECTION',
      include: 0,
    });
    assert.equal(typeof jsonAt(element, 'ref'), 'string');
    for (const left of ['address', 'scope', 'readable'])
      assert.equal(Object.hasOwn(Object(element), left), false, left);
  }
  const indexed = (await checkedAnswer(Outline.outputSchema, index)).answer;
  assert.ok(
    indexed.kind === 'answer' && typedArm(indexed) && 'view' in indexed.data,
  );
  assert.equal(indexed.data.view, 'index');
  assert.equal(indexed.data.totals.elements, 5);
  assert.equal(indexed.data.elements.length, 2);
  assert.equal(indexed.data.offset, 1);
  assert.equal(indexed.data.next_offset, 3);
  for (const element of indexed.data.elements) {
    assert.equal(typeof element.ref, 'string');
    assert.equal(element.address, undefined);
  }
  assert.equal(indexConnection.lines().length, 1);
  // An element no other element shares its type and name with is read by
  // that short address: it carries no ref and no address.
  const first = await handleGetObjectOutline(
    { connection: world() },
    { ...program, element_types: ['PROG/PE'] },
    { offset: 0, limit: 1 },
  );
  const firstText = parseJson(first.content[0]?.text ?? '');
  const only = jsonAt(firstText, 'elements');
  assert.ok(Array.isArray(only) && only.length === 1);
  assert.equal(Object.hasOwn(Object(only[0]), 'ref'), false);
  assert.equal(Object.hasOwn(Object(only[0]), 'address'), false);
  const firstIndexed = (await checkedAnswer(Outline.outputSchema, first))
    .answer;
  assert.ok(
    firstIndexed.kind === 'answer' &&
      typedArm(firstIndexed) &&
      'view' in firstIndexed.data,
  );
  assert.equal(firstIndexed.data.view, 'index');
  assert.equal(firstIndexed.data.elements[0]?.ref, undefined);
  assert.equal(firstIndexed.data.elements[0]?.address, undefined);
  // A form whose include holds no FORM statement of its name is navigated
  // (adt-code-analyzer 0.3.0), and SAP refuses that navigation.
  const parts = await handleGetObjectOutline(
    {
      connection: world({
        navigation: ['CALC'],
        texts: { [PROGRAM]: movedStatement('FORM calc USING') },
      }),
    },
    { ...program, view: 'parts', element_types: ['PROG/PU'] },
  );
  expectLegacy('parts-refusal', parts);
  const partial = (await checkedAnswer(Outline.outputSchema, parts)).answer;
  assert.ok(
    partial.kind === 'answer' && typedArm(partial) && 'view' in partial.data,
  );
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
      Part.inputSchema.parse({ ...program, detail: 'full', ...args }),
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
  assert.ok(typedParts(whole.answer));
  assert.ok(typedParts(sliced.answer));
  const full = whole.answer.data.parts[0];
  const cut = sliced.answer.data.parts[0];
  assert.ok(full?.kind === 'part' && cut?.kind === 'part');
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
    // A module whose include holds no MODULE statement of its name is
    // navigated (adt-code-analyzer 0.3.0), and SAP refuses that navigation.
    world({
      navigation: ['USER_COMMAND'],
      texts: { [PROGRAM]: movedStatement('MODULE user_command INPUT') },
    }),
  );
  expectLegacy('mixed-targets', multi.result);
  assert.ok(typedParts(multi.answer));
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
      detail: 'full',
    }),
  );
  const { answer } = await checkedAnswer(Part.outputSchema, result);
  assert.ok(typedParts(answer));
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
        detail: 'full',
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
