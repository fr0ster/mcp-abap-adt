/**
 * The structured channel follows `detail` like the text does (the owner's
 * rule): `structuredContent` carries exactly what `detail` chose — never the
 * full reading, never a second, larger copy beside the text. A client that
 * shows `structuredContent` in place of the text (Claude Code) must get the
 * answer a client reading the text gets (Codex, agy).
 *
 * Two walks. The first: at `terse` a tool's `structuredContent` carries the
 * terse text and nothing more — every tool the core and compact sets serve,
 * on both system kinds, that takes `detail` and publishes an output schema
 * (for a compact tool, every route whose published arms select by
 * `detail`) has a case below; its structured answer is the terse text,
 * exactly, valid against the schema the tool publishes.
 *
 * The second: every tool that answers structured content — each served
 * tool with an output schema, and the compact tools that serve structured
 * routes beside others — at every detail level it takes, on fixture
 * readings: its structured content is no larger than its text
 * ({@link SIZE_RULE}), valid against its published schema where it has one;
 * no answer carries a `kind: "unstructured"` stub; a route with no
 * structured form answers its text alone; and a tool with an output schema
 * answers structured content on every success (MCP).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import {
  createBatchAvailability,
  NO_BATCH_ENDPOINT_STATUS,
} from '../../../lib/batch/availability';
import type {
  HandlerContext,
  HandlerEntry,
  ToolArgs,
} from '../../../lib/handlers/interfaces';
import { isJsonObject, type JsonValue, jsonValueOf } from '../../../lib/json';
import { compactDispatches } from '../../../lib/structuredAnswers';
import { declareSystemKind } from '../../../lib/systemKind';
import { servedDefinition } from '../../../lib/variantToolSet';
import { corpusBody } from '../../helpers/adtCorpus';
import { recordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import { world } from '../../helpers/sourcePartsWorld';
import { checkedAnswer } from './checkAnswer';

const variants = ['onprem', 'cloud'] as const;
type Variant = (typeof variants)[number];

const nodeObjects = corpusBody('read-object-tree-structure--02-nodestructure');
const searchDocument = corpusBody(
  'read-package-quick-search-mask--01-quick-search',
);
const references = corpusBody(
  'read-where-used-list-structure--01-informationsystem-usagereferences',
);

/** A context answering `bodies` in order, as the system kind answers. */
function answering(variant: Variant, bodies: readonly string[]) {
  const connection = recordingConnection(bodies.map((data) => ({ data })));
  declareSystemKind(connection, variant);
  const batchAvailability = createBatchAvailability();
  batchAvailability.noteOuterStatus(NO_BATCH_ENDPOINT_STATUS);
  return { connection, systemType: variant, batchAvailability };
}

/** One call at `terse`: its arguments and the context its reading comes from. */
interface TerseCase {
  readonly args: ToolArgs;
  readonly context: (variant: Variant) => HandlerContext;
  /** A compact tool's route, tagged in its structured answer. */
  readonly operation?: string;
}

/** A part read over the source-parts world. */
const partRead = (args: ToolArgs, operation?: string): TerseCase => ({
  args,
  context: (variant: Variant) => ({ connection: world({}, variant) }),
  ...(operation === undefined ? {} : { operation }),
});
const partClass = { class_name: 'ZMCP_D1_276D_CL' };
const partModule = {
  function_module_name: 'z_fg_run',
  function_group_name: 'zfg',
};

const whereUsed = {
  args: { object_type: 'TABL/DS', object_name: 'OBJECT' },
  context: (variant: Variant) => answering(variant, [references]),
};
const search = {
  args: { object_name: 'OBJECT*' },
  context: (variant: Variant) => answering(variant, [searchDocument]),
};
const contents = {
  args: { package_name: 'PACKAGE', include_descriptions: false },
  context: (variant: Variant) => answering(variant, [nodeObjects]),
};
const nodes = {
  args: { parent_type: 'DEVC/K', parent_name: 'PACKAGE' },
  context: (variant: Variant) => answering(variant, [nodeObjects]),
};

/**
 * A case for every structured tool and compact route that takes `detail`,
 * by `tool` or `tool operation`: the walk below refuses one left out.
 */
const CASES: Readonly<Record<string, TerseCase>> = {
  // The part reads: the source under a head line per part.
  GetSourcePart: partRead({
    object_type: 'PROG/P',
    object_name: 'zprog',
    targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }],
  }),
  GetClassDefinition: partRead(partClass),
  GetMethodSignature: partRead({ ...partClass, method_name: 'PUB' }),
  GetMethodBody: partRead({ ...partClass, method_name: 'PUB' }),
  GetProgramMain: partRead({ program_name: 'zprog' }),
  GetEventBody: partRead({ program_name: 'zprog', event_name: 'GET PERNR' }),
  GetFormBody: partRead({ program_name: 'zprog', form_name: 'CALC' }),
  GetFunctionModuleSignature: partRead(partModule),
  GetFunctionModuleBody: partRead(partModule),
  HandlerRead: partRead(
    {
      object_type: 'PROGRAM',
      object_name: 'zprog',
      read: 'FORM_BODY',
      unit_name: 'CALC',
      part: 'elements',
    },
    'read',
  ),
  GetWhereUsed: whereUsed,
  SearchObject: search,
  GetPackageContents: contents,
  GetObjectOutline: {
    args: { object_type: 'PROG/P', object_name: 'zprog' },
    context: (variant) => ({ connection: world({}, variant) }),
  },
  'HandlerSearch where_used': {
    ...whereUsed,
    args: { ...whereUsed.args, action: 'where_used' },
  },
  'HandlerSearch search_object': {
    ...search,
    args: { query: 'OBJECT*', action: 'search_object' },
  },
  // A package's contents: HandlerSearch's flat package tree (26.6.0).
  'HandlerSearch package_tree': {
    ...contents,
    args: {
      action: 'package_tree',
      include_descriptions: contents.args.include_descriptions,
      package_name: 'PACKAGE',
      flat: true,
    },
  },
  'HandlerRead node_structure': {
    ...nodes,
    args: {
      part: 'node_structure',
      object_adt_type: 'DEVC/K',
      object_name: 'PACKAGE',
    },
  },
};

/** Whether a JSON Schema names a property `detail` anywhere in it. */
function namesDetail(node: JsonValue | undefined): boolean {
  if (Array.isArray(node)) return node.some(namesDetail);
  if (node === null || typeof node !== 'object') return false;
  const properties = node.properties;
  if (isJsonObject(properties) && properties.detail !== undefined) return true;
  return Object.values(node).some(namesDetail);
}

/** Whether a published arm's shape selects by `detail`. */
function selectsByDetail(arm: z.ZodObject): boolean {
  return arm.shape.detail !== undefined;
}

/** The answer arms of an output schema: its `answer` union's object options, or the one arm. */
function armsOf(schema: z.ZodObject): readonly z.ZodObject[] {
  const answer = schema.shape.answer;
  const options = answer instanceof z.ZodUnion ? answer.options : [answer];
  return options.filter((arm) => arm instanceof z.ZodObject);
}

/** The operation an arm answers for, on a compact tool. */
function operationOf(arm: z.ZodObject): string | undefined {
  const operation = arm.shape.operation;
  if (!(operation instanceof z.ZodLiteral)) return undefined;
  const [value] = operation.values;
  return typeof value === 'string' ? value : undefined;
}

/** The dispatch arguments of a compact operation, as `compactDispatches` states them. */
function operationKey(tool: string, args: ToolArgs): string {
  if (typeof args.action === 'string') return `${tool} ${args.action}`;
  return typeof args.object_type === 'string'
    ? `${tool} ${args.object_type}.${String(args.part)}`
    : `${tool} ${String(args.part)}`;
}

/** Every structured tool or compact route a variant serves that takes `detail`, with its schema. */
function structuredDetail(
  variant: Variant,
): Map<string, { entry: HandlerEntry; schema: z.ZodObject }> {
  const found = new Map<string, { entry: HandlerEntry; schema: z.ZodObject }>();
  for (const [name, entry] of servedEntries(variant)) {
    const served = servedDefinition(entry.toolDefinition, variant);
    const schema = served?.outputSchema;
    if (served === undefined || schema === undefined) continue;
    const input = jsonValueOf(
      z.toJSONSchema(served.inputSchema, { io: 'input' }),
    );
    if (!namesDetail(input)) continue;
    const dispatches = compactDispatches(name, schema);
    if (dispatches === undefined) {
      found.set(name, { entry, schema });
      continue;
    }
    const arms = armsOf(schema);
    for (const dispatch of dispatches) {
      const key = operationKey(name, dispatch);
      const operation = key.slice(name.length + 1);
      if (
        arms.some(
          (arm) => operationOf(arm) === operation && selectsByDetail(arm),
        )
      )
        found.set(key, { entry, schema });
    }
  }
  return found;
}

/** The text content of an answer, its parts one after another. */
function textOf(result: { content?: { text?: string }[] }): string {
  return (result.content ?? []).map((part) => part.text ?? '').join('\n');
}

describe('at terse, structuredContent is the terse text and nothing more', () => {
  for (const variant of variants) {
    it(`${variant}: every structured tool and compact route that takes detail has a case`, () => {
      const served = [...structuredDetail(variant).keys()].sort();
      assert.ok(served.length > 0, 'the walk finds the structured tools');
      for (const key of served)
        assert.ok(CASES[key] !== undefined, `${key}: no terse case`);
    });

    for (const [key, { entry, schema }] of structuredDetail(variant)) {
      it(`${variant}: ${key} answers its terse text as its structured content`, async () => {
        const terse = CASES[key];
        assert.ok(terse !== undefined, `${key}: no terse case`);
        const result = await entry.call(terse.context(variant), {
          ...terse.args,
          detail: 'terse',
        });
        assert.notEqual(result.isError, true, JSON.stringify(result.content));
        const text = textOf(result);
        assert.ok(text.length > 0, `${key}: a terse text`);
        await checkedAnswer(schema, result);
        const operation =
          terse.operation !== undefined
            ? { operation: terse.operation }
            : key.includes(' ')
              ? { operation: key.slice(key.indexOf(' ') + 1) }
              : {};
        assert.deepEqual(result.structuredContent, {
          answer: {
            kind: 'answer',
            detail: 'terse',
            data: { text },
            ...operation,
          },
        });
        // No larger than the text: the envelope's few fixed keys beside it.
        assert.ok(
          JSON.stringify(result.structuredContent).length <=
            JSON.stringify(text).length + 100,
          `${key}: structured content larger than its terse text`,
        );
      });
    }
  }
});

/**
 * The size rule: `structuredContent`, serialised, is at most 1.2 times its
 * text serialised as the JSON string it travels as, plus 512 bytes for the
 * envelope (`answer`, `kind`, `detail`, `operation`, a listing's header and
 * totals) that a small answer cannot amortise.
 */
const SIZE_RULE = { ratio: 1.2, envelope: 512 } as const;

function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

/** One call of a size case: its arguments and the context its reading comes from. */
interface SizeCall {
  readonly args: ToolArgs;
  readonly context: (variant: Variant) => HandlerContext;
  /** A route with no structured form: its answer carries none. */
  readonly unstructured?: true;
  /** A route structured at these levels alone; every level when absent. */
  readonly structuredAt?: readonly Level[];
}

const levels = ['terse', 'medium', 'full', 'raw'] as const;
type Level = (typeof levels)[number];
const classOutline = corpusBody('read-outline-local-class--01-objectstructure');
/**
 * A source of a few KB, so the envelope allowance is small beside it: a
 * structured answer that repeated the source would fail the rule.
 */
const source = Array.from(
  { length: 120 },
  (_, line) => `  WRITE / 'line ${line + 1} of the source'.\r\n`,
).join('');
const metadata =
  '<adtcore:metadata xmlns:adtcore="http://www.sap.com/adt/core"><adtcore:packageRef adtcore:name="PACKAGE"/></adtcore:metadata>';
const program = { object_type: 'PROG/P', object_name: 'zprog' } as const;
const worldOf = (variant: Variant) => ({ connection: world({}, variant) });
const sourceReads = (name: Readonly<Record<string, string>>) =>
  (['source', 'metadata', 'size'] as const).map((part) => ({
    args: { ...name, part },
    context: (variant: Variant) =>
      answering(variant, [part === 'metadata' ? metadata : source]),
  }));
const nodeArgs = {
  parent_type: 'DEVC/K',
  parent_name: 'PACKAGE',
  with_short_descriptions: true,
};

const bindings = `<enh:enhancements xmlns:enh="http://www.sap.com/adt/abapsource/enhancements" xmlns:adtcore="http://www.sap.com/adt/core"><enh:enhancementImplementations adtcore:name="IMPL" adtcore:type="ENHO/XHH"><enh:elements><enh:sourceCodePlugin enh:id="1" enh:full_name="ANCHOR" enh:mode="dynamic"><enh:source>${Buffer.from(source).toString('base64')}</enh:source></enh:sourceCodePlugin></enh:elements></enh:enhancementImplementations></enh:enhancements>`;
const includeMetadata =
  '<include:abapInclude xmlns:include="http://www.sap.com/adt/programs/includes" xmlns:adtcore="http://www.sap.com/adt/core"><include:contextRef adtcore:uri="/sap/bc/adt/programs/programs/main"/></include:abapInclude>';
const bindingsOn = (variant: Variant) => answering(variant, [bindings]);
/** The bindings are structured at terse and raw; at medium and full the text is the answer. */
const BINDINGS_STRUCTURED: readonly Level[] = ['terse', 'raw'];

/**
 * The calls of every tool that answers structured content, by tool: the
 * walk below refuses a served one left out. A tool that takes `detail` is
 * called at every level it accepts.
 */
const SIZE_CASES: Readonly<Record<string, readonly SizeCall[]>> = {
  GetWhereUsed: [whereUsed],
  SearchObject: [search],
  GetPackageContents: [contents],
  GetObjectOutline: [
    {
      args: { object_type: 'CLAS/OC', object_name: 'ZMCP_D1_276D_CL' },
      context: (variant) => answering(variant, [classOutline]),
    },
    { args: program, context: worldOf },
    { args: { ...program, view: 'kinds' }, context: worldOf },
    { args: { ...program, view: 'parts' }, context: worldOf },
  ],
  GetSourcePart: [
    {
      args: {
        ...program,
        targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }],
      },
      context: worldOf,
    },
  ],
  // The granular reads: a list's or a unit's text is its structured answer.
  ListClassMethods: [
    { args: { class_name: 'ZMCP_D1_276D_CL' }, context: worldOf },
  ],
  GetClassDefinition: [
    { args: { class_name: 'ZMCP_D1_276D_CL' }, context: worldOf },
  ],
  GetMethodSignature: [
    {
      args: { class_name: 'ZMCP_D1_276D_CL', method_name: 'PUB' },
      context: worldOf,
    },
  ],
  GetMethodBody: [
    {
      args: { class_name: 'ZMCP_D1_276D_CL', method_name: 'PUB' },
      context: worldOf,
    },
  ],
  GetProgramMain: [{ args: { program_name: 'zprog' }, context: worldOf }],
  ListProgramEvents: [{ args: { program_name: 'zprog' }, context: worldOf }],
  ListProgramForms: [{ args: { program_name: 'zprog' }, context: worldOf }],
  GetEventBody: [
    {
      args: { program_name: 'zprog', event_name: 'GET PERNR' },
      context: worldOf,
    },
  ],
  GetFormBody: [
    { args: { program_name: 'zprog', form_name: 'CALC' }, context: worldOf },
  ],
  GetFunctionModuleSignature: [
    {
      args: { function_module_name: 'z_fg_run', function_group_name: 'zfg' },
      context: worldOf,
    },
  ],
  GetFunctionModuleBody: [
    {
      args: { function_module_name: 'z_fg_run', function_group_name: 'zfg' },
      context: worldOf,
    },
  ],
  GetTable: sourceReads({ table_name: 'OBJECT' }),
  GetClass: sourceReads({ class_name: 'OBJECT' }),
  GetObjectsByType: [
    {
      args: { ...nodeArgs, parent_tech_name: 'PACKAGE', node_id: '000000' },
      context: (variant) => answering(variant, [nodeObjects]),
    },
  ],
  HandlerRead: [
    ...sourceReads({ object_name: 'OBJECT' }).map((call) => ({
      ...call,
      args: { ...call.args, object_type: 'TABLE' },
    })),
    ...sourceReads({ object_name: 'OBJECT' }).map((call) => ({
      ...call,
      args: { ...call.args, object_type: 'CLASS' },
    })),
    ...(['PROGRAM', 'CLASS', 'FUNCTION_GROUP'] as const).map((object_type) => ({
      args: { object_type, object_name: 'OBJECT', part: 'enhancements' },
      context: bindingsOn,
      structuredAt: BINDINGS_STRUCTURED,
    })),
    {
      args: {
        object_type: 'INCLUDE',
        object_name: 'OBJECT',
        part: 'enhancements',
      },
      context: (variant) => answering(variant, [includeMetadata, bindings]),
      structuredAt: BINDINGS_STRUCTURED,
    },
    {
      args: {
        part: 'enhancements',
        objects: [{ object_type: 'CLASS', object_name: 'OBJECT' }],
      },
      context: bindingsOn,
      structuredAt: BINDINGS_STRUCTURED,
    },
    {
      args: { object_type: 'PROGRAM', object_name: 'OBJECT' },
      context: (variant) => answering(variant, [source]),
      unstructured: true,
    },
    {
      args: {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        part: 'elements',
        targets: [{ address: { type: 'PROG/PU', name: 'CALC' } }],
      },
      context: worldOf,
    },
    ...(['kinds', 'parts', 'index'] as const).map((view) => ({
      args: {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        part: 'outline',
        outline_view: view,
      },
      context: worldOf,
    })),
    {
      args: {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        part: 'elements',
        read: 'FORM_BODY',
        unit_name: 'CALC',
      },
      context: worldOf,
    },
    {
      args: {
        object_type: 'PROGRAM',
        object_name: 'zprog',
        part: 'elements',
        list: 'EVENTS',
      },
      context: worldOf,
    },
  ],
  HandlerSearch: [
    CASES['HandlerSearch where_used'] ?? whereUsed,
    CASES['HandlerSearch search_object'] ?? search,
    CASES['HandlerSearch package_tree'] ?? {
      ...contents,
      args: { action: 'package_tree', package_name: 'PACKAGE', flat: true },
    },
    {
      args: { action: 'transports', user: 'USER' },
      context: (variant) => answering(variant, ['']),
      unstructured: true,
    },
  ],
};

/**
 * The compact tools that serve structured routes beside routes with no
 * structured form: they declare no output schema (MCP requires structured
 * content on every success of a tool that declares one).
 */
const MIXED = new Set(['HandlerRead', 'HandlerSearch']);

/**
 * The owner's permanent exception (decided 2026-12-17): at `full` the
 * structured answer is the typed reading, and for these routes it is larger
 * than its full text by design — where-used's records carry the resolved
 * using objects, their parents and the counted totals; the standard
 * outline's records carry each element's identity beside its links. The
 * analysis scripts read those records at `full`, and no text level carries
 * them as JSON. Each is held to the ratio measured on its fixture (it may
 * not grow); every other route and view, and every other level, is under
 * {@link SIZE_RULE}. Keyed by tool, route ({@link routeOf}) and detail.
 */
const FULL_TYPED_EXCEPTION: Readonly<Record<string, number>> = {
  'GetWhereUsed where_used full': 2.0,
  'HandlerSearch where_used full': 2.0,
  'GetObjectOutline standard full': 1.45,
};

/**
 * The route a call reads: HandlerSearch's action, the outline's view
 * (`standard` when none is asked), where-used for GetWhereUsed; `-` for any
 * other tool.
 */
function routeOf(name: string, args: ToolArgs): string {
  if (name === 'HandlerSearch' && typeof args.action === 'string')
    return args.action;
  if (name === 'GetWhereUsed') return 'where_used';
  if (name === 'GetObjectOutline')
    return typeof args.view === 'string' ? args.view : 'standard';
  return '-';
}

/** Every served tool that answers structured content, with its schema where it has one. */
function structuredTools(
  variant: Variant,
): Map<string, { entry: HandlerEntry; schema: z.ZodObject | undefined }> {
  const found = new Map<
    string,
    { entry: HandlerEntry; schema: z.ZodObject | undefined }
  >();
  for (const [name, entry] of servedEntries(variant)) {
    const schema = servedDefinition(
      entry.toolDefinition,
      variant,
    )?.outputSchema;
    if (schema !== undefined || MIXED.has(name))
      found.set(name, { entry, schema });
  }
  return found;
}

describe('structuredContent is never larger than its text, at any detail', () => {
  for (const variant of variants) {
    it(`${variant}: every tool that answers structured content has a size case`, () => {
      const served = [...structuredTools(variant).keys()].sort();
      assert.ok(served.length > 0, 'the walk finds the structured tools');
      for (const name of served)
        assert.ok(SIZE_CASES[name] !== undefined, `${name}: no size case`);
    });

    it(`${variant}: no published output schema offers an unstructured stub; the mixed tools publish none`, () => {
      for (const [name, { schema }] of structuredTools(variant)) {
        if (MIXED.has(name)) {
          assert.equal(schema, undefined, name);
          continue;
        }
        assert.ok(schema !== undefined, name);
        assert.ok(
          !JSON.stringify(z.toJSONSchema(schema, { io: 'output' })).includes(
            'unstructured',
          ),
          name,
        );
      }
    });

    for (const [name, { entry, schema }] of structuredTools(variant)) {
      it(`${variant}: ${name} answers structured content no larger than its text`, async () => {
        const calls = SIZE_CASES[name];
        assert.ok(calls !== undefined, `${name}: no size case`);
        const input = servedDefinition(
          entry.toolDefinition,
          variant,
        )?.inputSchema;
        assert.ok(input !== undefined, name);
        let checked = 0;
        for (const call of calls) {
          // Every level the tool's own `detail` accepts; none without one.
          const leveled: readonly Level[] =
            input.shape.detail === undefined
              ? []
              : levels.filter(
                  (level) =>
                    input.safeParse({ ...call.args, detail: level }).success,
                );
          const asked: readonly (Level | undefined)[] =
            leveled.length > 0 ? leveled : [undefined];
          for (const detail of asked) {
            const args: ToolArgs =
              detail === undefined ? call.args : { ...call.args, detail };
            const where: string = `${name} ${JSON.stringify(args)}`;
            const result = await entry.call(call.context(variant), args);
            assert.notEqual(
              result.isError,
              true,
              `${where}: ${JSON.stringify(result.content)}`,
            );
            const textAlone =
              call.unstructured === true ||
              (detail !== undefined &&
                call.structuredAt?.includes(detail) === false);
            if (textAlone) {
              // Its text alone: a client reads the text, never a stub.
              assert.equal(
                Object.hasOwn(result, 'structuredContent'),
                false,
                where,
              );
              checked += 1;
              continue;
            }
            const structured = result.structuredContent;
            assert.ok(structured !== undefined, `${where}: structured content`);
            assert.ok(
              !JSON.stringify(structured).includes('"unstructured"'),
              `${where}: a stub`,
            );
            if (schema !== undefined) await checkedAnswer(schema, result);
            const text = textOf(result);
            const limit = SIZE_RULE.ratio * bytesOf(text) + SIZE_RULE.envelope;
            const ceiling =
              FULL_TYPED_EXCEPTION[`${name} ${routeOf(name, args)} ${detail}`];
            if (ceiling !== undefined)
              assert.ok(
                bytesOf(structured) <=
                  ceiling * bytesOf(text) + SIZE_RULE.envelope,
                `${where}: grew past its ceiling ${ceiling}`,
              );
            else
              assert.ok(
                bytesOf(structured) <= limit,
                `${where}: structured content ${bytesOf(structured)} bytes, its text ${bytesOf(text)}`,
              );
            checked += 1;
          }
        }
        assert.ok(checked > 0, name);
      });
    }
  }
});
