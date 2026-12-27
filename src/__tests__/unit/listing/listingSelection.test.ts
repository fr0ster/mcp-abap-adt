/**
 * A call selects its listing mode by the arguments it sends (#465): for
 * every tool that declares `listing` — full tools and compact routes — a
 * call parsed by the tool's own schema (its defaults applied by the schema,
 * none filled in here) selects exactly one mode when it is built to reach
 * that mode, and a tool's minimal call selects at most one (a full tool's,
 * exactly one: every valid call of a listing tool writes a listing).
 *
 * The calls are made from the schema itself: its required arguments with a
 * value of their type, then, per mode, the arguments its selectors name set
 * as they say (a value; stated: a value, not stated: left out).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import { compactToolSet } from '../../../../compact/src/launcher';
import type {
  ArgumentSelector,
  ListingMode,
} from '../../../lib/detail/toolListing';
import type {
  HandlerEntry,
  ToolDefinition,
} from '../../../lib/handlers/interfaces';
import { READ_DEFINITIONS } from '../../../lib/handlers/readDefinitions';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import { fullToolSet } from '../../../lib/toolSet';

/** A call's argument as a selector reads it. */
type Value = unknown;

/** Whether `selector` holds for a parsed call `args` — an absent argument holds the selector's default. */
export function holds(
  selector: ArgumentSelector,
  args: Readonly<Record<string, Value>>,
): boolean {
  const given = args[selector.argument];
  if ('equals' in selector) {
    return (given ?? selector.default) === selector.equals;
  }
  if ('given' in selector) return (given !== undefined) === selector.given;
  const stated =
    typeof given === 'string'
      ? given.trim() !== ''
      : Array.isArray(given)
        ? given.length > 0
        : false;
  return stated === selector.stated;
}

/** The modes a parsed call selects. */
function selected(
  modes: readonly ListingMode[],
  args: Readonly<Record<string, Value>>,
): ListingMode[] {
  return modes.filter((mode) => mode.when.every((one) => holds(one, args)));
}

/** A JSON schema node as `z.toJSONSchema` writes one: data, read as such. */
interface JsonNode {
  readonly type?: string | readonly string[];
  readonly enum?: readonly Value[];
  readonly const?: Value;
  readonly properties?: Readonly<Record<string, JsonNode>>;
  readonly required?: readonly string[];
  readonly items?: JsonNode;
  readonly anyOf?: readonly JsonNode[];
  readonly oneOf?: readonly JsonNode[];
}

/** A value of the type `node` states: its first enum value, a name, a one, a list of one. */
function sampleOf(node: JsonNode): Value {
  if (node.const !== undefined) return node.const;
  if (node.enum !== undefined) return node.enum[0];
  const alternative = node.anyOf?.[0] ?? node.oneOf?.[0];
  if (alternative !== undefined) return sampleOf(alternative);
  const type = Array.isArray(node.type) ? node.type[0] : node.type;
  if (type === 'string') return 'ZX';
  if (type === 'number' || type === 'integer') return 1;
  if (type === 'boolean') return false;
  if (type === 'array') return [sampleOf(node.items ?? { type: 'string' })];
  if (type === 'object') return requiredOf(node);
  return 'ZX';
}

/** An object of `node`'s required properties, each a value of its type. */
function requiredOf(node: JsonNode): Record<string, Value> {
  const args: Record<string, Value> = {};
  for (const name of node.required ?? []) {
    const property = node.properties?.[name];
    if (property !== undefined) args[name] = sampleOf(property);
  }
  return args;
}

/** A tool's schema as JSON data. */
function jsonOf(definition: ToolDefinition): JsonNode {
  return JSON.parse(
    JSON.stringify(z.toJSONSchema(definition.inputSchema, { io: 'input' })),
  );
}

/** Whether a call states `argument`: a non-empty list or a string that is not blank. */
function states(args: Readonly<Record<string, Value>>, argument: string) {
  const value = args[argument];
  return (
    (typeof value === 'string' && value.trim() !== '') ||
    (Array.isArray(value) && value.length > 0)
  );
}

/** One object, by its type and name: what a single call names. */
const ONE_OBJECT = { object_name: 'ZX', object_type: 'PROG/P' };

/** What a where-used call asks for: one object, unless it states a list or usages' identifiers. */
const usedObject = (args: Readonly<Record<string, Value>>) =>
  states(args, 'objects') || states(args, 'object_identifiers')
    ? {}
    : ONE_OBJECT;

/** What a schema's rules ask for beyond its required arguments, by the call so far. */
type Besides = (args: Readonly<Record<string, Value>>) => Record<string, Value>;

/** A full tool's arguments its schema's rules ask for beyond the required ones. */
const BESIDES: Readonly<Record<string, Besides>> = {
  GetAbapKeywordDocumentation: () => ({ query: 'loop' }),
  GetObjectInfo: (args) =>
    states(args, 'objects') ? {} : { parent_type: 'PROG/P', parent_name: 'ZX' },
  GetObjectsList: (args) =>
    states(args, 'objects')
      ? {}
      : { parent_type: 'PROG/P', parent_name: 'ZX', parent_tech_name: 'ZX' },
  GetPackageContents: (args) =>
    states(args, 'package_name') ? {} : { package_names: ['ZX'] },
  GetPackageTree: (args) =>
    states(args, 'package_name') ? {} : { package_names: ['ZX'] },
  GetStructuresList: (args) =>
    states(args, 'structure_names') ? {} : { structure_name: 'ZX' },
  GetWhereUsed: usedObject,
  HandlerGetData: () => ({ object_name: 'ZX' }),
  SearchSource: (args) => (states(args, 'objects') ? {} : { packages: ['ZX'] }),
};

/** A compact tool's arguments its routed tool's rules ask for, by the action. */
const ACTION_BESIDES: Readonly<
  Record<string, Readonly<Record<string, Besides>>>
> = {
  // Each listing read's own required fields (the contract's run-time
  // check, `<field> is required for <action>`).
  HandlerAbapGit: {
    external_repo: () => ({ url: 'https://example.invalid/repo.git' }),
    modified_objects: () => ({ repository_key: 'ZX' }),
    staging: () => ({ repository_key: 'ZX' }),
    error_log: () => ({ repository_key: 'ZX', app_log_key: 'ZX' }),
    branch_info: () => ({
      url: 'https://example.invalid/repo.git',
      branch: 'main',
      package_name: 'ZX',
    }),
  },
  HandlerSearch: {
    search_source: () => ({ query: 'x', packages: ['ZX'] }),
    search_object: () => ({ query: 'ZX' }),
    // A stated list names each object by its type and name (GetWhereUsed's
    // objects, 26.6.0).
    where_used: (args) =>
      states(args, 'objects') ? { objects: [ONE_OBJECT] } : usedObject(args),
    package_tree: (args) =>
      states(args, 'package_name') ? {} : { package_names: ['ZX'] },
    keyword_documentation: () => ({ query: 'loop' }),
    describe: () => ({ objects: [{ object_name: 'ZX' }] }),
    object_list: (args) =>
      states(args, 'objects')
        ? { objects: [{ object_type: 'PROG/P', object_name: 'ZX' }] }
        : { object_type: 'PROG/P', object_name: 'ZX' },
    structures: (args) =>
      states(args, 'structure_names') ? {} : { structure_name: 'ZX' },
    type_info: () => ({ type_name: 'ZX' }),
  },
  HandlerVersionHistory: {
    list: () => ({ object_name: 'ZX' }),
  },
  // HandlerTest's ATC reads declare their listings (2026-12-27).
  HandlerTest: {
    syntax: () => ({ object_type: 'CLASS', object_name: 'ZX' }),
    atc_findings: () => ({ worklist_id: 'ZX' }),
    atc_results: () => ({ created_by: 'ZX' }),
    atc_result: () => ({ display_id: 'ZX' }),
  },
};

/** `args` with what `definition`'s rules ask besides. */
function completed(
  definition: ToolDefinition,
  args: Readonly<Record<string, Value>>,
): Record<string, Value> {
  const action = args.action;
  const byAction =
    typeof action === 'string'
      ? ACTION_BESIDES[definition.name]?.[action]?.(args)
      : undefined;
  return { ...args, ...BESIDES[definition.name]?.(args), ...byAction };
}

/** The minimal call of `definition`: its required arguments, and what its rules ask besides. */
function minimalCall(definition: ToolDefinition): Record<string, Value> {
  return completed(definition, requiredOf(jsonOf(definition)));
}

/**
 * `args` parsed by `definition`'s schema, or by a variant's where the
 * definition's own (on premise) refuses it: a member one variant serves;
 * else the issues.
 */
function parsed(
  definition: ToolDefinition,
  args: Readonly<Record<string, Value>>,
): Record<string, Value> | string {
  const schemas = [
    definition.inputSchema,
    ...Object.values(definition.variants ?? {}).map(
      (variant) => variant.inputSchema,
    ),
  ];
  const issues: string[] = [];
  for (const schema of schemas) {
    const result = schema.safeParse(args);
    if (result.success) return result.data;
    issues.push(JSON.stringify(result.error.issues));
  }
  return issues.join(' / ');
}

/** A call of `definition`'s required arguments set as `mode`'s selectors say, each argument's value of its schema's type. */
function callFor(
  definition: ToolDefinition,
  mode: ListingMode,
): Record<string, Value> {
  const json = jsonOf(definition);
  const args: Record<string, Value> = requiredOf(json);
  for (const selector of mode.when) {
    const property = json.properties?.[selector.argument];
    if ('equals' in selector) {
      args[selector.argument] = selector.equals;
    } else if (
      ('given' in selector && selector.given) ||
      ('stated' in selector && selector.stated)
    ) {
      args[selector.argument] =
        property === undefined ? 'ZX' : sampleOf(property);
    } else {
      delete args[selector.argument];
    }
  }
  return completed(definition, args);
}

/** Every listing-declaring tool and unserved definition, by name. */
function listingTools(): ReadonlyMap<string, ToolDefinition> {
  const tools = new Map<string, ToolDefinition>();
  const context = noConnectionContext();
  for (const toolSet of [fullToolSet, compactToolSet]) {
    for (const transport of ['stdio', 'http'] as const) {
      for (const group of toolSet.groups(context, transport, {
        dataTools: true,
      })) {
        for (const entry of group.getHandlers() as HandlerEntry[]) {
          if (entry.toolDefinition.listing !== undefined) {
            tools.set(entry.toolDefinition.name, entry.toolDefinition);
          }
        }
      }
    }
  }
  const read: readonly ToolDefinition[] = Object.values(READ_DEFINITIONS);
  for (const definition of read) {
    if (definition.listing !== undefined && !tools.has(definition.name)) {
      tools.set(definition.name, definition);
    }
  }
  return tools;
}

/** The compact tools: a valid call may route to a tool that writes no listing. */
function compactNames(): ReadonlySet<string> {
  const names = new Set<string>();
  const context = noConnectionContext();
  for (const transport of ['stdio', 'http'] as const) {
    for (const group of compactToolSet.groups(context, transport, {
      dataTools: true,
    })) {
      for (const entry of group.getHandlers()) {
        names.add(entry.toolDefinition.name);
      }
    }
  }
  return names;
}

const TOOLS = listingTools();
const COMPACT = compactNames();

describe('a parsed call selects one listing mode', () => {
  for (const [name, definition] of TOOLS) {
    const modes = definition.listing?.modes ?? [];
    it(`${name}: its minimal call`, () => {
      const args = parsed(definition, minimalCall(definition));
      assert.ok(typeof args !== 'string', `${name}: ${args}`);
      const count = selected(modes, args).length;
      if (COMPACT.has(name)) assert.ok(count <= 1, `${name}: ${count} modes`);
      else assert.equal(count, 1, `${name}: ${count} modes`);
    });
    modes.forEach((mode, index) => {
      it(`${name}: a call built for mode ${index} ${JSON.stringify(mode.when)}`, () => {
        const args = parsed(definition, callFor(definition, mode));
        assert.ok(typeof args !== 'string', `${name}: ${args}`);
        const chosen = selected(modes, args);
        assert.equal(chosen.length, 1, `${name}: ${chosen.length} modes`);
        assert.equal(chosen[0], mode);
      });
    });
  }
});
