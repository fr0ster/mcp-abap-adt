/**
 * The script-tools contract: its default and the check of an embedder tool's
 * answer (spec §2.1, §2.4, §8.3). Runs in the unit suite, no connection.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultScriptTools,
  EMBEDDER_TOOL_FAILED_WORDS,
  embedderAnswer,
} from '../../../lib/scriptRuns/scriptTools';

const CALLER = { system: 'S', client: '100', user: 'U' };
const refusalOf = (tool: string) => ({
  content: [
    {
      type: 'text',
      text: `the embedder's tool ${tool} answered something that is not a tool answer`,
    },
  ],
  isError: true,
});

const throwing = <T extends object>(base: T, key: string): T =>
  Object.defineProperty(base, key, {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });

describe('defaultScriptTools', () => {
  it('default admits every call', async () => {
    const verdict = await defaultScriptTools().admit(
      { name: 'GetClass', args: {}, readOnly: true, caller: CALLER },
      { signal: new AbortController().signal },
    );
    assert.deepEqual(verdict, { allowed: true });
  });

  it('default offers no embedder tools', () => {
    assert.equal(defaultScriptTools().embedderTools, undefined);
  });
});

describe('EMBEDDER_TOOL_FAILED_WORDS', () => {
  it('names the tool', () => {
    assert.equal(
      EMBEDDER_TOOL_FAILED_WORDS('t'),
      "the embedder's tool t failed without an answer",
    );
  });
});

describe('embedderAnswer', () => {
  it('passes a valid answer', () => {
    assert.deepEqual(
      embedderAnswer('t', { content: [{ type: 'text', text: 'a' }] }),
      { content: [{ type: 'text', text: 'a' }] },
    );
  });

  it('keeps isError: true', () => {
    assert.deepEqual(
      embedderAnswer('t', {
        content: [{ type: 'text', text: 'a' }],
        isError: true,
      }),
      { content: [{ type: 'text', text: 'a' }], isError: true },
    );
  });

  const malformed: [string, unknown][] = [
    ['no content array', { content: 'a' }],
    ['absent content', {}],
    ['not an object', 'x'],
    ['entry not an object', { content: ['a'] }],
    ['entry null', { content: [null] }],
    ['image entry', { content: [{ type: 'image', text: 'a' }] }],
    ['text not a string', { content: [{ type: 'text', text: 1 }] }],
    [
      'isError false',
      { content: [{ type: 'text', text: 'a' }], isError: false },
    ],
    ['throwing content getter', throwing({}, 'content')],
    ['throwing entry text', { content: [throwing({ type: 'text' }, 'text')] }],
    ['throwing entry type', { content: [throwing({ text: 'a' }, 'type')] }],
  ];
  for (const [name, raw] of malformed) {
    it(`refuses: ${name}`, () => {
      assert.deepEqual(embedderAnswer('tool-x', raw), refusalOf('tool-x'));
    });
  }

  it('reads a throwing isError as absent', () => {
    const raw = throwing({ content: [{ type: 'text', text: 'a' }] }, 'isError');
    const answer = embedderAnswer('t', raw);
    assert.deepEqual(answer, { content: [{ type: 'text', text: 'a' }] });
    assert.equal('isError' in answer, false);
  });

  it('drops extra keys holding a function, a bigint or a cycle', () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    const raw = {
      content: [{ type: 'text', text: 'a', fn: () => 1, big: 1n, loop: cycle }],
      extra: () => 2,
      big: 2n,
      loop: cycle,
    };
    const answer = embedderAnswer('t', raw);
    assert.deepEqual(answer, { content: [{ type: 'text', text: 'a' }] });
    assert.deepEqual(JSON.parse(JSON.stringify(answer)), answer);
    assert.deepEqual(Object.keys(answer), ['content']);
    assert.deepEqual(Object.keys(answer.content[0] ?? {}), ['type', 'text']);
  });
});

it('embedder answer keeps a structured JSON object and refuses invalid fields', () => {
  const answer = {
    content: [{ type: 'text', text: 'legacy' }],
    structuredContent: { records: [{ count: 1, text: 'a' }] },
  };
  assert.deepEqual(embedderAnswer('t', answer), answer);
  assert.deepEqual(
    embedderAnswer('t', { ...answer, structuredContent: { count: Infinity } }),
    refusalOf('t'),
  );
  assert.deepEqual(
    embedderAnswer('t', { ...answer, structuredContent: [] }),
    refusalOf('t'),
  );
});
