/**
 * Every script call a guide shows is a call its tool takes: for every tool
 * each set serves (to the model or to a script), the call `scriptCall`
 * renders — its example (`SCRIPT_EXAMPLES`, a compact tool's first in
 * `COMPACT_EXAMPLES`), or its required arguments with
 * a value of their declared type — passes the tool's registered schema with
 * its own rules on at least one system kind. A tool whose required list
 * alone is refused fails here until it has its example.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import * as z from 'zod';
import { registryOf } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import {
  argumentsRefusalOf,
  schemaOn,
  type ToolArgs,
  type ToolDefinition,
} from '../../../src/lib/handlers/interfaces';
import { COMPACT_EXAMPLES, type ExampleValue } from '../compactExamples';
import { toolPiece } from '../makePieces';
import { requiredOf, scriptCall } from '../render';
import { SCRIPT_EXAMPLES } from '../scriptExamples';
import { TOOL_SETS } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const VARIANTS = ['onprem', 'cloud'] as const;

/** A member of a JSON value, read by shape. */
function at(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Reflect.get(value, key)
    : undefined;
}

/** A value of the declared type of a JSON schema property. */
function typedValue(property: unknown): ExampleValue {
  const constant = at(property, 'const');
  if (typeof constant === 'string') return constant;
  const values = at(property, 'enum');
  if (Array.isArray(values) && typeof values[0] === 'string') return values[0];
  const type = at(property, 'type');
  if (type === 'integer' || type === 'number') {
    const minimum = at(property, 'minimum');
    return typeof minimum === 'number' && minimum > 1 ? minimum : 1;
  }
  if (type === 'boolean') return true;
  if (type === 'array') return [typedValue(at(property, 'items'))];
  if (type === 'object') {
    const entries: Record<string, ExampleValue> = {};
    for (const name of requiredOf(property)) {
      entries[name] = typedValue(at(at(property, 'properties'), name));
    }
    return entries;
  }
  const anyOf = at(property, 'anyOf');
  if (Array.isArray(anyOf)) return typedValue(anyOf[0]);
  return 'ZDEMO';
}

/** The arguments the call a guide shows for `definition` stands for, on `variant`. */
function shownArguments(
  definition: ToolDefinition,
  variant: (typeof VARIANTS)[number],
): ToolArgs {
  const example =
    SCRIPT_EXAMPLES[definition.name] ?? COMPACT_EXAMPLES[definition.name]?.[0];
  if (example !== undefined) return { ...example };
  const json = z.toJSONSchema(schemaOn(definition, variant), {
    target: 'draft-7',
    io: 'input',
  });
  const args: Record<string, ExampleValue> = {};
  for (const name of requiredOf(json)) {
    args[name] = typedValue(at(at(json, 'properties'), name));
  }
  return args;
}

/** Every tool a set registers, by name. */
function definitionsOf(kind: string): Map<string, ToolDefinition> {
  const set = TOOL_SETS[kind];
  assert.ok(set !== undefined, kind);
  const byName = new Map<string, ToolDefinition>();
  const registry = registryOf(set, 'stdio', { dataTools: true });
  for (const group of registry.getHandlerGroups()) {
    for (const entry of group.getHandlers()) {
      byName.set(entry.toolDefinition.name, entry.toolDefinition);
    }
  }
  return byName;
}

describe('the script calls the guides show', () => {
  for (const kind of ['core', 'tiny', 'compact']) {
    it(`${kind}: every tool's shown call passes its registered schema`, () => {
      const refused: string[] = [];
      for (const definition of definitionsOf(kind).values()) {
        const accepted = VARIANTS.some(
          (variant) =>
            argumentsRefusalOf(
              definition,
              shownArguments(definition, variant),
              variant,
            ) === undefined,
        );
        if (!accepted) refused.push(definition.name);
      }
      assert.deepEqual(refused, []);
    });
  }

  it('a tool with an example is shown with its arguments', () => {
    assert.equal(
      scriptCall(
        {
          name: 'GetIncludesList',
          description: '',
          inputSchema: { type: 'object', properties: {} },
        },
        toolPiece('GetIncludesList', 'core').call,
      ),
      "mcp.call('GetIncludesList', { object_name: 'ZCL_DEMO', object_type: 'CLAS' })",
    );
  });

  it('every example names a tool a set serves', () => {
    const served = new Set(
      ['core', 'tiny'].flatMap((kind) => [...definitionsOf(kind).keys()]),
    );
    for (const tool of Object.keys(SCRIPT_EXAMPLES)) {
      assert.ok(served.has(tool), tool);
    }
  });
});
