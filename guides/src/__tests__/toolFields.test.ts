/**
 * `toolFields` answers what a listed tool's schema has and offers without
 * writing the schema out: the same as reading its JSON, for every field of
 * every tool of every set, on each system kind.
 *
 * Runs in the unit suite; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toolFields } from '@mcp-abap-adt/lib/embeddable';
import { enumOf, hasProperty } from './sourcePages';
import { TOOL_SETS, viewOf } from './views';

describe('toolFields', () => {
  for (const [name, set] of Object.entries(TOOL_SETS)) {
    it(`reads ${name}'s tools as their JSON schemas do`, async () => {
      let fields = 0;
      let offering = 0;
      for (const systemType of ['onprem', 'cloud', 'legacy'] as const) {
        const view = await viewOf(set, { systemType });
        const tools = new Set([
          ...view.modelTools.values(),
          ...view.scriptTools.values(),
        ]);
        for (const tool of tools) {
          const read = toolFields(tool);
          const schema = tool.inputSchema;
          assert.ok(typeof schema === 'object' && schema !== null);
          const properties =
            'properties' in schema ? (schema.properties ?? {}) : {};
          for (const field of [...Object.keys(properties), 'no_such_field']) {
            const where = `${systemType} ${tool.name}.${field}`;
            assert.equal(read.has(field), hasProperty(schema, field), where);
            const values = enumOf(schema, field);
            assert.deepEqual([...read.values(field)], values, where);
            fields += 1;
            if (values.length > 0) offering += 1;
          }
        }
      }
      assert.ok(fields > 0 && offering > 0);
    });
  }
});
