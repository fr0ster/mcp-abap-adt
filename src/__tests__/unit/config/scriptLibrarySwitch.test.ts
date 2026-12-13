/**
 * `--script-library` / `MCP_SCRIPT_LIBRARY` / YAML `script-library.enabled`
 * (spec §4, "Hiding the library"): one row in every binary's table, read
 * CLI over environment over YAML. On when no form gives it; `off` or
 * `false` hides the library, `on` or `true` shows it, in any case; an empty
 * value or YAML null is not given. Any other value stops the read in fixed
 * words, never repeated — and a launcher's start with it ends there.
 *
 * Runs in the unit suite; nothing leaves the process. That the launchers
 * register the library by it: `server-runtime/src/__tests__/providersWired.test.ts`.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import { readHttpConfig } from '../../../../server-runtime/src/http/config/httpParameters';
import { main as httpMain } from '../../../../server-runtime/src/http/launcher';
import { readSseConfig } from '../../../../server-runtime/src/sse/config/sseParameters';
import { readCoreConfig } from '../../../../server-runtime/src/stdio/config/coreParameters';
import { scriptLibraryRefusal } from '../../../lib/config';
import type { YamlConfig } from '../../../lib/config/yamlConfig';
import { fullToolSet } from '../../../lib/toolSet';

type Reader = (
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  yaml: YamlConfig | null,
) => boolean | undefined;

const READERS: ReadonlyArray<readonly [string, Reader]> = [
  ['stdio', (argv, env, yaml) => readCoreConfig(argv, env, yaml).scriptLibrary],
  [
    'Streamable HTTP',
    (argv, env, yaml) => readHttpConfig(argv, env, yaml).scriptLibrary,
  ],
  ['SSE', (argv, env, yaml) => readSseConfig(argv, env, yaml).scriptLibrary],
];

const refusedAs =
  (name: string) =>
  (error: unknown): boolean =>
    error instanceof Error && error.message === scriptLibraryRefusal(name);

describe('the library switch refusal', () => {
  it('names the setting in fixed words', () => {
    assert.equal(
      scriptLibraryRefusal('--script-library'),
      'Invalid --script-library: must be on, off, true or false',
    );
  });
});

for (const [name, read] of READERS) {
  describe(`${name}: --script-library is read`, () => {
    it('on when not given', () => {
      assert.equal(read([], {}, null), true);
    });

    it('--script-library=off, MCP_SCRIPT_LIBRARY=false and script-library.enabled: false each hide it', () => {
      assert.equal(read(['--script-library=off'], {}, null), false);
      assert.equal(read([], { MCP_SCRIPT_LIBRARY: 'false' }, null), false);
      assert.equal(
        read([], {}, { 'script-library': { enabled: false } }),
        false,
      );
      assert.equal(read(['--script-library=OFF'], {}, null), false);
      assert.equal(read([], { MCP_SCRIPT_LIBRARY: 'off' }, null), false);
      assert.equal(
        read([], {}, { 'script-library': { enabled: 'off' } }),
        false,
      );
    });

    it('on and true show it; the CLI wins over the environment and YAML', () => {
      assert.equal(read(['--script-library=on'], {}, null), true);
      assert.equal(read([], { MCP_SCRIPT_LIBRARY: 'TRUE' }, null), true);
      assert.equal(read([], {}, { 'script-library': { enabled: true } }), true);
      assert.equal(
        read(
          ['--script-library=on'],
          { MCP_SCRIPT_LIBRARY: 'off' },
          { 'script-library': { enabled: false } },
        ),
        true,
      );
      assert.equal(
        read(
          [],
          { MCP_SCRIPT_LIBRARY: 'on' },
          { 'script-library': { enabled: false } },
        ),
        true,
      );
    });

    it('an empty value and YAML null are not given', () => {
      assert.equal(read([], { MCP_SCRIPT_LIBRARY: '' }, null), true);
      assert.equal(read([], {}, { 'script-library': { enabled: null } }), true);
    });

    it('a malformed value is refused in fixed words, in each form, never repeated', () => {
      for (const value of ['maybe', '1', 'yes', 'of f']) {
        assert.throws(
          () => read([`--script-library=${value}`], {}, null),
          refusedAs('--script-library'),
        );
        assert.throws(
          () => read([], { MCP_SCRIPT_LIBRARY: value }, null),
          refusedAs('MCP_SCRIPT_LIBRARY'),
        );
      }
      for (const value of ['maybe', 1, [true]]) {
        assert.throws(
          () => read([], {}, { 'script-library': { enabled: value } }),
          refusedAs('script-library.enabled (config file)'),
        );
      }
    });
  });
}

describe('a malformed --script-library refuses the start', () => {
  it('the launcher says so on stderr in fixed words and exits 1', async () => {
    const lines: string[] = [];
    const exits: number[] = [];
    const server = await httpMain(
      {
        toolSet: fullToolSet,
        program: 'mcp-abap-adt-http',
        version: '0.0.0',
        packageName: '@mcp-abap-adt/http',
      },
      {
        argv: ['--script-library=maybe'],
        stdout: () => {},
        stderr: (line) => {
          lines.push(line);
        },
        exit: (code) => {
          exits.push(code);
        },
        processLike: Object.assign(new EventEmitter(), {
          stdin: new EventEmitter(),
        }),
      },
    );
    assert.equal(server, undefined);
    assert.deepEqual(exits, [1]);
    assert.deepEqual(lines, [
      `[MCP] ${scriptLibraryRefusal('--script-library')}`,
    ]);
    assert.equal(lines.join('\n').includes('maybe'), false);
  });
});
