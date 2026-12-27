/**
 * The parts a narrowed `HandlerRead` lists are the ones it serves: for each
 * object type alone, `part` offers the parts the type answers
 * (`readPartsOn`); its words, the same for every narrowing, name none. Every part and
 * every type there is goes through, so a new one cannot be missed.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as z from 'zod';
import { NARROWINGS } from '../../../src/lib/access/narrowing';
import { READ_TYPES, readPartsOn } from '../../../src/lib/compact/readGroup';
import { schemaOn } from '../../../src/lib/handlers/interfaces';

/** The part that names its object by ADT code, served beside the types. */
const ADDRESSED = ['object_structure'];

const PART = z.object({
  properties: z.object({
    part: z.object({ enum: z.array(z.string()), description: z.string() }),
  }),
});

/** `part` of HandlerRead on `variant` with `values` and `codes` left. */
function partOf(
  variant: 'onprem' | 'cloud',
  values: readonly string[],
  codes: readonly string[] | undefined,
) {
  const narrowing = NARROWINGS.get('HandlerRead');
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
      schemaOn({ name: 'HandlerRead', description, inputSchema }, variant),
      { io: 'input' },
    ),
  ).properties.part;
}

for (const variant of ['onprem', 'cloud'] as const) {
  describe(`the parts a narrowed HandlerRead lists (${variant})`, () => {
    const types = READ_TYPES[variant];
    const every = partOf(variant, types, undefined).enum;

    it('are, for every type there is, every part some type serves', () => {
      assert.deepEqual(
        new Set(every),
        new Set([
          ...types.flatMap((type) => readPartsOn(variant, type)),
          ...ADDRESSED,
        ]),
      );
    });

    for (const type of types) {
      it(`${type} alone: the ones it serves`, () => {
        const part = partOf(variant, [type], []);
        const served = readPartsOn(variant, type);
        assert.deepEqual(new Set(part.enum), new Set(served));
        // The words are the same for every narrowing: they name no part,
        // the enum lists them.
        assert.equal(
          part.description,
          partOf(variant, types, undefined).description,
        );
      });
    }
  });
}
