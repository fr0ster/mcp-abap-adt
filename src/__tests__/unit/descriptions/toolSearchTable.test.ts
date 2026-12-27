/**
 * `tools/tool-search.json`, the search texts of every tool: an entry for
 * every tool any set serves (every transport, every system type), none for a
 * tool no set serves, each with keywords and a semantic sentence; shipped in
 * the package, read through one literal `require` (a bundler carries it), and
 * served by `tools/list` on each tool as `_meta["mcp-abap-adt/search"]`, for
 * the members the tool offers on the system type it is served on.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { before, describe, it } from 'node:test';
import type { ToolDefinition } from '../../../lib/handlers/interfaces';
import {
  TOOL_SEARCH_META_KEY,
  toolSearchText,
  toolSearchTexts,
} from '../../../lib/toolSearch';
import { registryOf } from '../../../lib/toolSet';
import { variantOfEnvironment } from '../../../lib/variantToolSet';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  SETS,
  type ServedTool,
  SYSTEM_TYPES,
  type SystemType,
  servedCatalog,
  TRANSPORTS,
} from './catalog';

const REPO = repositoryRoot(__dirname);

/** A served tool, with the definition it was served from and the system type it was served on. */
interface ServedOn {
  readonly tool: ServedTool;
  /** `undefined` for a tool the server adds beside the registry's (background and script runs). */
  readonly definition: ToolDefinition | undefined;
  readonly systemType: SystemType;
}

async function everyServedTool(): Promise<Map<string, ServedOn>> {
  const served = new Map<string, ServedOn>();
  for (const [, set] of SETS) {
    for (const transport of TRANSPORTS) {
      const definitions = new Map(
        registryOf(set, transport, { dataTools: true })
          .getHandlerGroups()
          .flatMap((group) => group.getHandlers())
          .map((entry) => [entry.toolDefinition.name, entry.toolDefinition]),
      );
      for (const systemType of SYSTEM_TYPES) {
        for (const tool of await servedCatalog(set, transport, systemType)) {
          const definition = definitions.get(tool.name);
          if (!served.has(tool.name)) {
            served.set(tool.name, { tool, definition, systemType });
          }
        }
      }
    }
  }
  return served;
}

/** The `action` enum a listed schema (from tools/list, outside the type system) carries, or none. */
function listedActions(schema: unknown): string[] | undefined {
  if (typeof schema !== 'object' || schema === null) return undefined;
  const properties: unknown = Reflect.get(schema, 'properties');
  if (typeof properties !== 'object' || properties === null) return undefined;
  const action: unknown = Reflect.get(properties, 'action');
  if (typeof action !== 'object' || action === null) return undefined;
  const values: unknown = Reflect.get(action, 'enum');
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === 'string')
    : undefined;
}

describe('tools/tool-search.json', () => {
  let served: Map<string, ServedOn>;
  before(async () => {
    served = await everyServedTool();
  });

  it('has an entry for every tool a set serves, and none for a tool no set serves', () => {
    const table = toolSearchTexts();
    const missing = [...served.keys()].filter((name) => !table.has(name));
    const unknown = [...table.keys()].filter((name) => !served.has(name));
    assert.deepStrictEqual({ missing, unknown }, { missing: [], unknown: [] });
  });

  it('gives each tool keywords and one or two semantic sentences', () => {
    const malformed: string[] = [];
    for (const [name, text] of toolSearchTexts()) {
      const keywords = text.keywords.filter(
        (keyword) => typeof keyword === 'string' && keyword.trim() !== '',
      );
      if (keywords.length < 3 || keywords.length !== text.keywords.length) {
        malformed.push(`${name}: keywords`);
      }
      if (new Set(text.keywords).size !== text.keywords.length) {
        malformed.push(`${name}: repeated keyword`);
      }
      const sentences = text.semantic
        .split('. ')
        .flatMap((part) => part.split('? '))
        .flatMap((part) => part.split('! '))
        .filter((part) => part.trim() !== '');
      if (
        text.semantic.trim() === '' ||
        !text.semantic.endsWith('.') ||
        sentences.length > 2
      ) {
        malformed.push(`${name}: semantic`);
      }
    }
    assert.deepStrictEqual(malformed, []);
  });

  it('is what tools/list carries on each tool, under _meta["mcp-abap-adt/search"]', () => {
    assert.equal(TOOL_SEARCH_META_KEY, 'mcp-abap-adt/search');
    const differing: string[] = [];
    for (const [name, { tool, definition, systemType }] of served) {
      // The table's texts for the members the tool offers where it was served.
      const text = toolSearchText(
        name,
        definition?.variants?.[variantOfEnvironment(systemType)].members ??
          definition?.members ??
          // HandlerHelp, which the server adds beside the registry: its
          // members are the actions it lists.
          (name === 'HandlerHelp'
            ? listedActions(tool.inputSchema)
            : undefined),
      );
      if (
        text === undefined ||
        JSON.stringify(tool.search) !==
          JSON.stringify({ keywords: text.keywords, semantic: text.semantic })
      ) {
        differing.push(name);
      }
    }
    assert.deepStrictEqual(differing, []);
  });

  it('ships in the package', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'),
    ) as { files: string[] };
    assert.ok(manifest.files.includes('tools/tool-search.json'));
  });

  // The portable build bundles the bin into a single executable, where no
  // file lies beside the code: the table must travel inside the bundle.
  it('is read through one require of a literal path, which a bundler inlines', () => {
    const source = fs.readFileSync(
      path.join(REPO, 'src/lib/toolSearch/index.ts'),
      'utf8',
    );
    const literal = "require('../../../tools/tool-search.json')";
    assert.equal(source.split(literal).length, 2);
    assert.ok(!source.includes('readFileSync'));
    assert.equal(
      path.resolve(
        REPO,
        'src/lib/toolSearch',
        '../../../tools/tool-search.json',
      ),
      path.join(REPO, 'tools', 'tool-search.json'),
    );
  });
});
