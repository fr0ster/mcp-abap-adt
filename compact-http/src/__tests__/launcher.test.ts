/**
 * `mcp-abap-adt-compact-http`: the compact tool set over Streamable HTTP (http's launcher), and this package's own
 * version — nothing else. The behaviour beside the full binary is
 * `src/__tests__/parity/toolSetParity.test.ts`'s.
 */

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import { compactReadOnlyEntries } from '@mcp-abap-adt/compact-readonly-entries';
import { compactToolSet, compactToolSets, main } from '../launcher';

const manifest = JSON.parse(
  readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8'),
) as { name: string; version: string };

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

describe('mcp-abap-adt-compact-http', () => {
  it('answers this package’s version, on stdout', async () => {
    assert.deepStrictEqual(await stopped(['--version']), {
      stdout: [manifest.version],
      stderr: [],
      exits: [0],
    });
  });

  it('lists its tools, not an exposition', async () => {
    const { stderr, exits } = await stopped(['--help']);
    assert.deepStrictEqual(exits, [0]);
    assert.ok(
      stderr
        .join('\n')
        .includes(
          '\nTOOLS:\n  mcp-abap-adt-compact-http serves one set of tools, chosen by --set',
        ),
    );
    assert.ok(!stderr.join('\n').includes('--exposition=<'));
  });

  it("serves the compact tool set without the data tool, with the abapGit tool HandlerAbapGit, the debugger tool HandlerDebug, HandlerScript (its script runs and background runs), HandlerBatch and HandlerSession — no leftover-session tool, which is stdio's", () => {
    const tools = compactToolSet
      .groups({ connection: undefined as never, logger: undefined }, 'http', {
        dataTools: false,
      })
      .flatMap((group) => group.getHandlers());
    // HandlerTest in place of HandlerCheckRun and the five unit-test tools;
    // HandlerWrite in place of the object writes and their reads.
    // Read, Search, Test, Profile, Feed, Write, Transport, AbapGit, Debug,
    // Script, Session, Batch.
    assert.equal(tools.length, 12);
    assert.ok(
      tools.some((entry) => entry.toolDefinition.name === 'HandlerRead'),
    );
    assert.ok(
      tools.some((entry) => entry.toolDefinition.name === 'HandlerScript'),
    );
    assert.equal(
      tools.filter((entry) => entry.toolDefinition.name === 'HandlerSession')
        .length,
      1,
    );
    assert.deepStrictEqual(
      tools
        .map((entry) => entry.toolDefinition.name)
        .filter((name) => name.includes('LeftoverSession')),
      [],
    );
  });

  it('its set ro serves every read and every tool that runs code, and no other of the modifying half', () => {
    const namesOf = (set: typeof compactToolSet) =>
      set
        .groups(
          { connection: undefined as never, logger: undefined },
          'stdio',
          {
            dataTools: false,
          },
        )
        .flatMap((group) => group.getHandlers())
        .map((entry) => entry.toolDefinition.name);
    const ro = namesOf(compactToolSets.ro);
    const modifying = compactModifyEntries().map(
      (entry) => entry.toolDefinition.name,
    );
    assert.deepStrictEqual(
      modifying.filter((name) => ro.includes(name)).sort(),
      // HandlerWrite's read half is served under ro too.
      ['HandlerProfile', 'HandlerTest', 'HandlerWrite'],
    );
    const reads = compactReadOnlyEntries().map(
      (entry) => entry.toolDefinition.name,
    );
    assert.equal(reads.length, 6);
    assert.ok(reads.includes('HandlerSearch'));
    assert.ok(reads.includes('HandlerRead'));
    for (const name of reads) assert.ok(ro.includes(name), name);
    for (const name of modifying) {
      assert.ok(namesOf(compactToolSets.rw).includes(name), name);
    }
  });

  it('stops on --exposition, naming the binary its words ask for', async () => {
    assert.deepStrictEqual(await stopped(['--exposition=ro']), {
      stdout: [],
      stderr: [
        `[MCP] --exposition is gone (19.0.0): --set and --profile choose the tools, so remove it; the compact tools that change no development object are served by \`mcp-abap-adt-compact-http\` (\`@mcp-abap-adt/compact-http\`) with --profile full`,
      ],
      exits: [1],
    });
  });
});
