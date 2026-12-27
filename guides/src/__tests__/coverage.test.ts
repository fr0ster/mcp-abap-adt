/**
 * The tool hints' tables against every tool set lib exports (spec §7):
 * core, core-ro, compact, compact-ro, tiny, tiny-ro and the tiny HTTP
 * sets, each on stdio and on Streamable HTTP, whose session tools differ,
 * with the data tools served. A tool a table names exists in at least one
 * set of its kind; every tool of every set is in some group, the resource,
 * run and session tools included; on compact, every value of a model
 * tool's dispatch fields is in some group, so none goes unguided.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  GUIDE_TOOL_NAMES,
  type ProviderView,
} from '@mcp-abap-adt/lib/embeddable';
import type { ToolSet } from '@mcp-abap-adt/lib/tool-set';
import { registryOf } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  COMPACT_GROUP_TOOLS,
  CORE_GROUP_TOOLS,
  type GroupTool,
  TOOL_GROUPS,
} from '../index';
import { DISPATCH_FIELDS } from '../render';
import { TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const TRANSPORTS = ['stdio', 'http'] as const;

/** Whether `kind` serves the compact names. */
const isCompact = (kind: string): boolean => kind.startsWith('compact');

/** Every tool a set serves on `transport`: its registry's, and what the instance adds. */
async function toolsOf(
  set: ToolSet,
  transport: (typeof TRANSPORTS)[number],
): Promise<{ readonly names: Set<string>; readonly view: ProviderView }> {
  const registry = registryOf(set, transport, { dataTools: true });
  const names = new Set<string>();
  for (const group of [
    ...registry.getHandlerGroups(),
    ...(registry.getScriptHandlerGroups() ?? []),
  ]) {
    for (const entry of group.getHandlers())
      names.add(entry.toolDefinition.name);
  }
  const view = await viewOf(set, { transport });
  for (const name of view.modelTools.keys()) names.add(name);
  for (const name of view.scriptTools.keys()) names.add(name);
  return { names, view };
}

interface Served {
  readonly kind: string;
  readonly transport: string;
  readonly names: Set<string>;
  readonly view: ProviderView;
}

async function everySet(): Promise<Served[]> {
  const served: Served[] = [];
  for (const [kind, set] of Object.entries(TOOL_SETS)) {
    for (const transport of TRANSPORTS) {
      served.push({ kind, transport, ...(await toolsOf(set, transport)) });
    }
  }
  return served;
}

/** Whether `value` is an array: its items still unknown. */
function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/** The values of a JSON schema's property `field`'s `enum`, read with checks. */
function enumOf(schema: unknown, field: string): string[] {
  if (typeof schema !== 'object' || schema === null) return [];
  const properties: unknown = Reflect.get(schema, 'properties');
  if (typeof properties !== 'object' || properties === null) return [];
  const property: unknown = Reflect.get(properties, field);
  if (typeof property !== 'object' || property === null) return [];
  const values: unknown = Reflect.get(property, 'enum');
  return isList(values)
    ? values.filter((value): value is string => typeof value === 'string')
    : [];
}

const compactEntries: readonly GroupTool[] =
  Object.values(COMPACT_GROUP_TOOLS).flat();

describe('the tool hints cover every tool set', () => {
  it('have one table entry per group on each set kind', () => {
    assert.deepEqual(Object.keys(CORE_GROUP_TOOLS), [...TOOL_GROUPS]);
    assert.deepEqual(Object.keys(COMPACT_GROUP_TOOLS), [...TOOL_GROUPS]);
  });

  it('name only tools a set of their kind serves', async () => {
    const sets = await everySet();
    const coreNames = new Set(
      sets
        .filter((each) => !isCompact(each.kind))
        .flatMap((each) => [...each.names]),
    );
    const compactNames = new Set(
      sets
        .filter((each) => isCompact(each.kind))
        .flatMap((each) => [...each.names]),
    );
    // The guide tools are the server's where guide providers are
    // registered: no tool set serves them by itself (compact's are
    // HandlerHelp's actions, 2026-12-25).
    const guideTool = (name: string) => GUIDE_TOOL_NAMES.includes(name);
    const compactGuideTool = (name: string) =>
      name === 'HandlerHelp' || guideTool(name);
    for (const [group, tools] of Object.entries(CORE_GROUP_TOOLS)) {
      for (const tool of tools)
        assert.ok(coreNames.has(tool) || guideTool(tool), `${group}: ${tool}`);
    }
    for (const [group, entries] of Object.entries(COMPACT_GROUP_TOOLS)) {
      for (const entry of entries) {
        assert.ok(
          compactNames.has(entry.tool) || compactGuideTool(entry.tool),
          `${group}: ${entry.tool}`,
        );
      }
    }
  });

  it('name on compact only values some schema of the tool offers', async () => {
    const sets = (await everySet()).filter((each) => isCompact(each.kind));
    const offered = (tool: string, field: string): Set<string> =>
      new Set(
        sets.flatMap((each) => [
          ...enumOf(each.view.modelTools.get(tool)?.inputSchema, field),
          ...enumOf(each.view.scriptTools.get(tool)?.inputSchema, field),
        ]),
      );
    for (const [group, entries] of Object.entries(COMPACT_GROUP_TOOLS)) {
      for (const entry of entries) {
        if (!('field' in entry)) continue;
        const values = offered(entry.tool, entry.field);
        // An object-type tool restricted to a group's types need not serve
        // every one of them (an update has no TRANSPORT): at least one.
        assert.ok(
          entry.values.some((value) => values.has(value)),
          `${group}: ${entry.tool}.${entry.field}`,
        );
      }
    }
  });

  it('leave no tool of any set unguided', async () => {
    const coreGuided = new Set(Object.values(CORE_GROUP_TOOLS).flat());
    const compactGuided = new Set(compactEntries.map((entry) => entry.tool));
    for (const each of await everySet()) {
      const guided = isCompact(each.kind) ? compactGuided : coreGuided;
      const unguided = [...each.names].filter((name) => !guided.has(name));
      assert.deepEqual(unguided, [], `${each.kind} on ${each.transport}`);
    }
  });

  it('leave no value of a compact dispatch field unguided', async () => {
    const sets = (await everySet()).filter((each) => isCompact(each.kind));
    for (const each of sets) {
      for (const [tool, viewTool] of each.view.modelTools) {
        const entries = compactEntries.filter((entry) => entry.tool === tool);
        for (const field of DISPATCH_FIELDS) {
          // A field no entry restricts is guided whole.
          if (
            entries.some(
              (entry) => !('field' in entry) || entry.field !== field,
            )
          )
            continue;
          const guided = new Set(
            entries.flatMap((entry) =>
              'field' in entry && entry.field === field ? entry.values : [],
            ),
          );
          for (const value of enumOf(viewTool.inputSchema, field)) {
            assert.ok(guided.has(value), `${each.kind}: ${tool}.${value}`);
          }
        }
      }
    }
  });
});
