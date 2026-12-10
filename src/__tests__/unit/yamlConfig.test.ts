/**
 * Unit tests (#143): YAML startup-config loading.
 * Guards the fix that consolidated runtime YAML parsing onto `js-yaml`
 * (a real runtime dependency) after `yaml` was dropped — the `yaml`
 * package used to be a devDependency, so `npx` installs crashed with
 * "Cannot find module 'yaml'". These tests prove the config loads and
 * validates without the `yaml` package present, against a binary's table.
 * The file system's own read and write faults are the platform part:
 * `unit/platform/yamlConfig.test.ts`.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  ParameterRefusal,
  type ParameterTable,
  tlsRows,
  transportRemoved,
} from '../../lib/config/authParameters';
import {
  loadYamlConfig,
  parseConfigArg,
  validateYamlConfig,
} from '../../lib/config/yamlConfig';
import { assertThrows } from '../helpers/assertions';

/** A table with a nested row, a list row and the removed --transport. */
const TABLE: ParameterTable = {
  program: 'test-binary',
  rows: [
    {
      key: 'items',
      cli: '--items',
      yaml: 'items',
      kind: 'list',
      section: 'TEST',
      help: 'A list',
    },
    {
      key: 'port',
      cli: '--http-port',
      yaml: 'http.port',
      kind: 'port',
      section: 'TEST',
      help: 'A port',
    },
    {
      key: 'host',
      cli: '--http-host',
      yaml: 'http.host',
      kind: 'string',
      section: 'TEST',
      help: 'A host',
    },
    ...tlsRows('http'),
  ],
  removed: [transportRemoved('http')],
};

function writeTempYaml(name: string, content: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-yaml-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, content, 'utf-8');
  return file;
}

describe('yamlConfig (js-yaml runtime parsing, #143)', () => {
  it('parses a YAML config file into typed values', () => {
    const file = writeTempYaml(
      'config.yaml',
      ['http:', '  port: 8080', '  host: 127.0.0.1'].join('\n'),
    );

    assert.deepStrictEqual(loadYamlConfig(TABLE, file), {
      http: { port: 8080, host: '127.0.0.1' },
    });
  });

  it('parses a YAML array into a string[]', () => {
    const file = writeTempYaml(
      'array.yaml',
      ['items:', '  - readonly', '  - high', '  - low'].join('\n'),
    );

    const config = loadYamlConfig(TABLE, file);

    assert.deepStrictEqual(config?.items, ['readonly', 'high', 'low']);
  });

  it('returns null when the config file does not exist', () => {
    const missing = path.join(os.tmpdir(), 'definitely-not-here-143.yaml');
    assert.equal(loadYamlConfig(TABLE, missing), null);
  });

  it('throws when the parsed config fails validation: --transport is gone', () => {
    const file = writeTempYaml('bad.yaml', 'transport: telepathy\n');
    assertThrows(
      () => loadYamlConfig(TABLE, file),
      '`--transport` is gone: `mcp-abap-adt-http` serves Streamable HTTP',
    );
  });

  it('a file that is not YAML is refused by its position, never its text', () => {
    const file = writeTempYaml('broken.yaml', 'a: [unclosed\nsecret-ish\n');
    let thrown: unknown;
    try {
      loadYamlConfig(TABLE, file);
    } catch (error) {
      thrown = error;
    }
    // Exactly these words: the file and the position, nothing of the document.
    assert.ok(thrown instanceof ParameterRefusal);
    assert.equal(
      String(thrown),
      String(
        new ParameterRefusal(
          `The config file ${file} is not valid YAML (line 2, column 1)`,
        ),
      ),
    );
    assert.ok(!String(thrown).includes('secret-ish'));
  });

  it('validateYamlConfig rejects an out-of-range port, naming its key', () => {
    const result = validateYamlConfig(TABLE, { http: { port: 70000 } });
    assert.equal(result.valid, false);
    assert.deepStrictEqual(result.errors, [
      'Invalid http.port (config file): "70000". Must be a port between 1 and 65535',
    ]);
  });
});

describe('parseConfigArg reads the program arguments by default', () => {
  /** `process.argv` as `argv` while `body` runs, then restored. */
  function withArgv<T>(argv: string[], body: () => T): T {
    const saved = process.argv;
    process.argv = argv;
    try {
      return body();
    } finally {
      process.argv = saved;
    }
  }

  it('a script path starting with --conf is not read', () => {
    assert.equal(
      withArgv(['/usr/bin/node', '--conf=/from/the/script/path.yaml'], () =>
        parseConfigArg(),
      ),
      undefined,
    );
  });

  it('a --conf among the arguments is read', () => {
    assert.equal(
      withArgv(['/usr/bin/node', '/bin/server', '--conf=/etc/given.yaml'], () =>
        parseConfigArg(),
      ),
      '/etc/given.yaml',
    );
  });
});
