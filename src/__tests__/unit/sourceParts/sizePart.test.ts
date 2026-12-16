/**
 * `part: "size"` on every source read (spec §5.2, §5.8 "Size"): the size of
 * exactly the source the whole read answers, from the same one GET — the
 * same requests as the whole read — its ADT address, the version, bytes,
 * lines, source_hash and the `etag` SAP sent (absent when it sent none), and
 * no text. A range with it is `range_with_size` before any request; a stated
 * legacy system is refused before any request.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { HandlerEntry } from '../../../lib/handlers/interfaces';
import { sourceHash } from '../../../lib/sourceParts/sourceHash';
import { declareSystemKind } from '../../../lib/systemKind';
import { type PinnedRequest, recordCase } from '../../helpers/pinCases';
import { recordingConnection } from '../../helpers/recordingConnection';
import { servedEntries } from '../../helpers/servedEntries';
import { SIZED_READS, SIZED_SOURCE, type SizedRead } from './sizedReads';

/** A whole read of `read` (no `part`) on `variant`: its answer and its requests. */
async function wholeRead(
  read: SizedRead,
  variant: 'onprem' | 'cloud' = 'onprem',
): Promise<{
  isError: boolean;
  text: string;
  requests: readonly PinnedRequest[];
}> {
  const recorded = await recordCase({
    tool: read.tool,
    variant,
    stand: 'recording',
    args: read.args,
    answers: [...(read.before ?? []), { status: 200, data: SIZED_SOURCE }],
    expected: 'none',
  });
  if (recorded.thrown !== undefined) throw recorded.thrown;
  const answer = recorded.answer;
  assert.ok(answer !== undefined);
  return JSON.parse(
    JSON.stringify({
      isError: answer.isError,
      text: answer.content.map((part) => part.text).join('\n'),
      requests: recorded.requests,
    }),
  );
}

/** The tool's own name fields, as its whole read answers them. */
function fieldsOf(whole: { text: string }): Record<string, unknown> {
  try {
    const answered = JSON.parse(whole.text);
    const {
      success: _s,
      version: _v,
      part: _p,
      source: _src,
      ...rest
    } = answered;
    return rest;
  } catch {
    // GetInclude answers its source as text: its one name field.
    return { include_name: 'ZSP_INCL' };
  }
}

async function sizeOf(
  read: SizedRead,
  source: string,
  headers: Record<string, string>,
  args: Record<string, unknown> = {},
) {
  const recorded = await recordCase({
    tool: read.tool,
    variant: 'onprem',
    stand: 'recording',
    args: { ...read.args, part: 'size', ...args },
    answers: [...(read.before ?? []), { status: 200, data: source, headers }],
    expected: 'none',
  });
  if (recorded.thrown !== undefined) throw recorded.thrown;
  const answer = recorded.answer;
  assert.ok(answer !== undefined);
  return {
    isError: answer.isError,
    payload: JSON.parse(answer.content?.[0]?.text ?? ''),
    requests: JSON.parse(JSON.stringify(recorded.requests)),
  };
}

describe('part "size" on every source read', () => {
  for (const read of SIZED_READS) {
    it(`${read.tool}: the whole read's requests, the size, the etag, no text`, async () => {
      const whole = await wholeRead(read);
      const sized = await sizeOf(read, SIZED_SOURCE, { etag: '"e-1"' });
      assert.equal(sized.isError, false);
      assert.deepStrictEqual(sized.payload, {
        success: true,
        ...fieldsOf(whole),
        version: 'active',
        part: 'size',
        source: read.address,
        // SIZED_SOURCE's CRLF answered as LF by the whole read: 20 bytes.
        bytes: 20,
        lines: 2,
        source_hash: sourceHash(SIZED_SOURCE),
        etag: '"e-1"',
      });
      assert.deepStrictEqual(sized.requests, whole.requests);
      const sent = sized.requests.at(-1)?.url ?? '';
      assert.equal(sent.split('?')[0], read.address);
    });
  }

  const program = SIZED_READS.find((read) => read.tool === 'GetProgram');
  assert.ok(program !== undefined);

  for (const [name, text, bytes, lines] of [
    ['empty', '', 0, 0],
    ['no final line feed', 'A.\nB.', 5, 2],
    ['a final line feed', 'A.\nB.\n', 6, 2],
    // bytes: of the text a whole read answers, with LF line ends.
    ['CRLF', 'A.\r\nB.\r\n', 6, 2],
    ['mixed line ends', 'A.\r\nB.\nC.', 8, 3],
    ['non-ASCII: UTF-8 bytes', 'WRITE ä.\n', 10, 1],
  ] as const) {
    it(`${name}: bytes ${bytes}, lines ${lines}`, async () => {
      const sized = await sizeOf(program, text, {});
      assert.equal(sized.payload.bytes, bytes);
      assert.equal(sized.payload.lines, lines);
      assert.equal(sized.payload.source_hash, sourceHash(text));
      assert.equal('etag' in sized.payload, false, 'SAP sent no etag');
    });
  }

  it('the etag read in any case of its header name', async () => {
    const sized = await sizeOf(program, 'A.', { ETag: 'W/"x"' });
    assert.equal(sized.payload.etag, 'W/"x"');
  });

  for (const read of SIZED_READS) {
    it(`${read.tool}: a range with the size is range_with_size, nothing sent`, async () => {
      const recorded = await recordCase({
        tool: read.tool,
        variant: 'onprem',
        stand: 'recording',
        args: { ...read.args, part: 'size', start_line: 1 },
        answers: [],
        expected: 'none',
      });
      assert.equal(recorded.answer?.isError, true);
      const payload = JSON.parse(recorded.answer?.content[0]?.text ?? '');
      assert.equal(payload.code, 'range_with_size');
      assert.deepStrictEqual(recorded.requests, []);
    });
  }

  it('a stated legacy system: refused, nothing sent', async () => {
    const entries: ReadonlyMap<string, HandlerEntry> = servedEntries('onprem');
    for (const read of SIZED_READS) {
      const entry = entries.get(read.tool);
      assert.ok(entry !== undefined, read.tool);
      const connection = recordingConnection();
      declareSystemKind(connection, 'onprem');
      const answer = await entry.call(
        { connection, systemType: 'legacy' },
        { ...read.args, part: 'size' },
      );
      assert.equal(answer.isError, true, read.tool);
      assert.equal(
        JSON.parse(answer.content?.[0]?.text ?? '').code,
        'not_served_on_legacy',
      );
      assert.deepStrictEqual(connection.requests, [], read.tool);
    }
  });
});

describe('the whole read beside it: the source, whole', () => {
  for (const read of SIZED_READS) {
    for (const variant of ['onprem', 'cloud'] as const) {
      it(`${read.tool} on ${variant}: success, part source, the active version, the source as SAP sent it with LF line ends`, async () => {
        const whole = await wholeRead(read, variant);
        assert.equal(whole.isError, false);
        // The size counts SAP's text; the read answers it with LF line ends.
        const answered = SIZED_SOURCE.split('\r\n').join('\n');
        const { success, part, version, source } = JSON.parse(whole.text);
        assert.deepStrictEqual(
          { success, part, version, source },
          {
            success: true,
            part: 'source',
            // GetInclude names the version only when the call gave one.
            version: read.tool === 'GetInclude' ? undefined : 'active',
            source: answered,
          },
        );
      });
    }
  }
});
