/**
 * The threshold of a script's answer: `--script-answer-max-kb` /
 * `MCP_SCRIPT_ANSWER_MAX_KB` / YAML `script-runs.answer-max-kb`, a whole number
 * of KiB from 1.
 *
 * - The row parses digits and refuses anything else in fixed words naming
 *   the option; a blank value or absent is the default.
 * - `ScriptRunOwner` reads `answerMaxKb` once into `answerMaxBytes`.
 *
 * Runs in the unit suite; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import {
  parseScriptAnswerMaxKb,
  SCRIPT_ANSWER_MAX_KB_CLI,
  SCRIPT_ANSWER_MAX_KB_ENV,
  SCRIPT_ANSWER_MAX_KB_ROW,
  SCRIPT_ANSWER_MAX_KB_YAML,
} from '../../../lib/config/authParameters';
import {
  answerMaxKbRefusal,
  DEFAULT_SCRIPT_ANSWER_MAX_KB,
  isAnswerMaxKb,
} from '../../../lib/scriptRuns/answerMaxKb';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';

const runner = {
  launch: () => {
    throw new Error('no script run starts here');
  },
  readMessage: () => undefined,
};
const ownerOf = (answerMaxKb?: number): ScriptRunOwner =>
  new ScriptRunOwner({
    store: new InMemoryScriptRuns(),
    runner,
    answerMaxKb,
  });

describe('the answer threshold rule', () => {
  it('names, default and row', () => {
    assert.equal(SCRIPT_ANSWER_MAX_KB_CLI, '--script-answer-max-kb');
    assert.equal(SCRIPT_ANSWER_MAX_KB_ENV, 'MCP_SCRIPT_ANSWER_MAX_KB');
    assert.equal(SCRIPT_ANSWER_MAX_KB_YAML, 'script-runs.answer-max-kb');
    assert.equal(DEFAULT_SCRIPT_ANSWER_MAX_KB, 64);
    assert.equal(SCRIPT_ANSWER_MAX_KB_ROW.key, 'scriptAnswerMaxKb');
  });

  it('a whole number of at least 1', () => {
    for (const value of [1, 64, 512]) {
      assert.equal(isAnswerMaxKb(value), true, String(value));
    }
    for (const value of [0, -1, 1.5, Number.NaN, Infinity, 2 ** 53]) {
      assert.equal(isAnswerMaxKb(value), false, String(value));
    }
  });

  it('the row parses 1 and 512', () => {
    assert.equal(SCRIPT_ANSWER_MAX_KB_ROW.parse, parseScriptAnswerMaxKb);
    assert.equal(parseScriptAnswerMaxKb('1', SCRIPT_ANSWER_MAX_KB_CLI), 1);
    assert.equal(parseScriptAnswerMaxKb('512', SCRIPT_ANSWER_MAX_KB_CLI), 512);
    assert.equal(parseScriptAnswerMaxKb(512, SCRIPT_ANSWER_MAX_KB_CLI), 512);
  });

  for (const bad of ['0', '-1', '1.5', 'abc']) {
    it(`the row refuses ${bad}, naming the option, never the value`, () => {
      assert.throws(
        () => parseScriptAnswerMaxKb(bad, SCRIPT_ANSWER_MAX_KB_CLI),
        (error: unknown) =>
          error instanceof Error &&
          error.message === answerMaxKbRefusal(SCRIPT_ANSWER_MAX_KB_CLI) &&
          error.message.includes(SCRIPT_ANSWER_MAX_KB_CLI) &&
          !error.message.includes(bad),
      );
    });
  }
});

describe('ScriptRunOwner answerMaxKb', () => {
  it('absent: 64 KiB', () => {
    assert.equal(ownerOf().answerMaxBytes, 64 * 1024);
  });

  it('10 KiB: 10240 bytes', () => {
    assert.equal(ownerOf(10).answerMaxBytes, 10 * 1024);
  });

  for (const value of [0, -1, 1.5, Number.NaN, Infinity]) {
    it(`${value} makes the constructor throw, naming answerMaxKb`, () => {
      assert.throws(
        () => ownerOf(value),
        (error: unknown) =>
          error instanceof RangeError &&
          error.message === answerMaxKbRefusal('answerMaxKb'),
      );
    });
  }
});

const READERS = [
  ['core', readCoreConfig],
  ['http', readHttpConfig],
] as const;

for (const [name, read] of READERS) {
  describe(`${name}: --script-answer-max-kb is read`, () => {
    it('64 when not given, blank or YAML null', () => {
      assert.equal(read([], {}, null).scriptAnswerMaxKb, 64);
      assert.equal(
        read([], { MCP_SCRIPT_ANSWER_MAX_KB: '' }, null).scriptAnswerMaxKb,
        64,
      );
      assert.equal(
        read([], {}, { 'script-runs': { 'answer-max-kb': null } })
          .scriptAnswerMaxKb,
        64,
      );
    });

    it('CLI, environment and YAML', () => {
      assert.equal(
        read(['--script-answer-max-kb=1'], {}, null).scriptAnswerMaxKb,
        1,
      );
      assert.equal(
        read([], { MCP_SCRIPT_ANSWER_MAX_KB: '512' }, null).scriptAnswerMaxKb,
        512,
      );
      assert.equal(
        read([], {}, { 'script-runs': { 'answer-max-kb': 10 } })
          .scriptAnswerMaxKb,
        10,
      );
    });

    it('a refused value stops the read in the row words', () => {
      assert.throws(
        () => read(['--script-answer-max-kb=0'], {}, null),
        (error: unknown) =>
          error instanceof Error &&
          error.message.includes(answerMaxKbRefusal('--script-answer-max-kb')),
      );
    });
  });
}
