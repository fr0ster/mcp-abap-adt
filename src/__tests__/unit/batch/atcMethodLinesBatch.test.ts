/**
 * #496 in batch mode: a class method finding gets its class source `line`
 * in a batch as in a direct call — the class's object structure read follows
 * the findings in a later envelope of the batch end (the call's own chain).
 *
 * Two methods of one class may have a finding at the same line within the
 * method, and one method may have two equal findings: each finding is
 * placed by its own method, before any position is computed, and none is
 * merged or lost. ZCL_EXAMPLE: EXAMPLE_METHOD's `METHOD` at line 172,
 * ZIF_X~RUN's at 200; four findings, all at `start=5`: EXAMPLE_METHOD,
 * ZIF_X~RUN, then EXAMPLE_METHOD twice with the same check — lines 176, 204,
 * 176, 176.
 *
 * `HandlerTest` `atc_findings` with adt-clients' own ATC client; every
 * built connection is a fake that answers envelopes part by part
 * (`batchStand`).
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';
import * as connectionFactory from '../../../lib/connectionFactory';
import type { InnerRequest, PartAnswer } from '../../helpers/batchEnvelope';
import { batchStand, payloadOf, type Stand } from '../../helpers/batchStand';

beforeEach(() => {
  mock.method(connectionFactory, 'createAbapConnection', () => undefined);
});

process.env.SAP_SYSTEM_TYPE = 'onprem';

const SOURCE = '/sap/bc/adt/oo/classes/zcl_example/source/main';
const at = (method: string, title: string) =>
  `<atcfinding:finding atcfinding:priority="2" atcfinding:checkTitle="${title}" atcfinding:messageTitle="M ${title}" atcfinding:location="${SOURCE}#type=CLAS%2FOM;name=${method};start=5"/>`;

const WORKLIST = `<atcworklist:worklist><atcworklist:objects><atcobject:object adtcore:name="ZCL_EXAMPLE" adtcore:type="CLAS"><atcobject:findings>${[
  at('EXAMPLE_METHOD', 'A'),
  at('ZIF_X~RUN', 'A'),
  at('EXAMPLE_METHOD', 'B'),
  at('EXAMPLE_METHOD', 'B'),
].join(
  '',
)}</atcobject:findings></atcobject:object></atcworklist:objects></atcworklist:worklist>`;

const STRUCTURE =
  '<abapsource:objectStructureElement xml:base="/sap/bc/adt/oo/classes/zcl_example/objectstructure" adtcore:name="ZCL_EXAMPLE" adtcore:type="CLAS/OC" xmlns:adtcore="http://www.sap.com/adt/core" xmlns:abapsource="http://www.sap.com/adt/abapsource" xmlns:atom="http://www.w3.org/2005/Atom">' +
  '<atom:link rel="http://www.sap.com/adt/relations/source/implementationBlock" href="./source/main#start=160,0;end=210,8"/>' +
  '<abapsource:objectStructureElement adtcore:type="CLAS/OM" adtcore:name="EXAMPLE_METHOD" clif_name="ZCL_EXAMPLE">' +
  '<atom:link rel="http://www.sap.com/adt/relations/source/implementationBlock" href="./source/main#start=172,2;end=180,11"/>' +
  '</abapsource:objectStructureElement>' +
  '<abapsource:objectStructureElement adtcore:type="CLAS/OM" adtcore:name="ZIF_X~RUN" clif_name="ZCL_EXAMPLE">' +
  '<atom:link rel="http://www.sap.com/adt/relations/source/implementationBlock" href="./source/main#start=200,2;end=208,11"/>' +
  '</abapsource:objectStructureElement>' +
  '</abapsource:objectStructureElement>';

/** SAP: the worklist, the class's object structure. */
function sap(inner: InnerRequest): PartAnswer {
  const path = inner.url.split('?')[0] ?? '';
  if (path.endsWith('/objectstructure')) {
    return {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/xml' },
      body: STRUCTURE,
    };
  }
  if (path.includes('/atc/worklists/')) {
    return {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/xml' },
      body: WORKLIST,
    };
  }
  return { status: 404, statusText: 'Not Found', body: '' };
}

/** What each finding says of where it is: method, its line, the class line. */
const EXPECTED = [
  { method: 'EXAMPLE_METHOD', method_line: 5, line: 176, check: 'A' },
  { method: 'ZIF_X~RUN', method_line: 5, line: 204, check: 'A' },
  { method: 'EXAMPLE_METHOD', method_line: 5, line: 176, check: 'B' },
  { method: 'EXAMPLE_METHOD', method_line: 5, line: 176, check: 'B' },
];

type Finding = {
  method?: string;
  method_line?: number;
  line?: number;
  check?: string;
  line_note?: string;
};

/** The findings of a full answer, by what EXPECTED compares. */
function placedOf(answer: unknown) {
  const findings = (payloadOf(answer as never).findings ?? []) as Finding[];
  return findings.map((f) => ({
    method: f.method,
    method_line: f.method_line,
    line: f.line,
    check: f.check,
  }));
}

/**
 * The rows of a terse answer: the header names the columns; each row's
 * method, method_line and line, as text.
 */
function terseRowsOf(answer: unknown) {
  const text = (answer as { content: Array<{ text: string }> }).content[0]
    ?.text;
  assert.ok(text !== undefined);
  const lines = text.split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const [header, ...rows] = lines;
  assert.ok(header !== undefined);
  const columns = header.split('\t');
  const column = (row: string, name: string) =>
    row.split('\t')[columns.indexOf(name)];
  return rows.map((row) => ({
    method: column(row, 'method'),
    method_line: column(row, 'method_line'),
    line: column(row, 'line'),
  }));
}

const TERSE = EXPECTED.map(({ method, method_line, line }) => ({
  method,
  method_line: String(method_line),
  line: String(line),
}));

const CALL = { action: 'atc_findings', worklist_id: 'WL1' };

async function inBatch(s: Stand, detail: 'full' | 'terse') {
  await s.call('HandlerBatch', { action: 'begin' });
  assert.deepStrictEqual(await s.call('HandlerTest', { ...CALL, detail }), {
    content: [],
  });
  const summary = payloadOf(await s.call('HandlerBatch', { action: 'end' }));
  const [entry] = await s.answers([1]);
  return { summary, entry };
}

describe('#496 in batch mode: each finding placed by its own method, none merged', () => {
  for (const detail of ['full', 'terse'] as const) {
    it(`directly, at ${detail}: four findings, each its own method, method_line and class line`, async () => {
      const s = await batchStand({
        tools: ['HandlerTest'],
        part: sap,
        freshConnections: true,
      });
      const answer = await s.call('HandlerTest', { ...CALL, detail });
      if (detail === 'full') assert.deepStrictEqual(placedOf(answer), EXPECTED);
      else assert.deepStrictEqual(terseRowsOf(answer), TERSE);
      await s.close();
    });

    it(`in a batch, at ${detail}: the same four, the structure read in a later envelope`, async () => {
      const s = await batchStand({
        tools: ['HandlerTest'],
        part: sap,
        freshConnections: true,
      });
      const { summary, entry } = await inBatch(s, detail);
      assert.deepStrictEqual(summary, { recorded: 1, sent: 2, received: 2 });
      assert.deepStrictEqual(
        s.built.flatMap((b) => b.envelopes.map((e) => e.parts.length)),
        [1, 1],
      );
      if (detail === 'full') {
        assert.deepStrictEqual(placedOf(entry), EXPECTED);
        assert.doesNotMatch(JSON.stringify(entry), /line_note/);
      } else assert.deepStrictEqual(terseRowsOf(entry), TERSE);
      await s.close();
    });
  }
});
