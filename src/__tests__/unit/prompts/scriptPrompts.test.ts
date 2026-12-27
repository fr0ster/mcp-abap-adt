/**
 * The seven per-script analysis prompts (prompt catalog spec §6, decision
 * 3) — provided prompts of the guides' catalog, read over a client of each
 * set's stdio server on `onprem` with the launchers' providers (core
 * `RunScript`, compact `HandlerScript` `run`, tiny `RunScript`):
 *
 * - each set lists the seven, each one run of its script: `client`, then
 *   its script's `@input` members (name, required flag, description, read
 *   from the script's header in `script-library/scripts/analysis/<set>/`),
 *   required before optional; the description is the header's;
 * - `client` completes the four values, and an unknown one is refused;
 * - a text names only its set's tools; its four texts (one per client) are
 *   byte-equal once the client's launch paragraph is removed; client names
 *   stay in the launch paragraphs and the `client` description;
 * - nothing switched off is shown: with the library off or the run tool
 *   denied, none of the seven is listed; without the guides none either
 *   (`--guides off`: the operation prompts alone).
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { InMemoryBackgroundRuns } from '../../../../background-runs-memory/src/InMemoryBackgroundRuns';
import { compactToolSet } from '../../../../compact/src/launcher';
import { guidesProvider } from '../../../../guides/src/index';
import { scriptLibraryProvider } from '../../../../script-library/src/provider';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { renderInstruction } from '../../../lib/prompts/instruction';
import { promptKitOf } from '../../../lib/prompts/kit';
import {
  COMPACT_READ_PARAGRAPH,
  EXPLAIN_PARAGRAPH,
  LAUNCH_PARAGRAPHS,
  launchParagraph,
  PROMPT_CLIENTS,
  READ_PARAGRAPH,
  SUBAGENT_SESSION,
} from '../../../lib/prompts/launch';
import { parseScriptHeader } from '../../../lib/scriptHeader/header';
import { fullToolSet, type ToolSet } from '../../../lib/toolSet';
import { listingScriptRunOwner } from '../../helpers/listingScriptRuns';
import { toolsNamed } from '../../helpers/promptArguments';
import { repositoryRoot } from '../../helpers/repoRoot';
import { restrictedStart, tinyToolSet } from '../../helpers/tinySets';
import { ProviderServer } from '../resources/providerStand';

const SCRIPTS = [
  'corpus',
  'impact',
  'development',
  'call-graph',
  'dependency-graph',
  'code-facts',
  'excerpt',
  'classes',
] as const;

const SETS = [
  { family: 'core', set: fullToolSet, runTool: 'RunScript' },
  { family: 'compact', set: compactToolSet, runTool: 'HandlerScript' },
  { family: 'core', set: tinyToolSet, runTool: 'RunScript' },
] as const;

const CLIENT_DESCRIPTION =
  'The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.';

/** The client names a text may carry only in its launch paragraph. */
const CLIENT_NAMES = ['claude', 'codex', 'antigravity'] as const;

const LIBRARY = path.join(
  repositoryRoot(__dirname),
  'script-library',
  'scripts',
  'analysis',
);

/** The header of `family`'s `script`. */
function headerOf(family: string, script: string) {
  const header = parseScriptHeader(
    fs.readFileSync(path.join(LIBRARY, family, `${script}.js`), 'utf8'),
  );
  assert.ok(header !== undefined && !('problems' in header));
  return header;
}

/** One member of a header's `@input`, as a prompt lists it. */
interface HeaderArgument {
  readonly name: string;
  readonly required: boolean;
  readonly description: string | undefined;
}

/** The `@input` members of `family`'s `script`, required before optional. */
function headerArguments(family: string, script: string): HeaderArgument[] {
  const header = headerOf(family, script);
  const required = header.input.required ?? [];
  const members = (header.input.properties ?? []).map(({ name, schema }) => ({
    name,
    required: required.includes(name),
    description: schema.description,
  }));
  return [
    ...members.filter((each) => each.required),
    ...members.filter((each) => !each.required),
  ];
}

/** A value for each required argument written as JSON. */
const JSON_VALUES: Readonly<Record<string, string>> = {
  take: '[{"pattern":"SELECT"}]',
  classes: '["ZCL_A","ZCL_B"]',
};

/** The required arguments of `script`, each with a stand-in value. */
function requiredArgs(script: string): Record<string, string> {
  const args: Record<string, string> = {};
  for (const { name, required } of headerArguments('core', script)) {
    if (required) args[name] = JSON_VALUES[name] ?? `SOME_${name}`;
  }
  return args;
}

/**
 * A client of `set`'s stdio server on `onprem`, `denied` applied as a
 * launcher applies it, with the launchers' resource providers — the script
 * library unless `library` is false, the guides unless `guides` is false.
 */
async function clientOf(
  set: ToolSet,
  denied: readonly string[],
  library = true,
  guides = true,
): Promise<Client> {
  const { registry } = restrictedStart(
    set,
    'stdio',
    { dataTools: false },
    {
      deniedActions: denied.map((entry) => parseDeniedEntry(entry, 'test')),
      lists: {},
    },
  );
  const server = new StdioServer(registry, undefined, {
    backgroundRuns: new InMemoryBackgroundRuns(),
    scriptRunOwner: listingScriptRunOwner(),
    resourceProviders: launcherResourceProviders({
      scriptLibrary: library,
      guides,
    }),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  const client = new Client({ name: 'analysis-prompts', version: '1' });
  await client.connect(clientSide);
  return client;
}

/** The text `prompt` answers for `args`. */
async function textOf(
  client: Client,
  prompt: string,
  args: Record<string, string>,
): Promise<string> {
  const { messages } = await client.getPrompt({
    name: prompt,
    arguments: args,
  });
  const content = messages[0]?.content;
  assert.ok(content && 'text' in content);
  return content.text;
}

/** `text` without the one occurrence of `paragraph`. */
function without(text: string, paragraph: string): string {
  const at = text.indexOf(paragraph);
  assert.ok(at >= 0, 'the launch paragraph is in the text');
  assert.equal(text.indexOf(paragraph, at + 1), -1, 'it is there once');
  return text.slice(0, at) + text.slice(at + paragraph.length);
}

/** The client names `text` holds, in any case. */
const namesIn = (text: string): string[] =>
  CLIENT_NAMES.filter((name) => text.toLowerCase().includes(name));

/** Asserts `promise` rejects with InvalidParams carrying `words`. */
async function assertRefused(
  promise: Promise<unknown>,
  words: string,
): Promise<void> {
  await assert.rejects(promise, (error: Error) => {
    assert.ok(error instanceof McpError);
    assert.equal(error.code, ErrorCode.InvalidParams);
    assert.ok(error.message.includes(words), error.message);
    return true;
  });
}

describe('the per-script analysis prompts', () => {
  const saved = process.env.SAP_SYSTEM_TYPE;
  const opened: Client[] = [];
  const open = async (
    set: ToolSet,
    denied: readonly string[] = [],
    library = true,
    guides = true,
  ) => {
    const client = await clientOf(set, denied, library, guides);
    opened.push(client);
    return client;
  };

  before(() => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
    process.env.SAP_SYSTEM_TYPE = 'onprem';
  });

  after(async () => {
    for (const client of opened) await client.close();
    if (saved === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = saved;
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  /** The tool names `client`'s server lists. */
  const toolNames = async (client: Client): Promise<Set<string>> =>
    new Set((await client.listTools()).tools.map(({ name }) => name));

  /** The per-script prompts `client`'s server lists; none where it declares no prompts. */
  const perScript = async (client: Client) =>
    client.getServerCapabilities()?.prompts === undefined
      ? []
      : (await client.listPrompts()).prompts.filter(({ name }) =>
          SCRIPTS.some((script) => name === `analysis-${script}`),
        );

  for (const { family, set, runTool } of SETS) {
    const label = set === tinyToolSet ? 'tiny' : family;

    it(`${label} lists the seven, each with client and its script's @input`, async () => {
      const listed = await perScript(await open(set));
      assert.deepEqual(
        listed.map(({ name }) => name),
        SCRIPTS.map((script) => `analysis-${script}`),
      );
      for (const script of SCRIPTS) {
        const prompt = listed.find(({ name }) => name === `analysis-${script}`);
        assert.deepEqual(
          (prompt?.arguments ?? []).map(({ name, required, description }) => ({
            name,
            required: required === true,
            description,
          })),
          [
            { name: 'client', required: true, description: CLIENT_DESCRIPTION },
            ...headerArguments(family, script),
          ],
          script,
        );
        assert.equal(prompt?.description, headerOf(family, script).description);
      }
    });

    it(`${label}: client completes the four values by prefix`, async () => {
      const client = await open(set);
      const complete = async (value: string) =>
        (
          await client.complete({
            ref: { type: 'ref/prompt', name: 'analysis-corpus' },
            argument: { name: 'client', value },
          })
        ).completion.values;
      assert.deepEqual(await complete(''), [
        'claude',
        'codex',
        'antigravity',
        'other',
      ]);
      assert.deepEqual(await complete('c'), ['claude', 'codex']);
      assert.deepEqual(await complete('z'), []);
    });

    it(`${label}: an unknown client is refused, a blank one too`, async () => {
      const client = await open(set);
      await assertRefused(
        client.getPrompt({
          name: 'analysis-corpus',
          arguments: { client: 'cursor' },
        }),
        'analysis-corpus: client is one of claude, codex, antigravity, other.',
      );
      await assertRefused(
        client.getPrompt({
          name: 'analysis-corpus',
          arguments: { client: '  ' },
        }),
        'analysis-corpus: client is required.',
      );
    });

    it(`${label}: an argument written as JSON is refused when it is not JSON`, async () => {
      const client = await open(set);
      await assertRefused(
        client.getPrompt({
          name: 'analysis-classes',
          arguments: { classes: 'ZCL_A ZCL_B', client: 'other' },
        }),
        'analysis-classes: classes is written as JSON.',
      );
      const text = await textOf(client, 'analysis-classes', {
        classes: '["ZCL_A","ZCL_B"]',
        name: 'Two classes',
        client: 'other',
      });
      assert.ok(
        text.includes(
          family === 'compact'
            ? `1. Script: call ${runTool} with action: "run", runs: [{"script_uri":"mcp-abap://library/analysis/classes.js","args":{"classes":["ZCL_A","ZCL_B"],"name":"Two classes"}}].`
            : `1. Script: call ${runTool} with script_uri: "mcp-abap://library/analysis/classes.js", args: {"classes":["ZCL_A","ZCL_B"],"name":"Two classes"}.`,
        ),
        text,
      );
    });

    it(`${label}: each one run of its script, one launch paragraph per client, only this set's tools`, async () => {
      const client = await open(set);
      const own = await toolNames(client);
      const known = new Set([
        ...(await toolNames(await open(fullToolSet))),
        ...(await toolNames(await open(compactToolSet))),
      ]);
      for (const script of SCRIPTS) {
        const prompt = `analysis-${script}`;
        const remainders: string[] = [];
        for (const value of PROMPT_CLIENTS) {
          const text = await textOf(client, prompt, {
            ...requiredArgs(script),
            client: value,
          });
          assert.ok(text.includes(`Script: call ${runTool} with`), text);
          assert.ok(
            text.includes(
              family === 'compact'
                ? `"script_uri":"mcp-abap://library/analysis/${script}.js"`
                : `script_uri: "mcp-abap://library/analysis/${script}.js"`,
            ),
            text,
          );
          assert.ok(!text.includes('Partial reads'), text);
          // Compact reads through HandlerResource (2026-12-27).
          assert.ok(
            text.includes(
              family === 'compact' ? COMPACT_READ_PARAGRAPH : READ_PARAGRAPH,
            ),
          );
          assert.ok(text.includes(EXPLAIN_PARAGRAPH));
          assert.deepEqual(
            toolsNamed(text, known).filter((name) => !own.has(name)),
            [],
            `${label} ${prompt}`,
          );
          const launch = launchParagraph(value, false);
          const rest = without(text, launch);
          assert.deepEqual(namesIn(rest), [], `${value}: no client outside`);
          assert.deepEqual(
            namesIn(launch).filter((name) => name !== value),
            [],
            `${value}: its launch names no other client`,
          );
          remainders.push(rest);
        }
        for (const remainder of remainders) {
          assert.equal(remainder, remainders[0]);
        }
      }
    });

    it(`${label}: with ${runTool} denied (not on tiny, whose model ceiling the lists do not change), the library off or the guides off, none of the seven`, async () => {
      for (const client of [
        ...(set === tinyToolSet ? [] : [await open(set, [runTool])]),
        await open(set, [], false),
        await open(set, [], true, false),
      ]) {
        assert.deepEqual(await perScript(client), []);
      }
    });
  }

  it('a subagent calls from the main agent session: the connection on stdio, the long session handle where there is one', async () => {
    const server = new (class extends ProviderServer {
      view() {
        return this.providerView();
      }
    })({
      registry: restrictedStart(
        fullToolSet,
        'stdio',
        { dataTools: false },
        { deniedActions: [], lists: {} },
      ).registry,
      owner: listingScriptRunOwner(),
    });
    const view = server.view();
    await server.close();
    for (const [stateHandle, words] of [
      [false, SUBAGENT_SESSION.connection],
      [true, SUBAGENT_SESSION.longSession],
    ] as const) {
      const prompt = guidesProvider({ library: scriptLibraryProvider() })
        .prompts?.(promptKitOf(view, stateHandle))
        .find(({ name }) => name === 'analysis-corpus');
      assert.ok(prompt);
      for (const value of PROMPT_CLIENTS) {
        const text = renderInstruction(prompt.instruction({ client: value }));
        const subagent = value === 'codex' || value === 'antigravity';
        assert.equal(text.includes(words), subagent, `${stateHandle} ${value}`);
        assert.ok(text.includes(launchParagraph(value, stateHandle)));
      }
    }
  });

  it('the launch paragraphs say how each client launches the run', () => {
    // Claude Code's call waits for its run, bounded by its per-tool limit.
    assert.ok(
      LAUNCH_PARAGRAPHS.claude.includes(
        'it waits until the run ends and answers with the result',
      ),
    );
    assert.ok(
      LAUNCH_PARAGRAPHS.claude.includes("Claude Code's per-tool time limit"),
    );
    assert.equal(LAUNCH_PARAGRAPHS.claude.includes('task'), false);
    // The subagent hands the run's answer back as it came, so whoever
    // needs the stored resources knows them, and reads what it was asked to.
    for (const value of ['codex', 'antigravity'] as const) {
      assert.ok(
        LAUNCH_PARAGRAPHS[value].includes(
          "does whatever reading of the stored resources it was asked to do, and returns the run's answer as it came — stored_in with the index URI, resources with each URI and its one-line description, and next — so whoever needs them knows them.",
        ),
        value,
      );
    }
    assert.ok(
      READ_PARAGRAPH.startsWith(
        'Read: whoever needs what the run stored reads it',
      ),
    );
    assert.ok(LAUNCH_PARAGRAPHS.codex.includes('subagent'));
    assert.ok(LAUNCH_PARAGRAPHS.codex.includes('`[agents] enabled = true`'));
    assert.ok(LAUNCH_PARAGRAPHS.codex.includes('`tool_timeout_sec`'));
    assert.ok(LAUNCH_PARAGRAPHS.antigravity.includes('`invoke_subagent`'));
    assert.ok(LAUNCH_PARAGRAPHS.antigravity.includes('`timeoutSeconds`'));
    assert.ok(LAUNCH_PARAGRAPHS.other.includes('once'));
    assert.ok(LAUNCH_PARAGRAPHS.other.includes('split it into smaller runs'));
  });
});
