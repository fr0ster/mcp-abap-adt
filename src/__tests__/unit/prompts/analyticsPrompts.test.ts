/**
 * The analytics prompts, read over a client of each set's stdio server on
 * `onprem` (core `RunScript`, compact `HandlerScriptRun`, tiny `RunScript`):
 *
 * - core and compact list the seven prompts with two routes — partial reads
 *   through the set's own tools, and the library script; tiny lists the
 *   script route alone; each takes `client` (with the script route), then
 *   its script's `@input` members (name, required flag, description, read
 *   from the script's header in `script-library/scripts/analytics/<set>/`),
 *   required before optional;
 * - `client` completes the four values, and an unknown one is refused;
 * - a text names only its set's tools; its four texts (one per client) are
 *   byte-equal once the client's launch paragraph is removed; client names
 *   stay in the launch paragraphs and the `client` description;
 * - nothing switched off is shown: with the library off or the run tool
 *   denied, core and compact show the partial reads alone (no `client`)
 *   and tiny lists none; a route whose tool is denied is left out, and a
 *   use case with no route left is not listed.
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
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { StdioServer } from '../../../../server-runtime/src/stdio/StdioServer';
import { toolSet as tinyToolSet } from '../../../../tiny/src/launcher';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import {
  ANALYTICS_CLIENTS,
  ANALYTICS_PARTIAL_USE,
  EXPLAIN_PARAGRAPH,
  LAUNCH_PARAGRAPHS,
  launchParagraph,
  READ_PARAGRAPH,
  ROUTES_HEADLINE,
  SUBAGENT_SESSION,
} from '../../../lib/prompts/analytics';
import { abapPrompts } from '../../../lib/prompts/prompts';
import { promptResult } from '../../../lib/prompts/result';
import { parseScriptHeader } from '../../../lib/scriptHeader/header';
import {
  fullToolSet,
  restrictedStart,
  type ToolSet,
} from '../../../lib/toolSet';
import { listingScriptRunOwner } from '../../helpers/listingScriptRuns';
import { toolsNamed } from '../../helpers/promptArguments';
import { promptSourceFor } from '../../helpers/promptSources';
import { repositoryRoot } from '../../helpers/repoRoot';

const SCRIPTS = [
  'corpus',
  'impact',
  'development',
  'call-graph',
  'dependency-graph',
  'excerpt',
  'classes',
] as const;

const FAMILIES = [
  { family: 'core', set: fullToolSet, runTool: 'RunScript' },
  { family: 'compact', set: compactToolSet, runTool: 'HandlerScriptRun' },
] as const;

const CLIENT_DESCRIPTION =
  'The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.';

/** The client names a text may carry only in its launch paragraph. */
const CLIENT_NAMES = ['claude', 'codex', 'antigravity'] as const;

/**
 * The `@input` members only the script route reads, per use case: values a
 * library script answers (a corpus index, a corpus unit, a development's
 * URI) or names of the script's own resources.
 */
const SCRIPT_ONLY: Readonly<
  Record<(typeof SCRIPTS)[number], readonly string[]>
> = {
  corpus: ['development', 'name'],
  impact: ['index', 'development'],
  development: ['name'],
  'call-graph': ['index', 'development'],
  'dependency-graph': ['index', 'development'],
  excerpt: ['index', 'take', 'format'],
  classes: ['name'],
};

/** The use cases listed with the partial reads alone: no required member only the script reads. */
const PARTIAL_ONLY = ['corpus', 'impact', 'development', 'classes'] as const;

/** The `@description` of `family`'s `script`. */
function headerDescription(family: string, script: string): string {
  const header = parseScriptHeader(
    fs.readFileSync(path.join(LIBRARY, family, `${script}.js`), 'utf8'),
  );
  assert.ok(header !== undefined && !('problems' in header));
  return header.description;
}

/** A value for each required argument written as JSON. */
const JSON_VALUES: Readonly<Record<string, string>> = {
  take: '[{"pattern":"SELECT"}]',
  classes: '["ZCL_A","ZCL_B"]',
};

const LIBRARY = path.join(
  repositoryRoot(__dirname),
  'script-library',
  'scripts',
  'analytics',
);

/** One member of a header's `@input`, as a prompt lists it. */
interface HeaderArgument {
  readonly name: string;
  readonly required: boolean;
  readonly description: string | undefined;
}

/** The `@input` members of `family`'s `script`, read from its header. */
function headerArguments(family: string, script: string): HeaderArgument[] {
  const header = parseScriptHeader(
    fs.readFileSync(path.join(LIBRARY, family, `${script}.js`), 'utf8'),
  );
  assert.ok(header !== undefined && !('problems' in header));
  const required = header.input.required ?? [];
  return (header.input.properties ?? []).map(({ name, schema }) => ({
    name,
    required: required.includes(name),
    description: schema.description,
  }));
}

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
 * library unless `library` is false (`--script-library` off).
 */
async function clientOf(
  set: ToolSet,
  denied: readonly string[],
  library = true,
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
    resourceProviders: launcherResourceProviders({ scriptLibrary: library }),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.start(undefined, serverSide);
  const client = new Client({ name: 'analytics-prompts', version: '1' });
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

describe('the analytics prompts', () => {
  const saved = process.env.SAP_SYSTEM_TYPE;
  const opened: Client[] = [];
  const open = async (
    set: ToolSet,
    denied: readonly string[] = [],
    library = true,
  ) => {
    const client = await clientOf(set, denied, library);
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

  /** The analytics prompts `client`'s server lists; none where it declares no prompts. */
  const analyticsListed = async (client: Client) =>
    client.getServerCapabilities()?.prompts === undefined
      ? []
      : (await client.listPrompts()).prompts.filter(({ name }) =>
          name.startsWith('analytics-'),
        );

  for (const { family, set, runTool } of FAMILIES) {
    it(`${family} lists the seven, each with its script's @input and client`, async () => {
      const { prompts } = await (await open(set)).listPrompts();
      const analytics = prompts.filter(({ name }) =>
        name.startsWith('analytics-'),
      );
      assert.deepEqual(
        analytics.map(({ name }) => name),
        SCRIPTS.map((script) => `analytics-${script}`),
      );
      for (const script of SCRIPTS) {
        const listed = analytics.find(
          ({ name }) => name === `analytics-${script}`,
        );
        // Both routes: the description names both; a member only the
        // script reads is marked as the script route's.
        const marked = (argument: HeaderArgument): HeaderArgument =>
          SCRIPT_ONLY[script].includes(argument.name)
            ? {
                ...argument,
                description: `Script route only: ${argument.description}`,
              }
            : argument;
        assert.deepEqual(
          (listed?.arguments ?? []).map(({ name, required, description }) => ({
            name,
            required: required === true,
            description,
          })),
          [
            { name: 'client', required: true, description: CLIENT_DESCRIPTION },
            ...headerArguments(family, script)
              .filter(({ required }) => required)
              .map(marked),
            ...headerArguments(family, script)
              .filter(({ required }) => !required)
              .map(marked),
          ],
          script,
        );
        assert.equal(
          listed?.description,
          `Partial reads: ${ANALYTICS_PARTIAL_USE[script].description} Library script: ${headerDescription(family, script)}`,
        );
      }
    });

    it(`${family}: client completes the four values by prefix`, async () => {
      const client = await open(set);
      const complete = async (value: string) =>
        (
          await client.complete({
            ref: { type: 'ref/prompt', name: 'analytics-corpus' },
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

    it(`${family}: an unknown client is refused, a blank one too`, async () => {
      const client = await open(set);
      await assertRefused(
        client.getPrompt({
          name: 'analytics-corpus',
          arguments: { client: 'cursor' },
        }),
        'analytics-corpus: client is one of claude, codex, antigravity, other.',
      );
      await assertRefused(
        client.getPrompt({
          name: 'analytics-corpus',
          arguments: { client: '  ' },
        }),
        'analytics-corpus: client is required.',
      );
    });

    it(`${family}: an argument written as JSON is refused when it is not JSON`, async () => {
      const client = await open(set);
      await assertRefused(
        client.getPrompt({
          name: 'analytics-classes',
          arguments: { classes: 'ZCL_A ZCL_B', client: 'other' },
        }),
        'analytics-classes: classes is written as JSON.',
      );
      const text = await textOf(client, 'analytics-classes', {
        classes: '["ZCL_A","ZCL_B"]',
        name: 'Two classes',
        client: 'other',
      });
      assert.ok(
        text.includes(
          `1. Script: call ${runTool} with script_uri: "mcp-abap://library/analytics/classes.js", args: {"classes":["ZCL_A","ZCL_B"],"name":"Two classes"}.`,
        ),
        text,
      );
    });

    for (const script of SCRIPTS) {
      it(`${family}: analytics-${script} — the run tool, the URI, one launch paragraph per client`, async () => {
        const client = await open(set);
        const prompt = `analytics-${script}`;
        const texts = new Map<string, string>();
        for (const value of ANALYTICS_CLIENTS) {
          const text = await textOf(client, prompt, {
            ...requiredArgs(script),
            client: value,
          });
          texts.set(value, text);
          assert.ok(text.includes(`Script: call ${runTool} with`), text);
          assert.ok(text.includes(ROUTES_HEADLINE), 'both routes');
          assert.ok(text.includes('\nPartial reads: '), 'the partial reads');
          assert.ok(
            !text.includes(
              runTool === 'RunScript' ? 'HandlerScriptRun' : 'RunScript',
            ),
          );
          assert.ok(
            text.includes(
              `script_uri: "mcp-abap://library/analytics/${script}.js"`,
            ),
          );
          assert.ok(text.includes(READ_PARAGRAPH));
          assert.ok(text.includes('ListResources'));
          assert.ok(text.includes('ReadResource'));
          assert.ok(text.includes(EXPLAIN_PARAGRAPH));
          const launch = launchParagraph(value, false);
          const rest = without(text, launch);
          assert.deepEqual(
            namesIn(rest),
            [],
            `${value}: no client named outside`,
          );
          assert.deepEqual(
            namesIn(launch).filter((name) => name !== value),
            [],
            `${value}: its launch names no other client`,
          );
        }
        const remainders = ANALYTICS_CLIENTS.map((value) =>
          without(texts.get(value) ?? '', launchParagraph(value, false)),
        );
        for (const remainder of remainders) {
          assert.equal(remainder, remainders[0]);
        }
      });
    }

    it(`${family}: no description but client's names a client`, async () => {
      const { prompts } = await (await open(set)).listPrompts();
      for (const prompt of prompts.filter(({ name }) =>
        name.startsWith('analytics-'),
      )) {
        assert.deepEqual(namesIn(prompt.description ?? ''), [], prompt.name);
        for (const argument of prompt.arguments ?? []) {
          if (argument.name === 'client') continue;
          assert.deepEqual(namesIn(argument.description ?? ''), []);
        }
      }
    });

    it(`${family}: a text names only this set's tools`, async () => {
      const client = await open(set);
      const own = await toolNames(client);
      const known = new Set([
        ...(await toolNames(await open(fullToolSet))),
        ...(await toolNames(await open(compactToolSet))),
      ]);
      for (const script of SCRIPTS) {
        const text = await textOf(client, `analytics-${script}`, {
          ...requiredArgs(script),
          client: 'other',
        });
        const named = toolsNamed(text, known);
        assert.deepEqual(
          named.filter((name) => !own.has(name)),
          [],
          `${family} analytics-${script} names ${named.join(', ')}`,
        );
      }
    });

    it(`${family}: a route whose tool is denied is left out; a use case with no route left is not listed`, async () => {
      const partialTool =
        family === 'core' ? 'GetSourcePart' : 'HandlerGetPartial';
      const denied = await open(set, [partialTool]);
      const text = await textOf(denied, 'analytics-call-graph', {
        ...requiredArgs('call-graph'),
        client: 'other',
      });
      assert.ok(!text.includes('Partial reads'), text);
      assert.ok(!text.includes(partialTool), text);
      assert.ok(text.includes(`Script: call ${runTool} with`), text);
      const neither = await open(set, [partialTool, runTool]);
      assert.deepEqual(
        (await analyticsListed(neither)).map(({ name }) => name),
        ['analytics-development'],
      );
      await assert.rejects(
        neither.getPrompt({
          name: 'analytics-call-graph',
          arguments: requiredArgs('call-graph'),
        }),
        (error: Error) => {
          assert.ok(error instanceof McpError);
          assert.ok(error.message.includes('not found'), error.message);
          return true;
        },
      );
    });

    for (const [why, denied, library] of [
      [`with ${runTool} denied`, [runTool], true],
      ['with the script library off', [], false],
    ] as const) {
      it(`${family} ${why}: the partial reads alone, with their own description and only what a user supplies`, async () => {
        const off = await open(set, denied, library);
        const listed = await analyticsListed(off);
        // A use case whose required input only a script produces is left out.
        assert.deepEqual(
          listed.map(({ name }) => name),
          PARTIAL_ONLY.map((script) => `analytics-${script}`),
        );
        for (const script of PARTIAL_ONLY) {
          const prompt = listed.find(
            ({ name }) => name === `analytics-${script}`,
          );
          assert.deepEqual(
            (prompt?.arguments ?? []).map(({ name, description }) => ({
              name,
              description,
            })),
            [
              ...headerArguments(family, script).filter(
                ({ required }) => required,
              ),
              ...headerArguments(family, script).filter(
                ({ required }) => !required,
              ),
            ]
              .filter(({ name }) => !SCRIPT_ONLY[script].includes(name))
              .map(({ name, description }) => ({ name, description })),
          );
          assert.equal(
            prompt?.description,
            ANALYTICS_PARTIAL_USE[script].description,
          );
          assert.ok(!(prompt?.description ?? '').includes('resource'));
          const text = await textOf(
            off,
            `analytics-${script}`,
            requiredArgs(script),
          );
          assert.ok(text.includes('\nPartial reads: '), text);
          assert.ok(!text.includes(runTool), text);
          assert.ok(!text.includes('mcp-abap://library/'), text);
          assert.ok(!text.includes('Launch:'), text);
          assert.ok(text.includes(EXPLAIN_PARAGRAPH));
        }
      });
    }
  }

  it('tiny lists the seven with the script route alone; with the library off none', async () => {
    const tiny = await open(tinyToolSet);
    const own = await toolNames(tiny);
    assert.deepEqual(
      (await analyticsListed(tiny)).map(({ name }) => name),
      SCRIPTS.map((script) => `analytics-${script}`),
    );
    for (const script of SCRIPTS) {
      const text = await textOf(tiny, `analytics-${script}`, {
        ...requiredArgs(script),
        client: 'other',
      });
      assert.ok(text.includes('Script: call RunScript with'), text);
      assert.ok(!text.includes('Partial reads'), text);
      assert.ok(!text.includes(ROUTES_HEADLINE), text);
      const known = new Set([
        ...(await toolNames(await open(fullToolSet))),
        ...(await toolNames(await open(compactToolSet))),
      ]);
      assert.deepEqual(
        toolsNamed(text, known).filter((name) => !own.has(name)),
        [],
      );
    }
    const off = await open(tinyToolSet, [], false);
    assert.deepEqual(await analyticsListed(off), []);
  });

  it('a subagent calls from the main agent session: the connection on stdio, the long session handle where there is one', () => {
    for (const [transport, words] of [
      ['stdio', SUBAGENT_SESSION.connection],
      ['http', SUBAGENT_SESSION.longSession],
    ] as const) {
      const source = promptSourceFor(fullToolSet, 'onprem', {
        transport,
        backgroundRuns: true,
        scriptRuns: true,
        library: true,
      });
      const prompt = abapPrompts(source).find(
        ({ name }) => name === 'analytics-corpus',
      );
      assert.ok(prompt);
      for (const value of ANALYTICS_CLIENTS) {
        const [message] = promptResult(prompt, { client: value }).messages;
        const content = message?.content;
        assert.ok(content !== undefined && content.type === 'text');
        const text: string = content.text;
        const subagent = value === 'codex' || value === 'antigravity';
        assert.equal(text.includes(words), subagent, `${transport} ${value}`);
        assert.ok(text.includes(launchParagraph(value, transport === 'http')));
      }
    }
  });

  it('the launch paragraphs say how each client launches the run', () => {
    assert.ok(
      LAUNCH_PARAGRAPHS.claude.includes(
        'Where Claude Code asks for background tasks, the call comes back as an MCP task',
      ),
    );
    assert.ok(LAUNCH_PARAGRAPHS.claude.includes('when the task completes'));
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
