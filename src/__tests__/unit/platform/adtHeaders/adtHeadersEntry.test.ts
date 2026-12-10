/**
 * The platform part of `@mcp-abap-adt/lib/adt-headers` (the correction
 * through it: `unit/adtHeaders/adtHeadersEntry.test.ts`): resolved through
 * the package's own `exports` as a consumer's Node resolves it (after a
 * build), in a node process of its own, exactly its public names — nothing
 * of the batch scope or the server's context reader.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { repositoryRoot } from '../../../helpers/repoRoot';

const root = repositoryRoot(__dirname);
const PUBLIC = [
  'AdtHeaderPairs',
  'DEFAULT_ADT_HEADERS',
  'adtOperation',
  'adtSystemKey',
  'withAdtHeaders',
];

describe('@mcp-abap-adt/lib/adt-headers through the package exports', () => {
  const built = fs.existsSync(
    path.join(root, 'dist', 'lib', 'adtHeaders', 'index.js'),
  );
  const t = built ? it : it.skip;

  t(
    'resolves to the built module and its types, and exports only the public names',
    () => {
      // A consumer's Node, outside the tests' resolve hook: the package's own
      // exports map, a self-reference from the package root.
      const script = [
        "const resolved = require.resolve('@mcp-abap-adt/lib/adt-headers');",
        "const names = Object.keys(require('@mcp-abap-adt/lib/adt-headers')).filter((k) => k !== '__esModule').sort();",
        'process.stdout.write(JSON.stringify({ resolved, names }));',
      ].join('\n');
      const run = spawnSync(process.execPath, ['-e', script], {
        cwd: root,
        encoding: 'utf8',
      });
      assert.equal(run.status, 0);
      const { resolved, names } = JSON.parse(run.stdout);
      assert.equal(
        resolved,
        path.join(root, 'dist', 'lib', 'adtHeaders', 'index.js'),
      );
      assert.equal(
        fs.existsSync(
          path.join(root, 'dist', 'lib', 'adtHeaders', 'index.d.ts'),
        ),
        true,
      );
      assert.deepStrictEqual(names, PUBLIC);
    },
  );
});
