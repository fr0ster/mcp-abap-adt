/**
 * Every argument and every YAML key is read (D26, group C): on every
 * launcher's table an unknown argument, a positional and a parameter given
 * twice are refused naming them; an unknown YAML key is refused naming it
 * and, where one is close, the key it may mean.
 *
 * The platform part: a config file on disk. The arguments alone:
 * `server-runtime/src/__tests__/unreadInput.test.ts`.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import {
  type ParameterTable,
  readStartupConfig,
} from '@mcp-abap-adt/lib/config';
import {
  HTTP_PARAMETERS,
  readHttpConfig,
} from '../../http/config/httpParameters';
import { readSseConfig, SSE_PARAMETERS } from '../../sse/config/sseParameters';
import {
  CORE_PARAMETERS,
  readCoreConfig,
} from '../../stdio/config/coreParameters';

interface Launcher {
  readonly name: string;
  readonly table: ParameterTable;
  readonly read: (
    argv: readonly string[],
    env: NodeJS.ProcessEnv,
    yaml: Parameters<typeof readHttpConfig>[2],
  ) => object;
  /** A flag row of this table, in its CLI form. */
  readonly flags: readonly string[];
  /** A YAML key of this table nested under a section, as a misspelling of it. */
  readonly nested: { readonly yaml: object; readonly key: string };
}

const LAUNCHERS: readonly Launcher[] = [
  {
    name: 'mcp-abap-adt',
    table: CORE_PARAMETERS,
    read: readCoreConfig,
    flags: ['--auth-debug', '--unsafe', '--enable-data-tools'],
    nested: { yaml: { env_path: '/x' }, key: 'env_path' },
  },
  {
    name: 'mcp-abap-adt-http',
    table: HTTP_PARAMETERS,
    read: readHttpConfig,
    flags: ['--http-enable-dns-protection', '--http-json-response'],
    nested: {
      yaml: { http: { json_response: true } },
      key: 'http.json_response',
    },
  },
  {
    name: 'mcp-abap-adt-sse',
    table: SSE_PARAMETERS,
    read: readSseConfig,
    flags: ['--sse-enable-dns-protection', '--batch-keep-raw-parts'],
    nested: {
      yaml: { sse: { allowed_hosts: ['a'] } },
      key: 'sse.allowed_hosts',
    },
  },
];

/** The start's lines and exits, for `argv` and an optional config file. */
function startWith(
  launcher: Launcher,
  argv: readonly string[],
  yaml?: string,
): { lines: string[]; exits: number[]; config: object | undefined } {
  const lines: string[] = [];
  const exits: number[] = [];
  let args = argv;
  let dir: string | undefined;
  if (yaml !== undefined) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stated-input-'));
    const file = path.join(dir, 'conf.yaml');
    fs.writeFileSync(file, yaml, 'utf8');
    args = [...argv, `--conf=${file}`];
  }
  try {
    const config = readStartupConfig(
      launcher.table,
      args,
      {},
      { stderr: (line) => lines.push(line), exit: (code) => exits.push(code) },
      launcher.read,
    );
    return { lines, exits, config };
  } finally {
    if (dir !== undefined) fs.rmSync(dir, { recursive: true, force: true });
  }
}

for (const launcher of LAUNCHERS) {
  describe(`${launcher.name}: unknown YAML keys`, () => {
    it('a top-level misspelling is refused, naming the key and the known one', () => {
      const { lines, exits } = startWith(launcher, [], 'system_type: cloud\n');
      assert.deepStrictEqual(exits, [1]);
      assert.equal(lines.length, 1);
      assert.ok(
        lines[0].includes(
          'Config file key "system_type" is not a parameter of this binary; did you mean "system-type"?',
        ),
      );
    });

    it('a nested misspelling is refused, naming its dotted path', () => {
      const yaml = JSON.stringify(launcher.nested.yaml);
      const { lines, exits } = startWith(launcher, [], `${yaml}\n`);
      assert.deepStrictEqual(exits, [1]);
      assert.equal(lines.length, 1);
      assert.ok(
        lines[0].includes(
          `Config file key "${launcher.nested.key}" is not a parameter of this binary`,
        ),
      );
    });

    it('an unknown key nothing resembles is refused without a suggestion', () => {
      const { lines } = startWith(launcher, [], 'zzzz: 1\n');
      assert.equal(
        lines[0]?.endsWith(
          'Config file key "zzzz" is not a parameter of this binary',
        ),
        true,
      );
    });
  });
}

for (const launcher of LAUNCHERS) {
  describe(`${launcher.name}: an empty value is not given`, () => {
    it('--system-type= is read as not given, and the next form decides', () => {
      const { exits, config } = startWith(
        launcher,
        ['--system-type='],
        'system-type: cloud\n',
      );
      assert.deepStrictEqual(exits, []);
      assert.ok('systemType' in Object(config));
      assert.deepStrictEqual(
        Reflect.get(Object(config), 'systemType'),
        'cloud',
      );
    });

    it('a YAML key with no value is a known key, read as not given', () => {
      const { exits, config } = startWith(
        launcher,
        ['--system-type=onprem'],
        'enable-data-tools:\n',
      );
      assert.deepStrictEqual(exits, []);
      assert.ok('enableDataTools' in Object(config));
      assert.deepStrictEqual(
        Reflect.get(Object(config), 'enableDataTools'),
        false,
      );
    });
  });
}
