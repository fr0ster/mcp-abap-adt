/**
 * `HandlerFeed` `view` reads one entry of a feed by what its list row
 * gives: a Gateway error by its `detailUri` (the measured gap: `HandlerDumpView`
 * refused a link holding `/`) or by its opid and detail_kind, a dump by its
 * dump_id or URI. One request a call; a refusal sends none. The arguments
 * of one action are refused on the other, by name.
 *
 * Real adt-clients code runs over the batch proof's counting connection.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defineTool, type HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  type Answer,
  countingConnection,
} from '../../../src/__tests__/helpers/batchHarness';
import {
  handleHandlerFeed,
  TOOL_DEFINITION,
} from '../handlers/handleHandlerFeed';

const silent = { debug() {}, info() {}, warn() {}, error() {} };

type Run = { sent: string[]; answer: Answer };

async function runWith(
  args: Record<string, unknown>,
  body?: string,
): Promise<Run> {
  const counting = countingConnection('document', body);
  const context = {
    connection: counting.connection,
    logger: silent,
  } as unknown as HandlerContext;
  // Through its entry: the schema is the one check of a call, and its
  // refusal is thrown, as an MCP server answers it.
  const answer = await Promise.resolve(
    defineTool(TOOL_DEFINITION, handleHandlerFeed).call(
      context,
      structuredClone(args),
    ) as Promise<Answer>,
  ).catch(
    (thrown: unknown): Answer => ({
      isError: true,
      content: [{ text: String(thrown) }],
    }),
  );
  return { sent: counting.sent, answer };
}

const textOf = (answer: Answer) => answer.content?.[0]?.text ?? '';

/** A Gateway error's own document, answered raw: as ADT sent it. */
const GATEWAY_ERROR_HTML = '<html><body>GATEWAY_DETAIL_MARKER</body></html>';

const GATEWAY_LINK = '/sap/bc/adt/gw/errorlog/Backend%20Error/OPID1';

describe('HandlerFeed view reads one entry by its link', () => {
  it('reads a Gateway error by its detailUri: one GET of that document', async () => {
    const { sent, answer } = await runWith(
      { action: 'view', link: GATEWAY_LINK, detail: 'raw' },
      GATEWAY_ERROR_HTML,
    );
    assert.equal(sent.length, 1, sent.join('\n'));
    assert.ok(sent[0]?.startsWith('GET '), sent[0]);
    assert.ok(sent[0]?.includes(GATEWAY_LINK), sent[0]);
    assert.notEqual(answer.isError, true, textOf(answer));
    assert.equal(textOf(answer), GATEWAY_ERROR_HTML);
  });

  it('reads a Gateway error by the opid and detail_kind of its terse row', async () => {
    const { sent, answer } = await runWith(
      {
        action: 'view',
        opid: 'OPID1',
        detail_kind: 'Backend Error',
        detail: 'raw',
      },
      GATEWAY_ERROR_HTML,
    );
    assert.equal(sent.length, 1, sent.join('\n'));
    assert.ok(sent[0]?.includes(GATEWAY_LINK), sent[0]);
    assert.notEqual(answer.isError, true, textOf(answer));
  });

  it('reads a dump by its dump_id, and by its URI', async () => {
    for (const link of ['DUMP1', '/sap/bc/adt/vit/runtime/dumps/DUMP1']) {
      const { sent } = await runWith({ action: 'view', link });
      assert.equal(sent.length, 1, sent.join('\n'));
      assert.ok(sent[0]?.includes('/sap/bc/adt/runtime/dump/DUMP1'), sent[0]);
    }
  });

  it("reads a dump's formatted view with dump_view formatted", async () => {
    const { sent } = await runWith(
      { action: 'view', link: 'DUMP1', dump_view: 'formatted' },
      'text',
    );
    // The formatted text, then the default view for its summary: the text
    // itself is left out unless dump_sections names some.
    assert.equal(sent.length, 2);
    assert.ok(sent[0]?.includes('/sap/bc/adt/runtime/dump/DUMP1/formatted'));
  });

  it('reads the sections dump_sections names: the formatted text alone', async () => {
    const { sent } = await runWith(
      {
        action: 'view',
        link: 'DUMP1',
        dump_view: 'formatted',
        dump_sections: 'all',
      },
      'text',
    );
    assert.equal(sent.length, 1);
    assert.ok(sent[0]?.includes('/sap/bc/adt/runtime/dump/DUMP1/formatted'));
  });

  it('refuses dump_sections without dump_view formatted, before any request', async () => {
    const { sent, answer } = await runWith({
      action: 'view',
      link: 'DUMP1',
      dump_sections: [0],
    });
    assert.deepStrictEqual(sent, []);
    assert.equal(answer.isError, true);
  });

  it('refuses a Gateway link of another host, before any request', async () => {
    const { sent, answer } = await runWith({
      action: 'view',
      link: `https://other.example${GATEWAY_LINK}`,
    });
    assert.deepStrictEqual(sent, []);
    assert.equal(answer.isError, true);
  });

  it("refuses a system message's id, naming where its text is", async () => {
    const { sent, answer } = await runWith({
      action: 'view',
      link: 'uuid:0123456789',
    });
    assert.deepStrictEqual(sent, []);
    assert.equal(answer.isError, true);
    assert.ok(textOf(answer).includes('system_messages'), textOf(answer));
  });

  for (const [args, named] of [
    [{ action: 'view' }, 'link is required'],
    [{ action: 'view', opid: 'OPID1' }, 'detail_kind is required with opid'],
    [
      { action: 'view', link: GATEWAY_LINK, opid: 'OPID1' },
      'give link, or opid with detail_kind',
    ],
    [
      { action: 'view', link: 'DUMP1', feed_type: 'dumps' },
      'feed_type is not an argument of action view',
    ],
    [
      { action: 'list', link: 'DUMP1' },
      'link is not an argument of action list',
    ],
    [{}, 'action'],
  ] as const) {
    it(`refuses ${JSON.stringify(args)} before any request`, async () => {
      const { sent, answer } = await runWith(args);
      assert.deepStrictEqual(sent, []);
      assert.equal(answer.isError, true);
      assert.ok(textOf(answer).includes(named), textOf(answer));
    });
  }
});
