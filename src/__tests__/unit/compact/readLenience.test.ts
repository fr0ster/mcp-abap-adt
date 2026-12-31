/**
 * Arguments of HandlerRead that change nothing in what is read are taken, not
 * refused: the holder of an include, and a detail beside a read that has one
 * answer. The request and the answer are those of the call without them.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ToolArgs } from '../../../lib/handlers/interfaces';
import { declareSystemKind } from '../../../lib/systemKind';
import { recordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import { versionFeedOf } from '../../helpers/versionFeed';

/** What one HandlerRead call sent and answered, over a connection answering an include's one version, every other read alike. */
async function read(args: ToolArgs) {
  const entry = servedEntries('onprem').get('HandlerRead');
  assert.ok(entry !== undefined);
  const connection = recordingConnection(
    Array.from({ length: 6 }, () => ({ url }: { url: string }) => ({
      data: url.endsWith('/versions')
        ? versionFeedOf(url, ['00001'])
        : 'REPORT zinc.',
    })),
  );
  declareSystemKind(connection, 'onprem');
  const answer = await entry.call({ connection }, args);
  return {
    failed: answer.isError === true,
    text: answer.content?.[0]?.text ?? '',
    structured: answer.structuredContent,
    sent: connection.requests.map((each) => `${each.method} ${each.url}`),
  };
}

const INCLUDE = { object_type: 'INCLUDE', object_name: 'ZINC' };

describe("HandlerRead: an include's holder", () => {
  for (const [name, args] of [
    ['source', INCLUDE],
    ['a range', { ...INCLUDE, start_line: 1, end_line: 1 }],
    ['size', { ...INCLUDE, part: 'size' }],
    ['metadata', { ...INCLUDE, part: 'metadata' }],
    ['versions', { ...INCLUDE, part: 'versions' }],
    ['version_source', { ...INCLUDE, part: 'version_source', version_id: '1' }],
  ] as const) {
    it(`${name}: the same requests and answer with parent_name as without`, async () => {
      const alone = await read(args);
      const held = await read({ ...args, parent_name: 'ZGROUP' });
      assert.ok(alone.sent.length > 0, alone.text);
      assert.deepEqual(held, alone);
    });
  }

  it('part enhancements keeps reading it as the main program', async () => {
    const held = await read({
      ...INCLUDE,
      part: 'enhancements',
      parent_name: 'ZMAIN',
    });
    assert.ok(
      held.sent.some((each) => each.toLowerCase().includes('zmain')),
      held.sent.join('\n'),
    );
  });
});

describe('HandlerRead: detail beside a read that has one answer', () => {
  for (const [name, args] of [
    [
      'the source of an enhancement implementation',
      { object_type: 'ENHANCEMENT_IMPLEMENTATION', object_name: 'ZENH' },
    ],
    [
      'version_source',
      {
        ...INCLUDE,
        part: 'version_source',
        version_id: '1',
      },
    ],
    [
      'version_diff',
      {
        ...INCLUDE,
        part: 'version_diff',
        version_id_from: '1',
        version_id_to: '1',
      },
    ],
  ] as const) {
    it(`${name}: medium and full answer what terse answers, naming no level of their own`, async () => {
      const plain = await read(args);
      assert.equal(plain.failed, false, plain.text);
      assert.ok(plain.sent.length > 0);
      for (const detail of ['terse', 'medium', 'full']) {
        const asked = await read({ ...args, detail });
        assert.deepEqual(asked, plain, detail);
        const said = JSON.stringify([asked.text, asked.structured]);
        assert.ok(!said.includes('"medium"') && !said.includes('"full"'), said);
      }
    });

    it(`${name}: raw is refused, nothing sent`, async () => {
      // Refused by the schema: the call reaches no connection.
      await assert.rejects(read({ ...args, detail: 'raw' }), /no raw answer/);
    });
  }
});
