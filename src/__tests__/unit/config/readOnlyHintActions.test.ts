/**
 * Two rows of every launcher's table (RunScripts design, "readOnlyHint" and
 * "The bound"):
 *
 * - `--read-only-hint-actions` / `MCP_READ_ONLY_HINT_ACTIONS` / YAML
 *   `annotations.read-only-hint`: tool-name patterns (exact, `Prefix*`,
 *   `*`); `none` on the CLI and in the environment, `[]` in YAML, is the
 *   empty list — kept, never read as "not given"; a blank value is not
 *   given; a value pattern stops the start, named in its form.
 * - `--script-runs-parallel` / `MCP_SCRIPT_RUNS_PARALLEL` / YAML
 *   `script-runs.parallel`: a whole number of at least 1, 16 when not
 *   given, read apart from `--script-parallel-calls`.
 *
 * Runs in the unit suite; nothing leaves the process.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { ParameterRefusal } from '../../../lib/config/authParameters';
import {
  parseReadOnlyHintList,
  readOnlyHintOf,
} from '../../../lib/config/readOnlyHint';
import { parallelCallsRefusal } from '../../../lib/scriptRuns/parallelCalls';

describe('parseReadOnlyHintList', () => {
  it('exact names, prefixes and *', () => {
    assert.deepEqual(
      parseReadOnlyHintList('GetClass, Run*,*').map(({ tool, isPrefix }) => ({
        tool,
        isPrefix,
      })),
      [
        { tool: 'GetClass', isPrefix: false },
        { tool: 'Run', isPrefix: true },
        { tool: '', isPrefix: true },
      ],
    );
    assert.equal(parseReadOnlyHintList(['GetClass']).length, 1);
  });

  it('none is the empty list; [] is the empty list', () => {
    assert.deepEqual(parseReadOnlyHintList('none'), []);
    assert.deepEqual(parseReadOnlyHintList(' none '), []);
    assert.deepEqual(parseReadOnlyHintList([]), []);
  });

  it('a value pattern is refused, naming it', () => {
    for (const raw of [
      'HandlerRead.CLASS',
      ['GetClass', 'HandlerRead.CLAS*'],
    ]) {
      assert.throws(
        () => parseReadOnlyHintList(raw, '--read-only-hint-actions'),
        (error: unknown) =>
          error instanceof ParameterRefusal &&
          error.words.startsWith('Invalid --read-only-hint-actions entry "') &&
          error.words.endsWith(
            '": a read-only-hint pattern names tools, not values',
          ),
      );
    }
  });

  it('an empty entry and a malformed name are refused', () => {
    for (const raw of ['GetClass,', 'Get-Class', 'Ge*tClass']) {
      assert.throws(
        () => parseReadOnlyHintList(raw, '--read-only-hint-actions'),
        ParameterRefusal,
      );
    }
  });
});

describe('readOnlyHintOf', () => {
  const marked = {
    name: 'RunScript',
    description: 'Runs a script.',
    readOnlyHint: true as const,
  };
  const plain = { name: 'GetClass', description: 'Reads a class.' };
  const tagged = {
    name: 'GetClass',
    description: '[read-only] Reads a class.',
  };
  const ordered = {
    name: 'DiscardResource',
    description: '[read-only] Drops a stored text.',
  };
  it("no list: the definition's own mark, or the tag of a tool that is not ordered", () => {
    assert.equal(readOnlyHintOf(marked, undefined), true);
    assert.equal(readOnlyHintOf(plain, undefined), false);
    assert.equal(readOnlyHintOf(tagged, undefined), true);
    assert.equal(readOnlyHintOf(ordered, undefined), false);
  });
  it('an empty list: no tag counts; a list may name an ordered tool', () => {
    assert.equal(readOnlyHintOf(tagged, []), false);
    assert.equal(
      readOnlyHintOf(ordered, parseReadOnlyHintList('DiscardResource')),
      true,
    );
  });
  it('a list: a match, the mark not read', () => {
    const list = parseReadOnlyHintList('Get*');
    assert.equal(readOnlyHintOf(plain, list), true);
    assert.equal(readOnlyHintOf(marked, list), false);
    assert.equal(readOnlyHintOf(marked, []), false);
  });
});

const READERS = [
  ['core', readCoreConfig],
  ['http', readHttpConfig],
] as const;

for (const [name, read] of READERS) {
  describe(`${name}: --read-only-hint-actions is read`, () => {
    it('CLI, environment and YAML give the same entries; CLI wins', () => {
      const expected = ['GetClass', 'Run*'];
      assert.deepEqual(
        read(['--read-only-hint-actions=GetClass,Run*'], {}, null)
          .readOnlyHintActions,
        expected,
      );
      assert.deepEqual(
        read([], { MCP_READ_ONLY_HINT_ACTIONS: 'GetClass, Run*' }, null)
          .readOnlyHintActions,
        expected,
      );
      assert.deepEqual(
        read(
          [],
          {},
          { annotations: { 'read-only-hint': ['GetClass', 'Run*'] } },
        ).readOnlyHintActions,
        expected,
      );
      assert.deepEqual(
        read(
          ['--read-only-hint-actions=GetClass'],
          { MCP_READ_ONLY_HINT_ACTIONS: 'Run*' },
          null,
        ).readOnlyHintActions,
        ['GetClass'],
      );
    });

    it('not given, or blank: not given', () => {
      assert.equal(read([], {}, null).readOnlyHintActions, undefined);
      assert.equal(
        read([], { MCP_READ_ONLY_HINT_ACTIONS: '' }, null).readOnlyHintActions,
        undefined,
      );
    });

    it('none and YAML [] are the empty list, kept', () => {
      assert.deepEqual(
        read(['--read-only-hint-actions=none'], {}, null).readOnlyHintActions,
        [],
      );
      assert.deepEqual(
        read([], { MCP_READ_ONLY_HINT_ACTIONS: 'none' }, null)
          .readOnlyHintActions,
        [],
      );
      assert.deepEqual(
        read([], {}, { annotations: { 'read-only-hint': [] } })
          .readOnlyHintActions,
        [],
      );
    });

    it('HandlerRead.CLASS stops the start, named in its form', () => {
      const cases: ReadonlyArray<() => unknown> = [
        () => read(['--read-only-hint-actions=HandlerRead.CLASS'], {}, null),
        () =>
          read([], { MCP_READ_ONLY_HINT_ACTIONS: 'HandlerRead.CLASS' }, null),
        () =>
          read(
            [],
            {},
            { annotations: { 'read-only-hint': ['HandlerRead.CLASS'] } },
          ),
      ];
      const forms = [
        '--read-only-hint-actions',
        'MCP_READ_ONLY_HINT_ACTIONS',
        'annotations.read-only-hint',
      ];
      for (const [index, start] of cases.entries()) {
        const form = forms[index] ?? '';
        assert.throws(
          start,
          (error: unknown) =>
            error instanceof ParameterRefusal &&
            error.words.includes(form) &&
            error.words.includes('"HandlerRead.CLASS"'),
        );
      }
    });
  });

  describe(`${name}: --script-runs-parallel is read`, () => {
    it('CLI, environment and YAML; 16 when not given', () => {
      assert.equal(read([], {}, null).scriptRunsParallel, 16);
      assert.equal(
        read(['--script-runs-parallel=4'], {}, null).scriptRunsParallel,
        4,
      );
      assert.equal(
        read([], { MCP_SCRIPT_RUNS_PARALLEL: '3' }, null).scriptRunsParallel,
        3,
      );
      assert.equal(
        read([], {}, { 'script-runs': { parallel: 40 } }).scriptRunsParallel,
        40,
      );
    });

    it('apart from --script-parallel-calls, both ways', () => {
      const runs = read(['--script-runs-parallel=4'], {}, null);
      assert.equal(runs.scriptRunsParallel, 4);
      assert.equal(runs.scriptParallelCalls, 16);
      const calls = read(['--script-parallel-calls=4'], {}, null);
      assert.equal(calls.scriptParallelCalls, 4);
      assert.equal(calls.scriptRunsParallel, 16);
    });

    it('0, -1, 1.5 and x are refused in fixed words', () => {
      for (const value of ['0', '-1', '1.5', 'x']) {
        assert.throws(
          () => read([`--script-runs-parallel=${value}`], {}, null),
          (error: unknown) =>
            error instanceof Error &&
            error.message === parallelCallsRefusal('--script-runs-parallel'),
        );
      }
    });
  });
}
