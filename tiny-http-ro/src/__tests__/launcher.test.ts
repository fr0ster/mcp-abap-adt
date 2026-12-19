/**
 * `mcp-abap-adt-tiny-http-ro`: the read-only tiny tool set over Streamable HTTP (http's launcher), and
 * this package's own version — nothing else: `fullReadOnlyToolSet`'s groups under
 * `SCRIPT_MODEL_CEILING_HTTP`. What the model and the scripts see through the launcher is
 * `server-runtime/src/__tests__/platform/tinyCeiling.test.ts`'s.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { SCRIPT_MODEL_CEILING_HTTP } from '@mcp-abap-adt/lib';
import {
  fullReadOnlyToolSet,
  tinyHttpReadOnlyToolSet,
} from '@mcp-abap-adt/lib/tool-set';
import { main, toolSet } from '../launcher';

const manifest = JSON.parse(
  readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8'),
) as { name: string; version: string; bin: Record<string, string> };

/** `main` with the given arguments; the start is expected to stop. */
async function stopped(argv: string[]) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const exits: number[] = [];
  await main({
    argv,
    stdout: (line) => stdout.push(line),
    stderr: (line) => stderr.push(line),
    exit: (code) => exits.push(code),
    processLike: Object.assign(new EventEmitter(), {
      stdin: new EventEmitter(),
    }),
  });
  return { stdout, stderr, exits };
}

const shape = (set: typeof toolSet) =>
  set
    .groups({ connection: undefined as never, logger: undefined }, 'http', {
      dataTools: false,
    })
    .map((group) => ({
      group: group.getName(),
      tools: group.getHandlers().map((entry) => entry.toolDefinition.name),
    }));

describe('mcp-abap-adt-tiny-http-ro', () => {
  it('answers this package’s version, on stdout', async () => {
    assert.deepStrictEqual(await stopped(['--version']), {
      stdout: [manifest.version],
      stderr: [],
      exits: [0],
    });
  });

  it('is @mcp-abap-adt/tiny-http-ro, its bin mcp-abap-adt-tiny-http-ro', () => {
    assert.equal(manifest.name, '@mcp-abap-adt/tiny-http-ro');
    assert.deepStrictEqual(manifest.bin, {
      'mcp-abap-adt-tiny-http-ro': './bin/mcp-abap-adt-tiny-http-ro.js',
    });
  });

  it('lists its tools, not an exposition, and offers no script-only list', async () => {
    const { stderr, exits } = await stopped(['--help']);
    assert.deepStrictEqual(exits, [0]);
    const help = stderr.join('\n');
    assert.ok(
      help.includes(
        '\nTOOLS:\n  mcp-abap-adt-tiny-http-ro serves one fixed tool set',
      ),
    );
    assert.ok(help.includes("the model's tools, fixed"));
    assert.ok(!help.includes('--exposition=<'));
    assert.ok(!help.includes('--script-only-actions'));
  });

  it('serves tinyHttpReadOnlyToolSet: fullReadOnlyToolSet’s groups under SCRIPT_MODEL_CEILING_HTTP', () => {
    assert.equal(toolSet, tinyHttpReadOnlyToolSet);
    assert.equal(toolSet.kind, 'tiny-ro');
    assert.equal(toolSet.modelCeiling, SCRIPT_MODEL_CEILING_HTTP);
    assert.deepStrictEqual(shape(toolSet), shape(fullReadOnlyToolSet));
    // The model's run tools are the set's own; the resource tools are every
    // server's, added beside the set.
    const tools = shape(toolSet).flatMap((g) => g.tools);
    for (const name of [
      'RunScript',
      'RunScripts',
      'StopScript',
      'GetScriptRun',
      'SessionOpen',
      'SessionClose',
    ]) {
      assert.ok(toolSet.modelCeiling?.has(name), name);
      assert.ok(tools.includes(name), name);
    }
  });

  it('stops on a script-only list: the model sees only the script and resource tools', async () => {
    const { stdout, stderr, exits } = await stopped([
      '--script-only-actions=GetClass',
    ]);
    assert.deepStrictEqual({ stdout, exits }, { stdout: [], exits: [1] });
    assert.ok(
      stderr.some((line) =>
        line.includes('a script-only list has no meaning here'),
      ),
    );
  });

  it('stops on --exposition, naming the write binary its words ask for', async () => {
    assert.deepStrictEqual(await stopped(['--exposition=high']), {
      stdout: [],
      stderr: [
        `[MCP] --exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the high tools are served, beside the readonly ones, by \`mcp-abap-adt-http\` (\`@mcp-abap-adt/http\`) with --set rw --profile full`,
      ],
      exits: [1],
    });
  });
});
