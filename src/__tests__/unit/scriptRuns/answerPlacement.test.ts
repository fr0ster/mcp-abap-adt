/**
 * Where a script's answer goes (`placeAnswer`): to the model whole when it is
 * at most the threshold, else its data to session resources and the model a
 * summary plus where the data went.
 *
 * - A result of exactly the keys `summary` and `data` is split; anything else
 *   is unsplit and measured whole.
 * - The store's bound is learnt from its `resource_too_large` refusal: the
 *   data is then written as consecutive groups of its top-level items.
 * - A store that refuses otherwise leaves the answer whole, with a warning.
 *
 * Runs in the unit suite; the store is a fake write, nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  RESOURCE_SCOPE_REFUSED_WORDS,
  RESOURCE_STORE_UNAVAILABLE_WORDS,
  resourceTooLargeWords,
} from '../../../lib/auth/serverRefusal';
import type { JsonValue } from '../../../lib/json';
import {
  type AnswerWrite,
  answerBytes,
  placeAnswer,
  type StoreRefusal,
  splitOf,
} from '../../../lib/scriptRuns/answerPlacement';

/** The store's refusals, in the words the resource port gives them. */
const TOO_LARGE: StoreRefusal = {
  code: 'resource_too_large',
  words: resourceTooLargeWords(1),
};
const UNAVAILABLE: StoreRefusal = {
  code: 'resource_store_unavailable',
  words: RESOURCE_STORE_UNAVAILABLE_WORDS,
};
const SCOPE_REFUSED: StoreRefusal = {
  code: 'resource_scope_refused',
  words: RESOURCE_SCOPE_REFUSED_WORDS,
};

type Part = { readonly text: string; readonly description: string };

/** A write that keeps what it is given, refusing a text above `bound` bytes. */
function recordingStore(bound = Number.POSITIVE_INFINITY): {
  readonly write: AnswerWrite;
  readonly parts: Part[];
} {
  const parts: Part[] = [];
  const write: AnswerWrite = async (part) => {
    if (Buffer.byteLength(part.text, 'utf8') > bound) {
      return { refusal: TOO_LARGE };
    }
    parts.push(part);
    return { uri: `mcp-abap-adt://resource/transfer/${parts.length}` };
  };
  return { write, parts };
}

/** A write that refuses every part with `refusal`, counting its calls. */
function refusingStore(refusal: StoreRefusal): {
  readonly write: AnswerWrite;
  readonly calls: () => number;
} {
  let count = 0;
  return {
    write: async () => {
      count += 1;
      return { refusal };
    },
    calls: () => count,
  };
}

const rows = (count: number): JsonValue[] =>
  Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `row number ${index + 1}`,
  }));

describe('answerBytes', () => {
  it('counts the UTF-8 bytes of the JSON text', () => {
    assert.equal(answerBytes('ї'), 4);
    assert.equal(answerBytes('a'), 3);
    assert.equal(answerBytes([1, 2]), 5);
  });
});

describe('splitOf', () => {
  it('splits exactly the keys summary and data', () => {
    assert.deepEqual(splitOf({ summary: { n: 1 }, data: [1] }), {
      summary: { n: 1 },
      data: [1],
    });
  });
  it('leaves anything else unsplit', () => {
    assert.equal(splitOf({ summary: 1, data: 2, extra: 3 }), undefined);
    assert.equal(splitOf({ summary: 1 }), undefined);
    assert.equal(splitOf({ data: 1, other: 2 }), undefined);
    assert.equal(splitOf([1, 2]), undefined);
    assert.equal(splitOf(null), undefined);
  });
});

describe('placeAnswer', () => {
  it('a small split answer goes whole, nothing written', async () => {
    const store = refusingStore(UNAVAILABLE);
    const result = { summary: { n: 1 }, data: [1, 2] };
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    assert.deepEqual(placed, { result, stored: [] });
    assert.equal(store.calls(), 0);
  });

  it('a small unsplit answer goes whole', async () => {
    const store = refusingStore(UNAVAILABLE);
    const placed = await placeAnswer([1, 2, 3], {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    assert.deepEqual(placed, { result: [1, 2, 3], stored: [] });
    assert.equal(store.calls(), 0);
  });

  it('an answer of exactly the threshold goes whole', async () => {
    const store = refusingStore(UNAVAILABLE);
    const result = 'x'.repeat(1022);
    assert.equal(answerBytes(result), 1024);
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    assert.deepEqual(placed, { result, stored: [] });
  });

  it('a large split answer keeps its summary; its data goes to one resource', async () => {
    const store = recordingStore();
    const data = rows(300);
    const placed = await placeAnswer(
      { summary: { count: 300 }, data },
      { maxBytes: 1024, write: store.write, script: 'where_used' },
    );
    const holds = 'where_used / data, items 1 to 300 of 300';
    assert.deepEqual(placed, {
      result: {
        summary: { count: 300 },
        data_stored: {
          resources: [{ uri: 'mcp-abap-adt://resource/transfer/1', holds }],
          bytes: answerBytes(data),
        },
      },
      stored: [{ uri: 'mcp-abap-adt://resource/transfer/1', holds }],
    });
    assert.equal(store.parts.length, 1);
    assert.deepEqual(store.parts[0], {
      text: JSON.stringify(data),
      description: holds,
    });
  });

  it('a large unsplit object is described by its keys', async () => {
    const store = recordingStore();
    const result = { first: rows(100), second: rows(100) };
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    const holds = 'demo / result, items 1 to 2 of 2';
    assert.deepEqual(placed, {
      result: {
        data_stored: {
          resources: [{ uri: 'mcp-abap-adt://resource/transfer/1', holds }],
          bytes: answerBytes(result),
          shape: { type: 'object', keys: ['first', 'second'] },
        },
      },
      stored: [{ uri: 'mcp-abap-adt://resource/transfer/1', holds }],
    });
    assert.equal(store.parts[0]?.text, JSON.stringify(result));
  });

  it('a large unsplit array is described by its length', async () => {
    const store = recordingStore();
    const result = rows(300);
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    const holds = 'demo / result, items 1 to 300 of 300';
    assert.deepEqual(placed, {
      result: {
        data_stored: {
          resources: [{ uri: 'mcp-abap-adt://resource/transfer/1', holds }],
          bytes: answerBytes(result),
          shape: { type: 'array', length: 300 },
        },
      },
      stored: [{ uri: 'mcp-abap-adt://resource/transfer/1', holds }],
    });
  });

  it('data larger than one resource is split by its items, in order', async () => {
    const store = recordingStore(2048);
    const data = rows(300);
    const placed = await placeAnswer(
      { summary: 'many', data },
      { maxBytes: 1024, write: store.write, script: 'demo' },
    );
    assert.ok(store.parts.length > 1, 'several resources');
    const rejoined = store.parts.flatMap((part) => {
      const items: JsonValue = JSON.parse(part.text);
      assert.ok(Array.isArray(items));
      return items;
    });
    assert.deepEqual(rejoined, data);
    let next = 1;
    const resources = store.parts.map((part, index) => {
      const items: JsonValue = JSON.parse(part.text);
      assert.ok(Array.isArray(items));
      const count = items.length;
      const holds = `demo / data, items ${next} to ${next + count - 1} of 300`;
      next += count;
      assert.equal(part.description, holds);
      return { uri: `mcp-abap-adt://resource/transfer/${index + 1}`, holds };
    });
    assert.deepEqual(placed, {
      result: {
        summary: 'many',
        data_stored: { resources, bytes: answerBytes(data) },
      },
      stored: resources,
    });
  });

  it('an object larger than one resource is split by its members, in order', async () => {
    const store = recordingStore(4096);
    const result = { a: rows(80), b: rows(80), c: rows(80) };
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    assert.deepEqual(
      store.parts.map((part) => JSON.parse(part.text)),
      [{ a: result.a }, { b: result.b }, { c: result.c }],
    );
    const resources = [1, 2, 3].map((item) => ({
      uri: `mcp-abap-adt://resource/transfer/${item}`,
      holds: `demo / result, items ${item} to ${item} of 3`,
    }));
    assert.deepEqual(placed, {
      result: {
        data_stored: {
          resources,
          bytes: answerBytes(result),
          shape: { type: 'object', keys: ['a', 'b', 'c'] },
        },
      },
      stored: resources,
    });
  });

  it('an item the store refuses alone is named, the rest stored', async () => {
    const store = recordingStore(1500);
    const data: JsonValue[] = [
      { n: 'a'.repeat(600) },
      { n: 'b'.repeat(2000) },
      { n: 'c'.repeat(600) },
    ];
    const placed = await placeAnswer(
      { summary: 3, data },
      { maxBytes: 1024, write: store.write, script: 'demo' },
    );
    const resources = [
      {
        uri: 'mcp-abap-adt://resource/transfer/1',
        holds: 'demo / data, items 1 to 1 of 3',
      },
      {
        uri: 'mcp-abap-adt://resource/transfer/2',
        holds: 'demo / data, items 3 to 3 of 3',
      },
    ];
    assert.deepEqual(placed, {
      result: {
        summary: 3,
        data_stored: {
          resources,
          bytes: answerBytes(data),
          refused: [
            { item: 2, code: 'resource_too_large', refusal: TOO_LARGE.words },
          ],
        },
      },
      stored: resources,
    });
  });

  it('an object member the store refuses alone is named by its key', async () => {
    const store = recordingStore(1500);
    const data = {
      first: 'a'.repeat(600),
      huge: 'b'.repeat(2000),
      last: 'c'.repeat(600),
    };
    const placed = await placeAnswer(
      { summary: 'members', data },
      { maxBytes: 1024, write: store.write, script: 'demo' },
    );
    const resources = [
      {
        uri: 'mcp-abap-adt://resource/transfer/1',
        holds: 'demo / data, items 1 to 1 of 3',
      },
      {
        uri: 'mcp-abap-adt://resource/transfer/2',
        holds: 'demo / data, items 3 to 3 of 3',
      },
    ];
    assert.deepEqual(placed, {
      result: {
        summary: 'members',
        data_stored: {
          resources,
          bytes: answerBytes(data),
          refused: [
            {
              key: 'huge',
              code: 'resource_too_large',
              refusal: TOO_LARGE.words,
            },
          ],
        },
      },
      stored: resources,
    });
    assert.deepEqual(
      store.parts.map((part) => JSON.parse(part.text)),
      [{ first: data.first }, { last: data.last }],
    );
  });

  it('a store that is unavailable leaves the whole answer, with a warning', async () => {
    const store = refusingStore(UNAVAILABLE);
    const result = { summary: 1, data: rows(300) };
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    assert.deepEqual(placed, {
      result,
      stored: [],
      warning: `the answer is ${answerBytes(result)} bytes, larger than the threshold of 1024 bytes; storing it was refused (${UNAVAILABLE.words}), so it is given whole`,
    });
    assert.equal(store.calls(), 1);
  });

  it('every item refused as too large leaves the whole answer, with a warning', async () => {
    const store = refusingStore(TOO_LARGE);
    const result = { summary: 1, data: rows(4) };
    const placed = await placeAnswer(result, {
      maxBytes: 64,
      write: store.write,
      script: 'demo',
    });
    assert.deepEqual(placed, {
      result,
      stored: [],
      warning: `the answer is ${answerBytes(result)} bytes, larger than the threshold of 64 bytes; storing it was refused (${TOO_LARGE.words}), so it is given whole`,
    });
  });

  it('a large string the store refuses as too large is given whole', async () => {
    const store = refusingStore(TOO_LARGE);
    const result = 'x'.repeat(2000);
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    assert.deepEqual(placed.result, result);
    assert.deepEqual(placed.stored, []);
    assert.ok(placed.warning?.includes(TOO_LARGE.words));
    assert.equal(store.calls(), 1);
  });

  it('a large string stored is described by its type', async () => {
    const store = recordingStore();
    const result = 'x'.repeat(2000);
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    const resources = [
      { uri: 'mcp-abap-adt://resource/transfer/1', holds: 'demo / result' },
    ];
    assert.deepEqual(placed, {
      result: {
        data_stored: {
          resources,
          bytes: answerBytes(result),
          shape: { type: 'string' },
        },
      },
      stored: resources,
    });
  });

  it('a refusal midway stops storing and gives the answer whole', async () => {
    let calls = 0;
    const write: AnswerWrite = async (part) => {
      calls += 1;
      if (calls === 1) return { refusal: TOO_LARGE };
      if (calls === 2) return { uri: `u${calls}:${part.text.length}` };
      return { refusal: SCOPE_REFUSED };
    };
    const result = { summary: 1, data: rows(10) };
    const placed = await placeAnswer(result, {
      maxBytes: 64,
      write,
      script: 'demo',
    });
    assert.deepEqual(placed.result, result);
    assert.deepEqual(placed.stored, [
      { uri: 'u2:156', holds: 'demo / data, items 1 to 5 of 10' },
    ]);
    assert.ok(placed.warning?.includes(SCOPE_REFUSED.words));
    // The part written before the refusal is named: nothing points nowhere.
    assert.ok(
      placed.warning?.endsWith(
        '; the parts written before the refusal stay as resources: u2:156',
      ),
    );
    assert.equal(calls, 3);
  });

  it('a summary larger than the threshold is kept whole, with a warning', async () => {
    const store = recordingStore();
    const summary = { text: 's'.repeat(2000) };
    const data = rows(10);
    const placed = await placeAnswer(
      { summary, data },
      { maxBytes: 1024, write: store.write, script: 'demo' },
    );
    const resources = [
      {
        uri: 'mcp-abap-adt://resource/transfer/1',
        holds: 'demo / data, items 1 to 10 of 10',
      },
    ];
    assert.deepEqual(placed, {
      result: {
        summary,
        data_stored: { resources, bytes: answerBytes(data) },
      },
      stored: resources,
      warning: `the summary alone is ${answerBytes(summary)} bytes, larger than the threshold of 1024 bytes`,
    });
  });

  it('{ summary, data, extra } is unsplit, measured and stored whole', async () => {
    const store = recordingStore();
    const result = { summary: 1, data: rows(100), extra: true };
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    assert.deepEqual(placed.result, {
      data_stored: {
        resources: [
          {
            uri: 'mcp-abap-adt://resource/transfer/1',
            holds: 'demo / result, items 1 to 3 of 3',
          },
        ],
        bytes: answerBytes(result),
        shape: { type: 'object', keys: ['summary', 'data', 'extra'] },
      },
    });
    assert.equal(store.parts[0]?.text, JSON.stringify(result));
  });

  it('{ summary } alone is unsplit', async () => {
    const store = recordingStore();
    const result = { summary: 's'.repeat(2000) };
    const placed = await placeAnswer(result, {
      maxBytes: 1024,
      write: store.write,
      script: 'demo',
    });
    assert.deepEqual(placed.result, {
      data_stored: {
        resources: [
          {
            uri: 'mcp-abap-adt://resource/transfer/1',
            holds: 'demo / result, items 1 to 1 of 1',
          },
        ],
        bytes: answerBytes(result),
        shape: { type: 'object', keys: ['summary'] },
      },
    });
  });

  it('{ summary } alone, small, goes whole', async () => {
    const store = refusingStore(UNAVAILABLE);
    const placed = await placeAnswer(
      { summary: 1 },
      { maxBytes: 1024, write: store.write, script: 'demo' },
    );
    assert.deepEqual(placed, { result: { summary: 1 }, stored: [] });
  });
});
