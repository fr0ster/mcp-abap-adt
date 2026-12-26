/**
 * The parts a narrowed `HandlerGet` lists are the ones it serves: for each
 * object type alone, `part` offers what the type's routes answer and the
 * parts that name no object, and its words name no other. Every part and
 * every type there is goes through, so a new one cannot be missed.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { COMPACT_READ } from '@mcp-abap-adt/lib/compact-shared';
import * as z from 'zod';
import { NARROWINGS } from '../../../src/lib/access/narrowing';
import { schemaOn } from '../../../src/lib/handlers/interfaces';
import { hasSourcePart, partsFor } from '../handlers/compactPartRoutes';

const ADDRESSED = ['object_structure', 'node_structure'];
const UNNAMED = ['virtual_folders', 'activation_status', 'activation_results'];

const PART = z.object({
  properties: z.object({
    part: z.object({ enum: z.array(z.string()), description: z.string() }),
  }),
});

/** `part` of HandlerGet on `variant` with `values` and `codes` left. */
function partOf(
  variant: 'onprem' | 'cloud',
  values: readonly string[],
  codes: readonly string[] | undefined,
) {
  const narrowing = NARROWINGS.get('HandlerGet');
  assert.ok(narrowing);
  const { description, inputSchema } = narrowing.definition(
    variant,
    values,
    codes,
    undefined,
    true,
  );
  return PART.parse(
    z.toJSONSchema(
      schemaOn({ name: 'HandlerGet', description, inputSchema }, variant),
      { io: 'input' },
    ),
  ).properties.part;
}

for (const variant of ['onprem', 'cloud'] as const) {
  describe(`the parts a narrowed HandlerGet lists (${variant})`, () => {
    const types = COMPACT_READ[variant];
    const every = partOf(variant, types, undefined).enum;

    it('are, for every type there is, every part some type serves', () => {
      assert.deepEqual(
        new Set(every),
        new Set([
          ...types.flatMap((type) =>
            partsFor(type, hasSourcePart(type), variant),
          ),
          ...ADDRESSED,
          ...UNNAMED,
        ]),
      );
    });

    for (const type of types) {
      it(`${type} alone: the ones it serves, in its words too`, () => {
        const part = partOf(variant, [type], []);
        const served = [
          ...partsFor(type, hasSourcePart(type), variant),
          ...UNNAMED,
        ];
        assert.deepEqual(new Set(part.enum), new Set(served));
        // "a type with no source (PACKAGE)" names the types, not the part.
        const words = part.description
          .toLowerCase()
          .split('no source (')
          .join('');
        for (const each of every) {
          // A part is named as `<part> (` or `<part>:`; `size` opens its sentence.
          const named =
            each === 'size'
              ? words.includes('size returns')
              : words.includes(`${each} (`) || words.includes(`${each}:`);
          assert.equal(named, part.enum.includes(each), each);
        }
      });
    }
  });
}
