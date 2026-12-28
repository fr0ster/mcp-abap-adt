/**
 * HandlerRead's `part`: source, metadata or urls — and a refusal when the object has
 * no such part.
 *
 * **Why a part and not a tool.** Compact is one tool per operation, so "which aspect
 * of this object" is an argument of the read, not a twenty-third tool.
 *
 * **And the refusal matters as much as the routing.** Answering the source when
 * `metadata` was asked would be a success that means something else — the failure
 * this surface keeps producing whenever nobody looks. So a missing part throws, and
 * the message names the parts the type does offer, which is what lets a caller
 * correct itself in one step.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import {
  compactMetadataRoutes,
  compactUrlRoutes,
  partsFor,
} from '../handlers/compactPartRoutes';
import { handleHandlerRead } from '../handlers/handleHandlerRead';

// The process declares its system type, as every launcher requires: the
// type argument is checked against the declared variant's projection.
process.env.SAP_SYSTEM_TYPE = 'onprem';

/** The refusal text, out of the answer the tool returns. */
const refusalOf = async (args: Record<string, unknown>) => {
  const answered = (await handleHandlerRead(
    { connection: { getSessionId: () => null }, logger: undefined } as never,
    args as never,
  )) as { isError?: boolean; content?: { text: string }[] };
  return answered.content?.[0]?.text ?? '';
};

const context = {
  connection: { getSessionId: () => null },
  logger: undefined,
} as never;

describe('the parts a compact read can answer', () => {
  it('routes urls only where a service URL exists', () => {
    // One entry, and that is the honest size of it.
    assert.deepStrictEqual(Object.keys(compactUrlRoutes), ['SERVICE_BINDING']);
  });

  it('routes metadata for the types whose documents carry one', () => {
    assert.notEqual(compactMetadataRoutes.CLASS, undefined);
    assert.notEqual(compactMetadataRoutes.SERVICE_BINDING, undefined);
    // A transport's document is GetTransport's read; a test run has no
    // metadata document, and the map saying so is what produces the refusal.
    assert.notEqual(compactMetadataRoutes.TRANSPORT, undefined);
    assert.equal(compactMetadataRoutes.UNIT_TEST, undefined);
  });

  it('lists what a type offers, so a refusal is actionable', () => {
    assert.deepStrictEqual(
      partsFor('SERVICE_BINDING' as never, true, 'onprem'),
      ['source', 'metadata', 'urls'],
    );
    assert.deepStrictEqual(partsFor('CLASS' as never, true, 'onprem'), [
      'source',
      'size',
      'metadata',
      'draft',
      'enhancements',
    ]);
    assert.deepStrictEqual(partsFor('TRANSPORT' as never, true, 'onprem'), [
      'source',
      'metadata',
      'action_log',
    ]);
  });

  it("offers an include's main programs on premise and on the cloud", () => {
    assert.deepStrictEqual(partsFor('INCLUDE', true, 'onprem'), [
      'source',
      'size',
      'metadata',
      'main_programs',
      'draft',
      'enhancements',
    ]);
    assert.deepStrictEqual(partsFor('INCLUDE', true, 'cloud'), [
      'source',
      'size',
      'metadata',
      'main_programs',
      'enhancements',
    ]);
  });

  it('refuses a part the type does not have, naming the ones it does', async () => {
    // A class has a source and a metadata document, and no service URL.
    assert.equal(
      await refusalOf({ object_type: 'CLASS', part: 'urls', object_name: 'X' }),
      'part=urls is not available for object_type=CLASS. It offers: source, metadata, size, enhancements, draft, outline, elements, versions, version_source, version_diff.',
    );
  });

  it('refuses a type with no read at all at the boundary, naming what it reads', async () => {
    // A runtime dump has no read route (`COMPACT_READ_ROUTES`), so it is no
    // member of HandlerRead's object_type: refused before any part is asked.
    assert.equal(
      await refusalOf({ object_type: 'RUNTIME_DUMP', part: 'urls' }),
      'Unsupported read for object_type: RUNTIME_DUMP',
    );
  });

  it('refuses the source of a table type, naming its metadata', async () => {
    assert.equal(
      await refusalOf({
        object_type: 'TABLE_TYPE',
        part: 'source',
        object_name: 'X',
      }),
      'part=source is not available for object_type=TABLE_TYPE. It offers: metadata, draft, versions.',
    );
  });

  it('refuses metadata where there is none', async () => {
    // A transformation has its versions alone, no metadata document.
    assert.match(
      await refusalOf({
        object_type: 'TRANSFORMATION',
        part: 'metadata',
        object_name: 'X',
      }),
      /part=metadata is not available for object_type=TRANSFORMATION\. It offers: versions/,
    );
  });

  it('never silently answers a different part', async () => {
    assert.match(
      await refusalOf({
        object_type: 'CLASS',
        part: 'fields',
        object_name: 'X',
      }),
      /part=fields is not available/,
    );
  });
});

/**
 * The object parts' rules HandlerRead states itself since the object-part
 * route's second parse went (T23b step 3): each in its words, nothing sent.
 */
describe('HandlerRead refuses an object part its own rules refuse', () => {
  it('object_structure of a type with no object part: no read for that type', async () => {
    assert.equal(
      await refusalOf({
        object_type: 'TRANSACTION',
        part: 'object_structure',
        object_adt_type: 'PROG/P',
        object_name: 'X',
      }),
      'Unsupported read for object_type: TRANSACTION',
    );
  });

  it('a blank name among the enhancement hosts names the item', async () => {
    assert.equal(
      await refusalOf({
        part: 'enhancements',
        objects: [
          { object_type: 'CLASS', object_name: 'ZCL_A' },
          { object_type: 'PROGRAM', object_name: '  ' },
        ],
      }),
      'objects[1].object_name is required for enhancements',
    );
  });

  describe('on ABAP cloud', () => {
    before(() => {
      process.env.SAP_SYSTEM_TYPE = 'cloud';
    });
    after(() => {
      process.env.SAP_SYSTEM_TYPE = 'onprem';
    });

    for (const part of ['layout', 'schema']) {
      it(`part ${part} with no object_type: the type is required, as on premise`, async () => {
        assert.equal(
          await refusalOf({ part, object_name: 'X' }),
          'object_type is required',
        );
      });
    }
  });
});
