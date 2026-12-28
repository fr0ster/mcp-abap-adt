/**
 * Runtime guard (issue #123): every argument HandlerWrite's description
 * advertises as `TYPE(arg*)` is a property of its schema — a description
 * never names an argument the SDK would strip.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { format } from 'node:util';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import { listedJson } from '../helpers/listedJson';

/**
 * HandlerWrite's create, update and delete call compact's own one-request
 * targets (`handleCreateOnly`, `handleUpdateUnderLock`, `handleDeleteOnly`),
 * not the full `Create<Type>` / `Update<Type>` / `Delete<Type>`, so their
 * required arguments are not those tools' — `createSingleCall.test.ts`,
 * `updateSingleCall.test.ts` and `deleteSingleCall.test.ts`
 * (`compact-modify/src/__tests__/`) pin what they take. What stays here:
 * every argument the description advertises is in HandlerWrite's schema, the
 * one the client sees.
 */

/**
 * Guard (Task 2): every arg advertised in the facade TOOL_DEFINITION.description
 * as `TYPE(arg*)` must be a property of the matching compact schema.
 * Catches stale description text that references args the schema doesn't expose.
 */
function parseDescriptionArgs(
  description: string,
): Array<[type: string, arg: string]> {
  const pairs: Array<[string, string]> = [];
  const matches = [...description.matchAll(/([A-Z_]+)\(([^)]*)\)/g)];
  for (const m of matches) {
    const type = m[1];
    for (const part of m[2].split(',')) {
      const token = part.trim();
      if (/^[a-z_]+\*$/.test(token)) {
        pairs.push([type, token.slice(0, -1)]);
      }
    }
  }
  return pairs;
}

/**
 * The facade's own tool definitions, taken from the package that owns them.
 *
 * `HandlerCreate`, `HandlerUpdate` and `HandlerDelete` live in
 * `@mcp-abap-adt/compact-modify` now. The entries builder is their public shape, so
 * the definitions are looked up by name from it rather than imported file by file —
 * a test in this repository may reach a sibling package's source; the PUBLISHED
 * `lib` does not, and must not.
 */
const facadeDefinition = (name: string) => {
  const entry = compactModifyEntries().find(
    (candidate) => candidate.toolDefinition.name === name,
  );
  if (!entry) throw new Error(`the compact facade has no ${name}`);
  return entry.toolDefinition;
};

const FACADE = {
  create: facadeDefinition('HandlerWrite'),
  update: facadeDefinition('HandlerWrite'),
  delete: facadeDefinition('HandlerWrite'),
} as const;

for (const op of ['create', 'update', 'delete'] as const) {
  describe(`compact ${op} facade description only advertises schema-backed args`, () => {
    const props = Object.keys(
      listedJson(FACADE[op].inputSchema).properties ?? {},
    );
    const advertised = parseDescriptionArgs(FACADE[op].description);
    for (const [_type, arg] of advertised) {
      it(format('%s(%s*) is backed by schema', _type, arg), () => {
        assert.ok(props.includes(arg));
      });
    }
  });
}
