/**
 * ReadResource answers a part of a resource when asked for one (bench,
 * 2026-12-25: whole facts tables and excerpt texts were read back for a few
 * of their rows): `outline: true` its parts and their sizes instead of the
 * text; `path` a JSON member; `where` a list's items whose field matches;
 * `from` / `to` a range of items, or of a text resource's lines. Without any
 * of them the read answers the whole text exactly as before. A part says
 * first what it holds (`selected`), and a selection the resource cannot
 * answer is an error that says why.
 *
 * Runs in `npm test`; a temporary directory, a recording connection,
 * nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { standaloneResourceStore } from '../../../../server-runtime/src/resourceStore';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { closeInstance } from '../../../lib/instanceClose';
import type { ReadResourceRecord } from '../../../lib/resources/port';
import { selectPart } from '../../../lib/resources/selection';
import { LiveSessionKeys } from '../../../lib/state/sessionKeys';
import { fullToolSet, registryOf } from '../../../lib/toolSet';
import { recordingConnection } from '../../helpers/recordingConnection';
import { TestMcpServer } from '../../helpers/TestMcpServer';
import { clientOf } from '../backgroundRuns/harness';
import { stand } from '../scriptRuns/runHarness';

afterEach(resetProcessLatchForTests);

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'mcp-test-resource-parts-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A facts table as a library script stores it: a corpus, its columns' words, its rows. */
const TABLE = {
  corpus: 'PROG one and what it reaches',
  columns: 'object, unit, line, code, class, number',
  rows: [
    { unit: 'form CHECK_A', line: 10, class: 'AA', number: '001' },
    { unit: 'form CHECK_B', line: 20, class: 'BB', number: '002' },
    { unit: 'form OTHER', line: 30, class: 'AA', number: '003' },
    { unit: 'event START-OF-SELECTION', line: 40, class: 'CC', number: '004' },
  ],
};

/** An excerpt text as a library script stores it: a heading per unit, its lines. */
const EXCERPTS = [
  '# PROG one / form CHECK_A',
  'ONE:10 AUTHORITY-CHECK OBJECT x.',
  '# FUGR two / form OTHER',
  'TWO:5 WRITE x.',
  'TWO:6 WRITE y.',
].join('\n');

function record(text: string, mime_type: string): ReadResourceRecord {
  return {
    uri: 'mcp-abap://resource/00000000000000000000000000000001',
    kind: 'transfer',
    scope: 'session',
    mime_type,
    bytes: Buffer.byteLength(text, 'utf8'),
    text,
  };
}

const table = record(JSON.stringify(TABLE), 'application/json');
const text = record(EXCERPTS, 'text/plain');

describe('selectPart', () => {
  it('outline of a JSON resource: each member with its type, bytes, items and fields', () => {
    const part = selectPart(table, { outline: true });
    assert.ok('outline' in part);
    assert.equal(part.outline.type, 'object');
    assert.deepEqual(part.outline.members, [
      {
        key: 'corpus',
        type: 'string',
        bytes: Buffer.byteLength(JSON.stringify(TABLE.corpus)),
      },
      {
        key: 'columns',
        type: 'string',
        bytes: Buffer.byteLength(JSON.stringify(TABLE.columns)),
      },
      {
        key: 'rows',
        type: 'array',
        bytes: Buffer.byteLength(JSON.stringify(TABLE.rows)),
        items: 4,
        fields: ['unit', 'line', 'class', 'number'],
      },
    ]);
  });

  it("outline of a text resource: its lines and its '# ' headings with their numbers", () => {
    const part = selectPart(text, { outline: true });
    assert.ok('outline' in part);
    assert.deepEqual(part.outline, {
      type: 'text',
      bytes: Buffer.byteLength(EXCERPTS),
      lines: 5,
      headings: [
        { line: 1, to: 2, lines: 2, text: '# PROG one / form CHECK_A' },
        { line: 3, to: 5, lines: 3, text: '# FUGR two / form OTHER' },
      ],
    });
  });

  it('path answers the member as a value, its bytes stated', () => {
    const part = selectPart(table, { path: ['rows', '1'] });
    assert.ok('json' in part);
    assert.deepEqual(part.json, TABLE.rows[1]);
    assert.deepEqual(part.selected, {
      path: ['rows', '1'],
      bytes: Buffer.byteLength(JSON.stringify(TABLE.rows[1])),
    });
  });

  it('where equals keeps the matching items; selected says of how many', () => {
    const part = selectPart(table, {
      path: ['rows'],
      where: { field: 'class', equals: ['AA'] },
    });
    assert.ok('json' in part);
    const kept = [TABLE.rows[0], TABLE.rows[2]];
    assert.deepEqual(part.json, kept);
    assert.deepEqual(part.selected, {
      path: ['rows'],
      items: 4,
      where: { field: 'class', equals: ['AA'] },
      matched: 2,
      from: 1,
      to: 2,
      answered: 2,
      bytes: Buffer.byteLength(JSON.stringify(kept)),
    });
  });

  it('where contains matches text, case ignored; from and to range over what matched', () => {
    const part = selectPart(table, {
      path: ['rows'],
      where: { field: 'unit', contains: 'check' },
      from: 2,
      to: 5,
    });
    assert.ok('json' in part);
    assert.deepEqual(part.json, [TABLE.rows[1]]);
    assert.equal(part.selected.matched, 2);
    assert.equal(part.selected.from, 2);
    assert.equal(part.selected.to, 2);
    assert.equal(part.selected.answered, 1);
  });

  it('a range past the end answers nothing and says so', () => {
    const part = selectPart(table, { path: ['rows'], from: 9 });
    assert.ok('json' in part);
    assert.deepEqual(part.json, []);
    assert.deepEqual(part.selected, {
      path: ['rows'],
      items: 4,
      answered: 0,
      bytes: 2,
    });
  });

  it("from and to of a text resource answer its lines, the text's line count stated", () => {
    const part = selectPart(text, { from: 3, to: 4 });
    assert.ok('text' in part);
    assert.equal(part.text, '# FUGR two / form OTHER\nTWO:5 WRITE x.');
    assert.deepEqual(part.selected, {
      lines: 5,
      from: 3,
      to: 4,
      answered: 2,
    });
  });

  it('refuses, saying why: a path not in the resource, where on what is no list, path on a text, outline with a part, to before from', () => {
    const refusals = [
      selectPart(table, { path: ['missing'] }),
      selectPart(table, { path: ['rows', '9'] }),
      selectPart(table, {
        path: ['corpus'],
        where: { field: 'x', contains: 'y' },
      }),
      selectPart(text, { path: ['rows'] }),
      selectPart(table, { outline: true, path: ['rows'] }),
      selectPart(table, { path: ['rows'], from: 3, to: 2 }),
    ];
    const words = refusals.map((part) =>
      'refused' in part ? part.refused : '',
    );
    assert.match(words[0] ?? '', /no member at path \["missing"\]/);
    assert.match(words[1] ?? '', /no member at path \["rows","9"\]/);
    assert.match(words[2] ?? '', /is string/);
    assert.match(
      words[3] ?? '',
      /text\/plain text: from and to take its lines/,
    );
    assert.match(words[4] ?? '', /outline is read alone/);
    assert.match(words[5] ?? '', /to \(2\) is before from \(3\)/);
  });

  it('where on a field no item carries is refused, naming the fields the items carry', () => {
    const part = selectPart(table, {
      path: ['rows'],
      where: { field: 'clas', equals: ['AA'] },
    });
    assert.ok('refused' in part);
    assert.equal(
      part.refused,
      'no item of the list carries the field "clas"; its items carry ["unit","line","class","number"]',
    );
  });

  it('where over a list holding what is not an object is refused, naming the item', () => {
    const scalars = record(
      JSON.stringify({ names: [{ a: 1 }, 'two'] }),
      'application/json',
    );
    const part = selectPart(scalars, {
      path: ['names'],
      where: { field: 'a', equals: [1] },
    });
    assert.ok('refused' in part);
    assert.equal(
      part.refused,
      'where compares a field of each item, and item 1 of the list is string, not an object',
    );
  });

  it('equals compares values as they are: a number field never equals its digits as text', () => {
    const part = selectPart(table, {
      path: ['rows'],
      where: { field: 'line', equals: ['10'] },
    });
    assert.ok('json' in part);
    assert.equal(part.selected.matched, 0);
    const numeric = selectPart(table, {
      path: ['rows'],
      where: { field: 'line', equals: [10] },
    });
    assert.ok('json' in numeric);
    assert.deepEqual(numeric.json, [TABLE.rows[0]]);
  });

  it('where over an empty list answers nothing, no refusal', () => {
    const empty = record(JSON.stringify({ rows: [] }), 'application/json');
    const part = selectPart(empty, {
      path: ['rows'],
      where: { field: 'x', contains: 'y' },
    });
    assert.ok('json' in part);
    assert.equal(part.selected.matched, 0);
  });

  it('a JSON MIME type whose text is not JSON is read as text', () => {
    const broken = record('{not json', 'application/json');
    const part = selectPart(broken, { outline: true });
    assert.ok('outline' in part);
    assert.equal(part.outline.type, 'text');
  });
});

describe('ReadResource on a server', () => {
  it('whole without a selection, exactly as before; a part, an outline and a refusal with one', async () => {
    const store = standaloneResourceStore({ directory: join(root, 'dir') });
    const owner = Object.assign(stand().owner, { resources: store });
    const keys = new LiveSessionKeys({ stores: [store] });
    const server = new TestMcpServer({
      connection: recordingConnection(),
      systemType: 'onprem',
      scriptRunPrincipal: 'ALICE',
      handlersRegistry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
      scriptRuns: { owner, tools: 'full', scope: 'all' },
      liveSessionKeys: keys,
    });
    const client = await clientOf(server);
    try {
      const written = await client.call('WriteResource', {
        text: JSON.stringify(TABLE),
        mime_type: 'application/json',
        description: 'facts: messages',
      });
      const uri = String(written.payload.uri);

      const whole = await client.call('ReadResource', { uri });
      assert.equal(whole.isError, false);
      assert.deepEqual(Object.keys(whole.payload), [
        'uri',
        'description',
        'kind',
        'scope',
        'mime_type',
        'bytes',
        'text',
      ]);
      assert.equal(whole.payload.text, JSON.stringify(TABLE));

      const part = await client.call('ReadResource', {
        uri,
        path: ['rows'],
        where: { field: 'class', equals: ['CC'] },
      });
      assert.equal(part.isError, false);
      assert.deepEqual(Object.keys(part.payload), [
        'uri',
        'description',
        'kind',
        'scope',
        'mime_type',
        'bytes',
        'selected',
        'json',
      ]);
      assert.deepEqual(part.payload.json, [TABLE.rows[3]]);

      const outline = await client.call('ReadResource', { uri, outline: true });
      assert.equal(outline.isError, false);
      assert.equal('text' in outline.payload, false);
      assert.ok('outline' in outline.payload);

      const refused = await client.call('ReadResource', {
        uri,
        path: ['nothing'],
      });
      assert.equal(refused.isError, true);
    } finally {
      await client.close();
      await closeInstance(server);
    }
  });
});
