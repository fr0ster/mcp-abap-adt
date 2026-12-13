/**
 * The guides' tables against every tool set lib exports (spec §3): core,
 * core-ro, compact, compact-ro, tiny, tiny-ro and the tiny HTTP sets, each
 * on stdio and on Streamable HTTP, whose session tools differ, with the
 * data tools served. A tool a table names exists in at least one set of its
 * kind; every tool of every set is named in some class or operation, the
 * resource, run and session tools included, so none goes unguided.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { registryOf, type ToolSet } from '@mcp-abap-adt/lib/tool-set';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  COMPACT_OPERATIONS,
  COMPACT_PARTICULARS,
  CORE_CLASSES,
} from '../index';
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

describe('the guides cover every tool set', () => {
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
    for (const [guide, tools] of Object.entries(CORE_CLASSES)) {
      for (const tool of tools)
        assert.ok(coreNames.has(tool), `${guide}: ${tool}`);
    }
    for (const [guide, entries] of Object.entries(COMPACT_OPERATIONS)) {
      for (const entry of entries) {
        assert.ok(compactNames.has(entry.tool), `${guide}: ${entry.tool}`);
      }
    }
  });

  it('name only values a compact schema offers', async () => {
    const sets = (await everySet()).filter((each) => isCompact(each.kind));
    const offered = (tool: string): Set<string> =>
      new Set(
        sets.flatMap((each) =>
          ['object_type', 'action', 'operation', 'target_type'].flatMap(
            (field) => [
              ...enumOf(each.view.modelTools.get(tool)?.inputSchema, field),
              ...enumOf(each.view.scriptTools.get(tool)?.inputSchema, field),
            ],
          ),
        ),
      );
    for (const [guide, entries] of Object.entries(COMPACT_OPERATIONS)) {
      for (const entry of entries) {
        const values = offered(entry.tool);
        for (const value of entry.values ?? []) {
          assert.ok(values.has(value), `${guide}: ${entry.tool}.${value}`);
        }
      }
    }
    for (const [guide, rows] of Object.entries(COMPACT_PARTICULARS)) {
      const operation = COMPACT_OPERATIONS[guide];
      assert.ok(
        operation !== undefined,
        `particulars of an operation: ${guide}`,
      );
      const types = new Set(
        operation.flatMap((entry) => [...offered(entry.tool)]),
      );
      for (const row of rows) {
        assert.ok(types.has(row.objectClass), `${guide}: ${row.objectClass}`);
      }
    }
  });

  it('leave no tool of any set unguided', async () => {
    const coreGuided = new Set(Object.values(CORE_CLASSES).flat());
    const compactGuided = new Set(
      Object.values(COMPACT_OPERATIONS)
        .flat()
        .map((entry) => entry.tool),
    );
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
        const entries = Object.values(COMPACT_OPERATIONS)
          .flat()
          .filter((entry) => entry.tool === tool);
        if (entries.some((entry) => entry.values === undefined)) continue;
        const restricted = new Set(
          entries.flatMap((entry) => entry.values ?? []),
        );
        for (const field of [
          'object_type',
          'action',
          'operation',
          'target_type',
        ]) {
          for (const value of enumOf(viewTool.inputSchema, field)) {
            assert.ok(restricted.has(value), `${each.kind}: ${tool}.${value}`);
          }
        }
      }
    }
  });
});
