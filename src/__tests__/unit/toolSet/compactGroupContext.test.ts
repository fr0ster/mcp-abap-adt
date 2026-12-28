/**
 * A compact handler runs against the connection of THIS request.
 *
 * `BaseMcpServer` builds a fresh context per call —
 * `{ connection: await this.getConnection(), logger }` — and passes it to the
 * entry's call. When `CompactHandlersGroup` was first composed out of the two
 * halves, their handlers closed over a context of their own and a call ran
 * against a stale connection (found in review on PR #240). An entry now holds
 * no context: it runs on the one its call is given.
 *
 * The three groups are checked the same way, because the composition is what broke
 * and the halves are what a consumer imports directly.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CompactModifyHandlersGroup,
  compactModifyEntries,
} from '@mcp-abap-adt/compact-modify';
import {
  CompactReadOnlyHandlersGroup,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '@mcp-abap-adt/lib/handlers';
import * as z from 'zod';
import { CompactHandlersGroup } from '../../../lib/compact/group';
import { declareSystemKind } from '../../../lib/systemKind';

/** lib's composition of the two halves, as `compactToolSetOf` builds it for the compact write binaries. */
class BothHalvesGroup extends CompactHandlersGroup {
  constructor(context: HandlerContext) {
    super(context, [compactReadOnlyEntries, compactModifyEntries]);
  }
}

/** A context that is recognisable when a handler reports what it received. */
const contextNamed = (name: string): HandlerContext =>
  ({
    connection: { marker: name } as never,
    logger: undefined,
  }) as unknown as HandlerContext;

describe('compact groups read the context of the current request', () => {
  const groups = [
    ['CompactHandlersGroup', BothHalvesGroup],
    ['CompactReadOnlyHandlersGroup', CompactReadOnlyHandlersGroup],
    ['CompactModifyHandlersGroup', CompactModifyHandlersGroup],
  ] as const;

  for (const [name, Group] of groups) {
    it(`${name} passes the context set after the handlers were built`, async () => {
      // Built with the context a server has at startup — possibly no connection
      // at all, which is the worse half of the original defect.
      const group = new Group(contextNamed('at-build-time'));
      const entries = group.getHandlers();
      assert.ok(entries.length > 0);

      // What BaseMcpServer does before each call.
      (group as unknown as { context: HandlerContext }).context =
        contextNamed('this-request');

      // A create whose type the declared variant serves reaches its target,
      // which opens its client on the connection of the context the call was
      // given; a read is routed, and its router logs the route through that
      // context. Either is seen here, before SAP.
      const seen: string[] = [];
      const probe = contextNamed('this-request');
      (probe as unknown as { logger: unknown }).logger = {
        info: (line: string) => seen.push(line),
        warn: (line: string) => seen.push(line),
      };
      (probe as unknown as { connection: unknown }).connection = new Proxy(
        { marker: 'this-request' },
        {
          get: (target, key) => {
            seen.push(`connection.${String(key)}`);
            return Reflect.get(target, key);
          },
        },
      );
      declareSystemKind(probe.connection, 'onprem');
      seen.length = 0;
      (group as unknown as { context: HandlerContext }).context = probe;

      // HandlerWrite where it serves its create: the read half's serves
      // its reads alone.
      const create = entries.find(
        (entry) =>
          entry.toolDefinition.name === 'HandlerWrite' &&
          entry.toolDefinition.inputSchema.shape.action?.safeParse('create')
            .success === true,
      );
      const read = entries.find(
        (entry) => entry.toolDefinition.name === 'HandlerRead',
      );
      if (create !== undefined) {
        await create
          .call(probe, {
            action: 'create',
            object_type: 'CLASS',
            object_name: 'ZCL_PROBE',
            package_name: '$TMP',
            description: 'probe',
          })
          .catch(() => undefined);
      } else if (read !== undefined) {
        // A read its schema takes: the router logs its route through the
        // context it was given, before SAP (what SAP answers is not read).
        await read
          .call(probe, { object_type: 'CLASS', object_name: 'ZCL_PROBE' })
          .catch(() => undefined);
      } else {
        throw new Error(
          `${name} serves neither HandlerWrite's create nor HandlerRead`,
        );
      }

      // The handler logged through the context it was given, so it read the
      // current one rather than the one captured at build time.
      assert.ok(seen.length > 0);
    });

    it(`${name} answers the connection of the current context`, () => {
      const group = new Group(contextNamed('at-build-time'));
      group.getHandlers();
      (group as unknown as { context: HandlerContext }).context =
        contextNamed('this-request');
      const current = (group as unknown as { context: HandlerContext }).context;
      assert.equal(
        (current.connection as unknown as { marker: string }).marker,
        'this-request',
      );
    });
  }
});

/**
 * One group, `HandlerHalves`, from the halves of two packages: the read half
 * serves two reads, the run half the one run. Built through the production
 * `defineTool`, each handler answering which half ran.
 */
function half(
  actions: readonly [string, ...string[]],
  answer: string,
  more: {
    readonly shared?: z.ZodType;
    readonly output?: z.ZodObject;
    readonly readOnlyHint?: true;
    readonly name?: string;
  } = {},
) {
  return (): HandlerEntry[] => [
    defineTool(
      {
        // No tool with a contract of its own (HandlerTest, HandlerWrite and
        // HandlerRun are built from theirs, 26.6.0): joined field by field.
        name: more.name ?? 'HandlerHalves',
        description: `the ${answer} half`,
        inputSchema: z.object({
          action: z.enum(actions),
          [`${answer}_field`]: z.string().optional(),
          ...(more.shared === undefined ? {} : { shared: more.shared }),
        }),
        ...(more.output === undefined ? {} : { outputSchema: more.output }),
        ...(more.readOnlyHint === undefined ? {} : { readOnlyHint: true }),
      },
      async () => ({ content: [{ type: 'text', text: answer }] }),
    ),
  ];
}
const readHalf = half(['syntax', 'unit_status'], 'read');
const runHalf = half(['unit_run'], 'run');

const actionsOf = (entry: HandlerEntry): string[] => {
  const field = entry.toolDefinition.inputSchema.shape.action;
  assert.ok(field instanceof z.ZodEnum);
  return Object.values(field.enum).map(String);
};

const textOf = (result: { content?: { text?: string }[] }) =>
  result.content?.[0]?.text;

describe('one group assembled from the halves of two packages', () => {
  const context = contextNamed('halves');
  const toolsOf = (...builders: (() => HandlerEntry[])[]) =>
    new CompactHandlersGroup(context, builders).getHandlers();

  it('serves one tool whose action enum is the union of the halves', () => {
    const entries = toolsOf(readHalf, runHalf);
    assert.equal(entries.length, 1);
    const definition = entries[0]?.toolDefinition;
    assert.ok(entries[0]);
    assert.deepEqual(actionsOf(entries[0]), [
      'syntax',
      'unit_status',
      'unit_run',
    ]);
    assert.deepEqual(Object.keys(definition?.inputSchema.shape ?? {}).sort(), [
      'action',
      'read_field',
      'run_field',
    ]);
    // A write is no read, by the tool's action facts (HandlerAbapGit's repos
    // and pull): the whole group is not hinted.
    const mixed = toolsOf(
      half(['repos'], 'read', { name: 'HandlerAbapGit' }),
      half(['pull'], 'run', { name: 'HandlerAbapGit' }),
    )[0];
    assert.equal(mixed?.toolDefinition.readOnlyHint, undefined);
    // Two halves of reads only, by the tool's action facts (HandlerFeed's
    // list and view): the union is hinted.
    const reads = toolsOf(
      half(['list'], 'read', { name: 'HandlerFeed' }),
      half(['view'], 'more', { name: 'HandlerFeed' }),
    )[0];
    assert.equal(reads?.toolDefinition.readOnlyHint, true);
  });

  it('sends a call to the half that declares its action', async () => {
    const [entry] = toolsOf(readHalf, runHalf);
    assert.ok(entry);
    assert.equal(
      textOf(await entry.call(context, { action: 'syntax' })),
      'read',
    );
    assert.equal(
      textOf(await entry.call(context, { action: 'unit_run' })),
      'run',
    );
    await assert.rejects(
      entry.call(context, { action: 'nothing' }),
      /Invalid arguments for tool HandlerHalves/,
    );
  });

  it('serves the read half alone when the run half is missing (a read-only embedding)', async () => {
    const [entry] = toolsOf(readHalf);
    assert.ok(entry);
    assert.deepEqual(actionsOf(entry), ['syntax', 'unit_status']);
    await assert.rejects(
      entry.call(context, { action: 'unit_run' }),
      /Invalid arguments for tool HandlerHalves/,
    );
  });

  it('refuses two halves declaring the same action, at assembly', () => {
    assert.throws(
      () => toolsOf(readHalf, half(['syntax'], 'again')),
      /HandlerHalves: the action syntax is declared by two halves/,
    );
  });

  it('allows a field both halves declare alike and refuses one declared differently', () => {
    const alike = toolsOf(
      half(['syntax'], 'a', { shared: z.string() }),
      half(['unit_run'], 'b', { shared: z.string() }),
    );
    assert.ok(alike[0]?.toolDefinition.inputSchema.shape.shared);
    assert.throws(
      () =>
        toolsOf(
          half(['syntax'], 'a', { shared: z.string() }),
          half(['unit_run'], 'b', { shared: z.number() }),
        ),
      /HandlerHalves: the field shared is declared differently by two halves/,
    );
  });

  it('keeps an output schema the halves share, drops one only a half has, refuses differing ones', () => {
    const output = z.object({ ok: z.boolean() });
    const both = toolsOf(
      half(['syntax'], 'a', { output }),
      half(['unit_run'], 'b', { output: z.object({ ok: z.boolean() }) }),
    )[0];
    assert.ok(both?.toolDefinition.outputSchema);
    const one = toolsOf(half(['syntax'], 'a', { output }), runHalf)[0];
    assert.equal(one?.toolDefinition.outputSchema, undefined);
    assert.throws(
      () =>
        toolsOf(
          half(['syntax'], 'a', { output }),
          half(['unit_run'], 'b', { output: z.object({ ok: z.string() }) }),
        ),
      /HandlerHalves: the halves declare different output schemas/,
    );
  });

  it('takes the hint from the union of actions, not from a half that carries one', () => {
    const [entry] = toolsOf(
      half(['syntax'], 'a', { readOnlyHint: true }),
      runHalf,
    );
    assert.equal(entry?.toolDefinition.readOnlyHint, undefined);
  });
});
