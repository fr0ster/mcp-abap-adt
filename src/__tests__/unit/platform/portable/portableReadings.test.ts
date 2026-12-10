/**
 * What the portable build reads, in plain code (scripts/portable/readings.cjs),
 * and how it bundles without an esbuild plugin (scripts/portable/bundling.cjs):
 * `node-gyp-build` aliased to the embedded-addon loader, the version modules
 * fixed in the stage.
 *
 * The readings of a tool's output, given as strings:
 * `unit/portable/portableReadings.test.ts`.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, describe, it } from 'node:test';
import { build } from 'esbuild';
import { assertThrows } from '../../../helpers/assertions';
import { repositoryRoot } from '../../../helpers/repoRoot';

const readings = require(
  path.join(repositoryRoot(__dirname), 'scripts', 'portable', 'readings.cjs'),
);
const bundling = require(
  path.join(repositoryRoot(__dirname), 'scripts', 'portable', 'bundling.cjs'),
);
const args = require(
  path.join(repositoryRoot(__dirname), 'scripts', 'portable', 'args.cjs'),
);
const tools = require(
  path.join(repositoryRoot(__dirname), 'scripts', 'portable', 'tools.cjs'),
);

const made: string[] = [];
const tmp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portable-readings-'));
  made.push(dir);
  return dir;
};
after(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});

describe('versions and environment keys', () => {
  it('takes a semver with a pre-release or a dist-tag, nothing else', () => {
    for (const ok of ['1.2.3', '24.0.0-alpha.6', 'latest', 'next-1']) {
      assert.equal(readings.isVersionSpec(ok), true);
    }
    for (const bad of ['1.2', '1.2.3-', 'Latest', '1.2.3 ', '', '1..3']) {
      assert.equal(readings.isVersionSpec(bad), false);
    }
    assertThrows(
      () => args.parseArgs(['--version=1.2'], 'linux-x64'),
      'not a version',
    );
  });
  it('drops npm settings in any case, keeps the rest', () => {
    assert.deepStrictEqual(
      readings.withoutNpmSettings({ npm_a: '1', NPM_B: '2', PATH: 'p' }),
      { PATH: 'p' },
    );
  });
  it('drops the keys that state a system, in any case', () => {
    const env = tools.smokeEnv(
      {
        sap_url: 'x',
        MCP_X: 'y',
        SapNwRfc_Home: 'z',
        AUTH_BROKER_PATH: 'w',
        HOME: 'h',
      },
      'lib.so',
      () => false,
    );
    assert.deepStrictEqual(env, { HOME: 'h' });
    // A long s upper-cases to S: no Unicode case mapping, the key stays.
    assert.deepStrictEqual(
      tools.smokeEnv({ '\u017FAP_URL': 'x' }, 'lib.so', () => false),
      { '\u017FAP_URL': 'x' },
    );
  });
  it('starts npm through a .js or .cjs npm_execpath', () => {
    const exists = () => true;
    for (const file of ['/n/npm-cli.js', '/n/npm-cli.cjs']) {
      assert.deepStrictEqual(
        tools.npmCommand({
          env: { npm_execpath: file },
          execPath: '/node',
          exists,
        }).args,
        [file],
      );
    }
    assert.equal(
      tools.npmCommand({
        env: { npm_execpath: '/n/npm-cli.mjs' },
        execPath: '/node',
        platform: 'linux',
        exists,
      }).cmd,
      'npm',
    );
  });
});

describe('bundling', () => {
  it('fixes every installed version module from its own manifest', () => {
    const stage = tmp();
    const put = (dir: string, name: string, version: string, file: string) => {
      fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ name, version }),
      );
      fs.writeFileSync(path.join(dir, file), 'require("../package.json")');
    };
    const core = path.join(stage, 'node_modules/@mcp-abap-adt/core');
    put(core, '@mcp-abap-adt/core', '9.1.0', 'dist/coreVersion.js');
    const nested = path.join(
      stage,
      'node_modules/x/node_modules/@mcp-abap-adt/server-runtime',
    );
    fs.mkdirSync(path.join(stage, 'node_modules/x'), { recursive: true });
    put(
      nested,
      '@mcp-abap-adt/server-runtime',
      '2.0.0',
      'dist/runtimeVersion.js',
    );

    assert.deepStrictEqual(
      [...bundling.fixVersionModules(stage)].sort(),
      [
        path.join(core, 'dist/coreVersion.js'),
        path.join(nested, 'dist/runtimeVersion.js'),
      ].sort(),
    );
    assert.equal(
      fs.readFileSync(path.join(core, 'dist/coreVersion.js'), 'utf8'),
      'exports.CORE_VERSION = "9.1.0";\nexports.CORE_PACKAGE = "@mcp-abap-adt/core";',
    );
    assert.equal(
      fs.readFileSync(path.join(nested, 'dist/runtimeVersion.js'), 'utf8'),
      'exports.RUNTIME_VERSION = "2.0.0";',
    );
  });

  it('bundles node-gyp-build as the loader, wherever it is required', async () => {
    const dir = tmp();
    const loader = path.join(dir, 'loader.cjs');
    fs.writeFileSync(loader, 'module.exports = "THE-EMBEDDED-LOADER";\n');
    const entry = path.join(dir, 'entry.cjs');
    fs.writeFileSync(entry, 'module.exports = require("node-gyp-build");\n');
    const outfile = path.join(dir, 'out.cjs');

    const result = await build(
      bundling.bundleOptions({ entry, outfile, loader }),
    );

    assert.deepStrictEqual(result.errors, []);
    assert.ok(fs.readFileSync(outfile, 'utf8').includes('THE-EMBEDDED-LOADER'));
  });
});
