/**
 * The compact guides' examples are callable as shown: every example of the
 * hand table passes its tool's registered schema — with the schema's own
 * rules per route (a search's `query` and `packages`, a package's part) —
 * on each variant whose schema offers its route; and a guide shows an
 * example only for a route the caller's registered schema still offers.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { registryOf } from '@mcp-abap-adt/lib/tool-set';
import * as z from 'zod';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { CompactResourceHandlersGroup } from '../../../src/lib/compact/resourceTools';
import {
  argumentsRefusalOf,
  schemaOn,
  type ToolDefinition,
} from '../../../src/lib/handlers/interfaces';
import { noConnectionContext } from '../../../src/lib/handlers/registry/expositionRegistry';
import { COMPACT_EXAMPLES, COMPACT_UNIT_EXAMPLES } from '../compactExamples';
import { GUIDE_PREFIX, guidesProvider } from '../index';
import { DISPATCH_FIELDS } from '../render';
import { enumOf } from './sourcePages';
import { compactSet, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

/**
 * Every compact tool's definitions, as the sets register them on each
 * transport (a tool's actions may be its transport's: HandlerSession), and
 * compact's resource tool.
 */
function definitions(): Map<string, ToolDefinition[]> {
  const byName = new Map<string, ToolDefinition[]>();
  const add = (definition: ToolDefinition) =>
    byName.set(definition.name, [
      ...(byName.get(definition.name) ?? []),
      definition,
    ]);
  for (const transport of ['stdio', 'http'] as const) {
    const registry = registryOf(compactSet, transport, { dataTools: true });
    for (const group of registry.getHandlerGroups()) {
      for (const entry of group.getHandlers()) add(entry.toolDefinition);
    }
  }
  for (const entry of new CompactResourceHandlersGroup(
    noConnectionContext(),
  ).getHandlers()) {
    add(entry.toolDefinition);
  }
  return byName;
}

const VARIANTS = ['onprem', 'cloud'] as const;

describe('the compact examples', () => {
  it('pass the registered schema of their tool, on each variant offering their route', () => {
    const tools = definitions();
    for (const [tool, examples] of [
      ...Object.entries(COMPACT_EXAMPLES),
      ...Object.entries(COMPACT_UNIT_EXAMPLES),
    ]) {
      const registered = tools.get(tool);
      assert.ok(registered !== undefined, `${tool} is a compact tool`);
      for (const example of examples) {
        let offered = 0;
        for (const [definition, variant] of registered.flatMap((each) =>
          VARIANTS.map((variant) => [each, variant] as const),
        )) {
          const json = z.toJSONSchema(schemaOn(definition, variant), {
            target: 'draft-7',
            io: 'input',
          });
          // A dispatch field is a route only where the schema lists its values.
          const route = DISPATCH_FIELDS.filter(
            (field) =>
              typeof example[field] === 'string' &&
              enumOf(json, field).length > 0,
          );
          const routed = route.every((field) =>
            enumOf(json, field).includes(String(example[field])),
          );
          if (!routed) continue;
          offered += 1;
          const refusal = argumentsRefusalOf(
            definition,
            { ...example },
            variant,
          );
          assert.equal(
            refusal?.message,
            undefined,
            `${tool} ${JSON.stringify(example)} on ${variant}`,
          );
        }
        assert.ok(
          offered > 0,
          `${tool} ${JSON.stringify(example)}: a route offered`,
        );
      }
    }
  });
});

const provider = guidesProvider();

function textOf(view: ProviderView, name: string): string {
  const read = provider.read(`${GUIDE_PREFIX}${name}`, view);
  assert.ok(read !== undefined, name);
  return read.text;
}

/** The example line of a compact tool's block. */
function exampleOf(text: string, tool: string): string | undefined {
  const start = text.indexOf(`\n### ${tool}\n`);
  assert.ok(start !== -1, `${tool} is listed`);
  const rest = text.slice(start + 1);
  const end = rest.indexOf('\n### ', 1);
  const block = end === -1 ? rest : rest.slice(0, end);
  return block.split('\n').find((line) => line.startsWith('- Example:'));
}

describe('a compact guide’s example', () => {
  it('is the first route the schema still offers, with that route’s arguments', async () => {
    const view = await viewOf(compactSet, {
      denied: ['HandlerSearch.search_object'],
    });
    const line = exampleOf(textOf(view, 'tools/search'), 'HandlerSearch');
    assert.equal(
      line,
      "- Example: `HandlerSearch({ action: 'search_source', query: 'demo', packages: ['ZDEMO'] })`",
    );
  });

  it('reads a package’s metadata, never its source; its members by HandlerSearch', async () => {
    const view = await viewOf(compactSet);
    const line = exampleOf(textOf(view, 'tools/package'), 'HandlerRead');
    assert.equal(
      line,
      "- Example: `HandlerRead({ object_type: 'PACKAGE', object_name: 'ZDEMO' })`",
    );
  });

  it('is absent where the schema offers no verified example’s route', async () => {
    // HandlerAbapGit's one verified example is its repos: listed while the
    // route is offered, none once repos is denied and the tool still listed.
    const open = textOf(await viewOf(compactSet), 'tools/package');
    assert.equal(
      exampleOf(open, 'HandlerAbapGit'),
      "- Example: `HandlerAbapGit({ action: 'repos' })`",
    );
    const denied = textOf(
      await viewOf(compactSet, { denied: ['HandlerAbapGit.repos'] }),
      'tools/package',
    );
    assert.equal(exampleOf(denied, 'HandlerAbapGit'), undefined);
  });

  it('is a script’s call for a tool only a script reaches', async () => {
    const view = await viewOf(compactSet, {
      scriptOnly: ['HandlerRead'],
    });
    const text = textOf(view, 'tools/class-interface');
    assert.ok(
      text.includes(
        "- Only from a script: `mcp.call('HandlerRead', { object_type: 'CLASS', object_name: 'ZCL_DEMO' })`",
      ),
      text,
    );
  });
});
