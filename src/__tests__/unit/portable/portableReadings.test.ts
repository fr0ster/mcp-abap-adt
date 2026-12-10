/**
 * What the portable build reads from a tool's output, in plain code
 * (scripts/portable/readings.cjs): otool's and readelf's lines and the
 * server's own stderr, given as strings. The rest — versions, environment
 * keys and the bundling — is the platform part:
 * `unit/platform/portable/portableReadings.test.ts`.
 */

import assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../helpers/repoRoot';

const readings = require(
  path.join(repositoryRoot(__dirname), 'scripts', 'portable', 'readings.cjs'),
);
describe('tool output', () => {
  it("drops otool's offset after an LC_RPATH path", () => {
    assert.equal(
      readings.withoutOffset('@loader_path (offset 12)'),
      '@loader_path',
    );
    assert.equal(readings.withoutOffset('/a (offset x)'), '/a (offset x)');
  });
  it('reads the dynamic entries of readelf -d and what the patch must leave', () => {
    const output = [
      'Dynamic section at offset 0x1 contains 3 entries:',
      '  Tag        Type                         Name/Value',
      ' 0x0000000000000001 (NEEDED)             Shared library: [libsapnwrfc.so]',
      ' 0x000000000000000e (SONAME)             Library soname: [x.node]',
      ' 0x000000000000001d (RUNPATH)            Library runpath: [/opt/sdk]',
      ' 0x000000000000000c (INIT)               0x1000',
    ].join('\n');
    const entries = readings.dynamicEntries(output);
    assert.deepStrictEqual(entries, [
      '(NEEDED)             Shared library: [libsapnwrfc.so]',
      '(SONAME)             Library soname: [x.node]',
      '(RUNPATH)            Library runpath: [/opt/sdk]',
    ]);
    assert.deepStrictEqual(readings.expectedDynamicEntries(entries), [
      '(NEEDED) Shared library: [libsapnwrfc.so]',
      '(SONAME) Library soname: [x.node]',
      '(RUNPATH) Library runpath: [$ORIGIN]',
    ]);
    assert.deepStrictEqual(
      readings.expectedDynamicEntries(entries.slice(0, 2)),
      [
        '(NEEDED) Shared library: [libsapnwrfc.so]',
        '(RUNPATH) Library runpath: [$ORIGIN]',
      ],
    );
  });
  it("reads the server's own stderr for the SDK and an RFC key", () => {
    assert.equal(readings.sdkMissing('x needs the SAP NW RFC SDK y'), true);
    assert.equal(readings.sdkMissing('all fine'), false);
    assert.equal(
      readings.namesRfcKey('[MCP] failed (RFC_COMMUNICATION_FAILURE)'),
      true,
    );
    assert.equal(readings.namesRfcKey('[MCP] failed (RFC_)'), false);
    assert.equal(readings.namesRfcKey('[MCP] failed (rfc_x)'), false);
  });
});
