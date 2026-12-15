/**
 * The structured channel follows `detail` like the text does (the owner's
 * rule): at `terse` a tool's `structuredContent` carries the terse text and
 * nothing more — never the typed reading `medium` and `full` carry.
 *
 * The walk: every tool the core and compact sets serve, on both system
 * kinds, that takes `detail` and publishes an output schema — for a compact
 * tool, every route whose published arms select by `detail` — must have a
 * case below, so a new one cannot go unchecked. Each case is called at
 * `terse` on a fixture reading; its structured answer must be the terse
 * text, exactly, valid against the schema the tool publishes, and no larger
 * than that text.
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
}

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
  GetWhereUsed: whereUsed,
  SearchObject: search,
  GetPackageContents: contents,
  GetObjectOutline: {
    args: { object_type: 'PROG/P', object_name: 'zprog' },
    context: (variant) => ({ connection: world({}, variant) }),
  },
  'HandlerSystem where_used': {
    ...whereUsed,
    args: { ...whereUsed.args, action: 'where_used' },
  },
  'HandlerSystem search_object': {
    ...search,
    args: { ...search.args, action: 'search_object' },
  },
  'HandlerGet PACKAGE.contents': {
    ...contents,
    args: {
      ...contents.args,
      object_type: 'PACKAGE',
      object_name: 'PACKAGE',
      part: 'contents',
    },
  },
  'HandlerGet node_structure': {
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
        const operation = key.includes(' ')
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
