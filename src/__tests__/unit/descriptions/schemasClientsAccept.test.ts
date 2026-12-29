/**
 * Every published schema is one the clients accept (bench, 2026-12-17,
 * `20261217-profiles-stdio.md`): Claude Code refused compact
 * `HandlerRead` whole — `Tool 'HandlerRead' has an invalid
 * outputSchema: items value must be ["object","boolean"]` — for a tuple,
 * published as `items: [ {…}, {…} ]` (the draft-07 array form). The words are
 * those of Ajv's meta-schema check under JSON Schema 2020-12, where `items`
 * is one schema (an object or a boolean) and a tuple is `prefixItems`; the
 * refusal is inferred from that message, not read in Claude Code's source.
 * So no schema may carry an array-valued `items`, nor `additionalItems`
 * (its draft-07 companion, no keyword of 2020-12).
 *
 * Walked as a client receives them: `tools/list` of every set — core,
 * core-ro, compact, compact-ro, tiny and their -ro and Streamable HTTP
 * twins — over stdio and Streamable HTTP, on each system type, with
 * structured content on (the output schemas are listed only then, and
 * only by compact: core lists none, owner 2026-12-29), every tool's
 * `inputSchema` and `outputSchema`, every nested schema. Since core lists
 * none, every set's definitions are walked as well: their output schemas
 * as `outputJsonSchema` publishes them, what an embedder's own
 * registration (`HandlerExporter.registerOnServer`) lists.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { outputJsonSchema } from '../../../lib/structuredAnswers';
import { registryOf } from '../../../lib/toolSet';
import { servedDefinition } from '../../../lib/variantToolSet';
import {
  tinyHttpReadOnlyToolSet,
  tinyHttpToolSet,
  tinyReadOnlyToolSet,
  tinyToolSet,
} from '../../helpers/tinySets';
import { SETS, SYSTEM_TYPES, servedCatalog, TRANSPORTS } from './catalog';

/** Every place under `node` a client's validator refuses, by its path. */
export function refusedConstructs(node: unknown, path: string): string[] {
  if (Array.isArray(node))
    return node.flatMap((each, at) => refusedConstructs(each, `${path}/${at}`));
  if (node === null || typeof node !== 'object') return [];
  const found: string[] = [];
  for (const [key, value] of Object.entries(node)) {
    // A property named `items` under `properties` is data, not the keyword.
    const keyword = !path.endsWith('/properties');
    if (keyword && key === 'items' && Array.isArray(value))
      found.push(`${path}/items: an array (a tuple)`);
    if (keyword && key === 'additionalItems')
      found.push(`${path}/additionalItems`);
    found.push(...refusedConstructs(value, `${path}/${key}`));
  }
  return found;
}

const ALL_SETS = [
  ...SETS,
  ['tiny', tinyToolSet],
  ['tiny-ro', tinyReadOnlyToolSet],
  ['tiny-http', tinyHttpToolSet],
  ['tiny-http-ro', tinyHttpReadOnlyToolSet],
] as const;

describe('every published schema is one the clients accept', () => {
  it('the walk finds a tuple', () => {
    assert.deepEqual(
      refusedConstructs(
        {
          properties: {
            items: { type: 'array', items: [{ type: 'integer' }] },
            span: { type: 'array', items: { type: 'integer' } },
          },
        },
        '',
      ),
      ['/properties/items/items: an array (a tuple)'],
    );
  });

  for (const [kind, set] of ALL_SETS) {
    it(`${kind}: no array-valued items and no additionalItems, input or output, on every transport and system type`, async () => {
      const found: string[] = [];
      for (const transport of TRANSPORTS)
        for (const systemType of SYSTEM_TYPES)
          for (const tool of await servedCatalog(
            set,
            transport,
            systemType,
            true,
          )) {
            for (const [which, schema] of [
              ['inputSchema', tool.inputSchema],
              ['outputSchema', tool.outputSchema],
            ] as const)
              for (const place of refusedConstructs(schema, ''))
                found.push(
                  `${transport} ${systemType} ${tool.name} ${which}${place}`,
                );
          }
      assert.deepEqual([...new Set(found)], []);
    });
    // Compact's definitions carry no output schema of their own: what it
    // lists is walked above.
    if (kind.startsWith('compact')) continue;
    it(`${kind}: no array-valued items and no additionalItems in a definition's output schema`, () => {
      const found: string[] = [];
      let walked = 0;
      for (const transport of TRANSPORTS)
        for (const group of registryOf(set, transport, {
          dataTools: true,
        }).getHandlerGroups())
          for (const { toolDefinition } of group.getHandlers())
            for (const variant of ['onprem', 'cloud'] as const) {
              const schema = servedDefinition(
                toolDefinition,
                variant,
              )?.outputSchema;
              if (schema === undefined) continue;
              walked += 1;
              for (const place of refusedConstructs(
                outputJsonSchema(schema),
                '',
              ))
                found.push(
                  `${transport} ${variant} ${toolDefinition.name} outputSchema${place}`,
                );
            }
      assert.ok(walked > 0, `${kind}: no definition has an output schema`);
      assert.deepEqual([...new Set(found)], []);
    });
  }
});
