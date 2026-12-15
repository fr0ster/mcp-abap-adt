/**
 * The line that refuses a second copy of `@mcp-abap-adt/lib` at start,
 * formatted from given entries: none or one entry starts as today; two or
 * more name the first two copies (an earlier one in fixed words, never its
 * file) and the package to reinstall. Each transport's `main` reading the
 * process-wide registry is the platform part:
 * `server-runtime/src/__tests__/platform/secondCopy.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { LibInstance } from '@mcp-abap-adt/lib/config';
import { secondCopyLine } from '../secondCopy';

const FIRST: LibInstance = { version: '24.0.0', label: 'dist' };
const SECOND: LibInstance = { version: '24.1.0', label: 'bundled' };
const THIRD: LibInstance = { version: '24.2.0', label: 'dist' };
/** A copy before 24.0.0: it registered its file. */
const EARLIER_FILE =
  '/global/a/node_modules/@mcp-abap-adt/lib/dist/lib/instance.js';
const EARLIER: LibInstance = { file: EARLIER_FILE };

const lineFor = (pkg: string, a = '24.0.0 dist', b = '24.1.0 bundled') =>
  `Two copies of @mcp-abap-adt/lib are loaded in this process (${a}, ${b}): reinstall ${pkg} (npm install -g ${pkg}).`;

describe('secondCopyLine', () => {
  it('one entry: undefined', () => {
    assert.equal(secondCopyLine([FIRST], '@mcp-abap-adt/core'), undefined);
  });

  it('no entry (a process that loaded no lib cannot ask): undefined, as one', () => {
    assert.equal(secondCopyLine([], '@mcp-abap-adt/core'), undefined);
  });

  it('two entries: the line, verbatim, naming both copies and the package', () => {
    assert.equal(
      secondCopyLine([FIRST, SECOND], '@mcp-abap-adt/http'),
      lineFor('@mcp-abap-adt/http'),
    );
  });

  it('three entries: the first two copies', () => {
    assert.equal(
      secondCopyLine([FIRST, SECOND, THIRD], '@mcp-abap-adt/compact-http'),
      lineFor('@mcp-abap-adt/compact-http'),
    );
  });

  it('a copy before 24.0.0 is named in fixed words, never by its file', () => {
    const line = secondCopyLine([EARLIER, FIRST], '@mcp-abap-adt/core');
    assert.equal(
      line,
      lineFor('@mcp-abap-adt/core', 'a copy before 24.0.0', '24.0.0 dist'),
    );
    assert.ok(!line?.includes(EARLIER_FILE));
  });
});
