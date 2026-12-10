/**
 * The module-mock helper (`helpers/moduleMock.ts`), the Node 22 path through
 * an injected `mock.module` that, as Node 22's, ignores `exports` and copies
 * `namedExports` — CI runs Node 22 and 24, a developer's machine may run
 * neither. The real `mock.module` on the line running it is the platform
 * part: `unit/platform/testHelpers/moduleMock.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import {
  type ModuleLoader,
  type ModuleMocker,
  type ModuleMockOptions,
  mockModuleExports,
} from '../../helpers/moduleMock';

/** A module registry and a `mock.module` over it that behaves as `line`'s. */
function fakeLine(line: 22 | 24, broken = false) {
  const REAL = { keep: 'real', swap: 'real' };
  let current: object = REAL;
  const restore = mock.fn(() => {
    current = REAL;
  });
  const mocker = mock.fn<ModuleMocker>(
    (_specifier: string, options: ModuleMockOptions) => {
      if (broken) current = {};
      else if (options.exports !== undefined)
        current = line === 24 ? options.exports : {};
      else current = { ...options.namedExports };
      return { restore };
    },
  );
  const load: ModuleLoader = () => current;
  return { mocker, load, restore, loaded: () => current };
}

describe('the line is read from what require answers', () => {
  it('Node 22: exports gives an empty module, so it is restored and namedExports used', () => {
    const line = fakeLine(22);
    mockModuleExports('/m.js', { swap: 'fake' }, line.mocker, line.load);
    assert.deepStrictEqual(
      line.mocker.mock.calls.map((call) => call.arguments[1]),
      [
        { exports: { keep: 'real', swap: 'fake' } },
        { namedExports: { keep: 'real', swap: 'fake' } },
      ],
    );
    assert.equal(line.restore.mock.callCount(), 1);
    assert.deepStrictEqual(line.loaded(), { keep: 'real', swap: 'fake' });
  });

  it('Node 24 and later: exports alone, nothing restored', () => {
    const line = fakeLine(24);
    mockModuleExports('/m.js', { swap: 'fake' }, line.mocker, line.load);
    assert.deepStrictEqual(
      line.mocker.mock.calls.map((call) => call.arguments[1]),
      [{ exports: { keep: 'real', swap: 'fake' } }],
    );
    assert.equal(line.restore.mock.callCount(), 0);
    assert.deepStrictEqual(line.loaded(), { keep: 'real', swap: 'fake' });
  });

  it('neither form replacing it: both restored and the helper throws', () => {
    const line = fakeLine(24, true);
    assert.throws(
      () =>
        mockModuleExports('/m.js', { swap: 'fake' }, line.mocker, line.load),
      /did not replace \/m\.js/,
    );
    assert.equal(line.mocker.mock.callCount(), 2);
    assert.equal(line.restore.mock.callCount(), 2);
  });
});
