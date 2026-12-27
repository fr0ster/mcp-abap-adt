/**
 * `HandlerSearch`'s listed schema (compact regroup, spec §12): one flat
 * object, `action` required, every other property optional, each named by
 * the actions that take it (the contract test checks each field against
 * the group's contract). Served by every compact binary — stdio, Streamable
 * HTTP, the `-ro` ones included —, whose SDK refuses a malformed argument
 * before dispatch, in `HandlerSearch`'s name; `HandlerSystem` and
 * `HandlerRepository` are gone and answer as any unknown tool name does.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { format } from 'node:util';
import { TOOL_DEFINITION } from '../../../../compact-readonly-entries/src/handlers/handleHandlerSearch';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import type { ProjectionVariant } from '../../../lib/adtProjections';
import { SEARCH_ACTIONS } from '../../../lib/compact';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import type { ServedTransport, ToolSetKind } from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { type JsonSchema, listedJson } from '../../helpers/listedJson';
import { binaryClient } from '../../helpers/servedTools';

const VARIANTS: readonly ProjectionVariant[] = ['onprem', 'cloud'];

describe('the listed schema', () => {
  for (const variant of VARIANTS) {
    it(
      format(
        'on %s: action is the one required property, an enum of every action',
        variant,
      ),
      () => {
        const listed: JsonSchema = listedJson(
          TOOL_DEFINITION.variants[variant].inputSchema,
        );
        assert.deepStrictEqual(listed.required, ['action']);
        const action = listed.properties?.action;
        assert.ok(action !== undefined && typeof action !== 'boolean');
        assert.deepStrictEqual(action.enum, [...SEARCH_ACTIONS]);
      },
    );
  }
});

describe('the description', () => {
  it('starts with what it reads, marked read-only', () => {
    assert.equal(
      TOOL_DEFINITION.description.startsWith(
        '[read-only] Searches ABAP source for text in the objects named, a program (PROG) with its includes (PROG), or in packages (DEVC) when its object is unknown, ',
      ),
      true,
      TOOL_DEFINITION.description,
    );
  });
});

const BINARIES: ReadonlyArray<readonly [ServedTransport, ToolSetKind]> = [
  ['stdio', 'compact'],
  ['stdio', 'compact-ro'],
  ['http', 'compact'],
  ['http', 'compact-ro'],
];

/** Calls refused by the listed schema: a malformed argument of the action, and of another. */
const REFUSED: ReadonlyArray<readonly [string, ToolArgs, string]> = [
  [
    'search_object max_results "x"',
    { action: 'search_object', query: 'Z*', max_results: 'x' },
    'max_results',
  ],
  [
    'package_tree include_subpackages "yes"',
    {
      action: 'package_tree',
      package_name: 'ZPKG_A',
      include_subpackages: 'yes',
    },
    'include_subpackages',
  ],
  [
    "where_used source_objects (the source search's argument)",
    {
      action: 'where_used',
      object_name: 'ZCL_A',
      object_type: 'class',
      source_objects: [{ object_adt_type: 'PROG/P', object_name: 'ZREP' }],
    },
    'source_objects',
  ],
  [
    'search_source query ""',
    { action: 'search_source', query: '', packages: ['ZPKG_A'] },
    'query',
  ],
  [
    'search_object user 123',
    { action: 'search_object', query: 'Z*', user: 123 },
    'user',
  ],
  [
    'where_used type_name 1',
    {
      action: 'where_used',
      object_name: 'ZCL_A',
      object_type: 'class',
      type_name: 1,
    },
    'type_name',
  ],
];

describe('every compact binary serves HandlerSearch, refuses a malformed argument before dispatch, and serves neither HandlerSystem nor HandlerRepository', () => {
  let standIn: AdtStandIn;
  const saved = process.env.SAP_SYSTEM_TYPE;

  before(async () => {
    standIn = await adtStandIn();
  });

  after(async () => {
    await standIn.close();
    if (saved === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = saved;
    resetProcessLatchForTests();
  });

  for (const [kind, transport, variant] of VARIANTS.flatMap((variant) =>
    BINARIES.map(([transport, kind]) => [kind, transport, variant] as const),
  )) {
    it(format('%s over %s on %s', kind, transport, variant), async () => {
      process.env.SAP_SYSTEM_TYPE = variant;
      resetProcessLatchForTests();
      const before = standIn.requests.length;
      const { client, close } = await binaryClient(transport, kind, standIn);
      try {
        const listed = (await client.listTools()).tools.map((t) => t.name);
        assert.ok(listed.includes('HandlerSearch'));
        // HandlerSystem and HandlerRepository are in no compact set, and a
        // call to either answers as any unknown tool name does.
        assert.ok(!listed.includes('HandlerSystem'));
        assert.ok(!listed.includes('HandlerRepository'));
        const unknownAnswer = async (name: string) =>
          JSON.stringify(
            await client.callTool({ name, arguments: { query: 'Z*' } }),
          )
            .split(name)
            .join('<tool>');
        const madeUp = await unknownAnswer('HandlerMadeUpTool');
        assert.ok(madeUp.includes('<tool>'));
        assert.equal(await unknownAnswer('HandlerSystem'), madeUp);
        assert.equal(await unknownAnswer('HandlerRepository'), madeUp);
        for (const [name, args, argument] of REFUSED) {
          const answer = await client.callTool({
            name: 'HandlerSearch',
            arguments: args,
          });
          const content = Array.isArray(answer.content) ? answer.content : [];
          const first = content[0];
          const text =
            typeof first === 'object' &&
            first !== null &&
            'text' in first &&
            typeof first.text === 'string'
              ? first.text
              : '';
          assert.deepStrictEqual(
            { name, isError: answer.isError },
            { name, isError: true },
          );
          assert.ok(
            text.includes(
              'Input validation error: Invalid arguments for tool HandlerSearch',
            ),
            name,
          );
          assert.ok(text.includes(argument));
        }
        // Nothing reached the stand-in for a refused call.
        assert.deepStrictEqual(
          standIn.requests
            .slice(before)
            .filter((r) => !r.url.includes('/discovery')),
          [],
        );
      } finally {
        await close();
      }
    });
  }
});
