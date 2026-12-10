/**
 * The platform part of YAML startup-config loading (the rest:
 * `unit/yamlConfig.test.ts`): the file system's own faults — a directory
 * read as the config file, a template written into a directory that does
 * not exist — refused in fixed words naming the path.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  ParameterRefusal,
  type ParameterTable,
  tlsRows,
  transportRemoved,
} from '../../../lib/config/authParameters';
import { readStartupConfig } from '../../../lib/config/startup';
import {
  generateConfigTemplateIfNeeded,
  loadYamlConfig,
} from '../../../lib/config/yamlConfig';
import { assertThrows } from '../../helpers/assertions';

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

describe('yamlConfig (js-yaml runtime parsing, #143)', () => {
  describe('file I/O faults are refused in fixed words naming the path', () => {
    let dir: string;
    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-yaml-io-'));
    });
    afterEach(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });

    it('a --conf that names a directory cannot be read (not "not valid YAML")', () => {
      assertThrows(
        () => loadYamlConfig(TABLE, dir),
        new ParameterRefusal(`The config file ${dir} cannot be read`),
      );
    });

    it('a template in a directory that does not exist cannot be written', () => {
      const file = path.join(dir, 'missing', 'conf.yaml');
      assertThrows(
        () => generateConfigTemplateIfNeeded(TABLE, file),
        new ParameterRefusal(`The config file ${file} cannot be written`),
      );
    });

    it('the start reports either as one [MCP] line and exit 1', () => {
      const missing = path.join(dir, 'missing', 'conf.yaml');
      for (const [conf, words] of [
        [dir, `The config file ${dir} cannot be read`],
        [missing, `The config file ${missing} cannot be written`],
      ]) {
        const lines: string[] = [];
        const exits: number[] = [];
        const read = readStartupConfig(
          TABLE,
          [`--conf=${conf}`],
          {},
          {
            stderr: (line) => lines.push(line),
            exit: (code) => exits.push(code),
          },
          () => 'read',
        );
        assert.equal(read, undefined);
        assert.deepStrictEqual(lines, [`[MCP] ${words}`]);
        assert.deepStrictEqual(exits, [1]);
      }
    });
  });
});
