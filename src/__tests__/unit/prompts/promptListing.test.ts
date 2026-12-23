/**
 * What each binary lists, read as a client reads it:
 *
 * - **Test 1.** The prompts every binary lists per declared system type
 *   (`onprem`, `cloud`, `legacy`, none) and what their arguments complete
 *   equal `tests/fixtures/tools/listed-prompts.json`: lib's operation
 *   prompts, then the guides' catalog. Legacy lists one, the use case that
 *   works with abapGit, whose tools alone it serves, and none under `ro`: no
 *   operation prompt, no other use case or workaround with a tool to take,
 *   and no scripts prompt (no code runs there).
 *   `WRITE_LISTED_PROMPTS=1 npm test -- src/__tests__/unit/prompts/promptListing.test.ts`
 *   writes it first (refused under CI).
 * - **Test 2.** One `prompts/get` per prompt and value of its closed argument
 *   (`object_type`, `transport`'s `action`), on the stdio binary of each
 *   family and kind, and on the Streamable HTTP compact binary for `update`
 *   and the class-include `delete`: every tool a text names is in that
 *   binary's `tools/list` (the texts themselves: the prompt families' own
 *   tests, `objectPrompts`, `transportPrompt`, … and `promptCallsParse`).
 * - **Test 6.** Against the ADT stand-in, none of those `prompts/get` and
 *   `completion/complete` calls sends a request.
 * - **Review focus 4.** For every step of every text a stdio binary answers,
 *   what is still to fill is the listed schema's `required` less the
 *   arguments the step fills (and, for a package's unit-test run, the
 *   prompt's own `include_subpackages`, ruling C8).
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, before, describe, it, mock } from 'node:test';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { getCompleter } from '@modelcontextprotocol/sdk/server/completable.js';
import {
  PROMPT_ROWS,
  promptName,
  SCRIPT_PROMPTS,
} from '../../../../guides/src/promptRows';
import { SHIPPED_USE_CASES } from '../../../../guides/src/useCases';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { EMPTIED_INCLUDE_TYPES } from '../../../lib/compact/compactSchemas';
import type { ServedTransport } from '../../../lib/config/binaries';
import { abapPrompts } from '../../../lib/prompts/prompts';
import { statedSystemKind } from '../../../lib/systemKind';
import type { ToolSetKind } from '../../../lib/toolSet';
import { type AdtStandIn, adtStandIn } from '../../helpers/adtStandIn';
import { renderListedPrompts } from '../../helpers/fixtureRenderings';
import {
  closedArgumentOf,
  promptArguments,
  toolsNamed,
} from '../../helpers/promptArguments';
import { promptSourceFor } from '../../helpers/promptSources';
import { askedOf, listedPromptTools } from '../../helpers/promptTools';
import { repositoryRoot } from '../../helpers/repoRoot';
import {
  binaryClient,
  type DeclaredType,
  declare,
  KINDS,
  type ListedPrompt,
  listBinaryPrompts,
  type PromptListing,
  promptsOf,
  startOf,
  toolSets,
} from '../../helpers/servedTools';
import { profileOf } from '../../helpers/tinySets';

const FIXTURES = path.join(
  repositoryRoot(__dirname),
  'tests',
  'fixtures',
  'tools',
);
const LISTED_PROMPTS = path.join(FIXTURES, 'listed-prompts.json');
/** The prompt catalog the tool docs render from `listed-prompts.json`. */
const PROMPTS_DOC = path.join(
  repositoryRoot(__dirname),
  'docs',
  'user-guide',
  'PROMPTS.md',
);

/**
 * Every prompt that launches a library script: each scripts row naming one,
 * and the per-script prompts of the analysis scripts.
 */
const LIBRARY_PROMPTS = [
  ...PROMPT_ROWS.filter(
    (row) => row.subgroup === 'scripts' && row.script !== undefined,
  ).map(promptName),
  ...SCRIPT_PROMPTS.map((script) => `analysis-${script}`),
];

/** The prompts of the shipped use cases, and the one a legacy system can carry out. */
const USE_CASES = SHIPPED_USE_CASES.map(
  ({ group, name }) => `${group}-${name}`,
);
/** The prompts of the user's own work, in the order listed. */
const OWN_WORK = [
  'tiny-write-script',
  'tiny-write-prompt',
  'tiny-write-guide',
  'tiny-write-profile',
];
const ABAPGIT = 'development-use-abapgit';

const LISTED_TYPES: readonly DeclaredType[] = [
  'onprem',
  'cloud',
  'legacy',
  'none',
];
const TEXT_TYPES: readonly DeclaredType[] = ['onprem', 'cloud', 'none'];

/** The class-include types a compact delete writes empty under the class's lock. */
const CLASS_INCLUDES = new Set(
  EMPTIED_INCLUDE_TYPES.map((type) => type.toLowerCase()),
);

/** One binary a text is asked of, and which of its texts. */
interface TextBinary {
  readonly transport: ServedTransport;
  readonly kind: ToolSetKind;
  /** Whether the text of `prompt` for `value` is asked of this binary. */
  readonly asks: (prompt: string, value: string) => boolean;
}

const TEXT_BINARIES: readonly TextBinary[] = [
  ...KINDS.map((kind) => ({
    transport: 'stdio' as const,
    kind,
    asks: () => true,
  })),
  {
    transport: 'http',
    kind: 'compact',
    asks: (prompt, value) =>
      prompt === 'update' || (prompt === 'delete' && CLASS_INCLUDES.has(value)),
  },
];

/** The text of a `prompts/get` answer. */
function textOfAnswer(messages: ReadonlyArray<{ content: { type: string } }>) {
  return messages
    .map(({ content }) =>
      'text' in content && typeof content.text === 'string'
        ? content.text
        : content.type,
    )
    .join('\n');
}

/** What one binary answered for test 2 and review focus 4. */
interface Answered {
  readonly listing: string;
  readonly systemType: DeclaredType;
  readonly transport: ServedTransport;
  readonly kind: ToolSetKind;
  readonly tools: ReadonlyMap<string, readonly string[]>;
  /** Each text; `steps`: the prompt calls tools step by step (a tools prompt of the catalog may point to hint pages alone). */
  readonly texts: ReadonlyArray<{ key: string; text: string; steps: boolean }>;
}

async function answeredBy(
  client: Client,
  binary: TextBinary,
  systemType: DeclaredType,
): Promise<Answered> {
  const tools = new Map<string, readonly string[]>();
  for (const tool of (await client.listTools()).tools) {
    tools.set(tool.name, tool.inputSchema.required ?? []);
  }
  const texts: Array<{ key: string; text: string; steps: boolean }> = [];
  for (const listed of await promptsOf(client)) {
    for (const { value, args } of askedOf(listed)) {
      if (!binary.asks(listed.prompt.name, value)) continue;
      const { messages } = await client.getPrompt({
        name: listed.prompt.name,
        arguments: args,
      });
      texts.push({
        key: `${listed.prompt.name} ${value}`,
        text: textOfAnswer(messages),
        steps: !(listed.prompt.description ?? '').endsWith(
          "Step by step, with this server's tools.",
        ),
      });
    }
  }
  return {
    listing: `${systemType} ${startOf(binary.transport, toolSets[binary.transport][binary.kind])}`,
    systemType,
    transport: binary.transport,
    kind: binary.kind,
    tools,
    texts,
  };
}

describe('the prompts each binary lists and answers (WRITE_LISTED_PROMPTS=1 rewrites the fixture)', () => {
  let standIn: AdtStandIn;
  let listings: PromptListing[] = [];
  const answered: Answered[] = [];
  let toolsOf: (listing: PromptListing, prompt: string) => readonly string[] =
    () => [];
  const saved = process.env.SAP_SYSTEM_TYPE;

  before(async () => {
    mock.method(console, 'error', () => {});
    resetProcessLatchForTests();
    standIn = await adtStandIn();
    listings = await listBinaryPrompts(LISTED_TYPES, standIn);
    toolsOf = await listedPromptTools(listings);
    for (const systemType of TEXT_TYPES) {
      declare(systemType);
      for (const binary of TEXT_BINARIES) {
        const { client, close } = await binaryClient(
          binary.transport,
          binary.kind,
          standIn,
        );
        try {
          answered.push(await answeredBy(client, binary, systemType));
        } finally {
          await close();
        }
      }
    }
    if (process.env.WRITE_LISTED_PROMPTS === '1') {
      if (process.env.CI) {
        throw new Error('WRITE_LISTED_PROMPTS is refused under CI');
      }
      fs.writeFileSync(LISTED_PROMPTS, renderListedPrompts(listings, toolsOf));
    }
  });

  after(async () => {
    await standIn?.close();
    if (saved === undefined) delete process.env.SAP_SYSTEM_TYPE;
    else process.env.SAP_SYSTEM_TYPE = saved;
    resetProcessLatchForTests();
    mock.restoreAll();
  });

  it('every library prompt is listed on some recorded start, and documented in PROMPTS.md, so a hide rule cannot drop one silently', () => {
    const listed = new Set(
      listings.flatMap(({ prompts }) =>
        prompts.map(({ prompt: { name } }) => name),
      ),
    );
    const doc = fs.readFileSync(PROMPTS_DOC, 'utf8');
    assert.ok(LIBRARY_PROMPTS.length > 0);
    assert.deepEqual(
      LIBRARY_PROMPTS.filter((name) => !listed.has(name)),
      [],
      'listed on no recorded start',
    );
    assert.deepEqual(
      LIBRARY_PROMPTS.filter((name) => !doc.includes(`#### \`${name}\``)),
      [],
      'not documented in PROMPTS.md',
    );
  });

  it('test 1: the listing per kind equals listed-prompts.json', () => {
    assert.equal(
      renderListedPrompts(listings, toolsOf),
      fs.readFileSync(LISTED_PROMPTS, 'utf8'),
    );
  });

  it('test 1: every binary is listed on every kind; legacy lists the abapGit use case and those of the user’s own work alone, the tiny binaries the use cases and the scripts prompts, the others some', () => {
    for (const systemType of LISTED_TYPES) {
      const of = listings.filter((each) => each.systemType === systemType);
      assert.equal(new Set(of.map(({ bin }) => bin)).size, 14);
      for (const { bin, prompts, toolSet } of of) {
        const label = `${systemType} ${bin}`;
        // Legacy: the store is no system's; no operation prompt, no other goal within reach (no other
        // tool declares legacy) and no scripts prompt, since no code runs
        // there (owner, 2026-12-15).
        if (systemType === 'legacy') {
          assert.deepEqual(
            prompts.map(({ prompt: { name } }) => name),
            [...(bin.includes('--set rw') ? [ABAPGIT] : []), ...OWN_WORK],
            label,
          );
          continue;
        }
        assert.ok(prompts.length > 0, label);
        // A tiny binary's model sees no tool an operation prompt's steps
        // call, nor a workaround's tools prompt; it sees RunScript, which the
        // catalog's scripts prompts run, and UseProfile, which a use case's
        // prompt asks for.
        if (profileOf(toolSet) === undefined) continue;
        for (const { prompt } of prompts) {
          if (USE_CASES.includes(prompt.name)) continue;
          assert.ok(
            prompt.name.endsWith('-script') ||
              prompt.name.startsWith('analysis-'),
            `${label} ${prompt.name}`,
          );
          assert.equal(
            prompt.arguments?.[0]?.name,
            'client',
            `${bin} ${prompt.name}`,
          );
        }
      }
    }
  });

  it('test 2: every text names tools, each listed by its binary', () => {
    const known = new Set(answered.flatMap(({ tools }) => [...tools.keys()]));
    let asked = 0;
    for (const { listing, tools, texts: each } of answered) {
      for (const { key, text, steps } of each) {
        asked += 1;
        const named = toolsNamed(text, known);
        // A catalog tools prompt (asked per client) may name hint pages
        // alone: its takeable steps are the catalog tests'.
        if (steps) {
          assert.ok(named.length > 0, `${listing} ${key} names a tool`);
        }
        assert.deepEqual(
          named.filter((tool) => !tools.has(tool)),
          [],
          `${listing} ${key}`,
        );
      }
    }
    assert.ok(asked > 1000, `${asked} texts asked`);
  });

  it('test 6: no prompts/get and no completion/complete sends a request', () => {
    assert.deepEqual(standIn.requests, []);
  });

  it('review focus 4: still to fill is the listed required less the filled arguments', async () => {
    let steps = 0;
    for (const { systemType, transport, kind, tools } of answered) {
      if (transport !== 'stdio') continue;
      const set = toolSets.stdio[kind];
      const source = promptSourceFor(
        set,
        statedSystemKind(systemType === 'none' ? undefined : systemType),
        {
          transport,
          backgroundRuns: set.backgroundRuns,
          scriptRuns: set.scriptRuns,
        },
      );
      for (const prompt of abapPrompts(source)) {
        const required = Object.entries(prompt.argsSchema)
          .filter(([, schema]) => !schema.safeParse(undefined).success)
          .map(([name]) => name);
        const closed = closedArgumentOf(prompt.name);
        const schema = prompt.argsSchema[closed];
        assert.ok(schema, `${prompt.name} takes ${closed}`);
        const complete = getCompleter(schema);
        assert.ok(complete, `${prompt.name} completes ${closed}`);
        const values = await complete('', { arguments: {} });
        for (const value of values.filter((each) => each !== undefined)) {
          const instruction = prompt.instruction(
            promptArguments(prompt.name, value, required),
          );
          for (const [index, step] of instruction.steps.entries()) {
            steps += 1;
            const listed = tools.get(step.tool);
            assert.ok(listed, `${kind} lists ${step.tool}`);
            const filled = new Set(step.arguments.map(([name]) => name));
            // Ruling C8: a package's run (the first step) lists the prompt's
            // own include_subpackages still to fill while the user gave none.
            // A function module's name waits for the prompt's own
            // function_group where its tool's form carries the group.
            const awaitsGroup = step.arguments.some(
              ([, argument]) =>
                argument.from === 'model' &&
                argument.awaits?.name === 'function_group',
            );
            const promptLevel = [
              ...(prompt.name === 'unit_test' &&
              value === 'package' &&
              index === 0
                ? ['include_subpackages']
                : []),
              ...(awaitsGroup ? ['function_group'] : []),
            ];
            assert.deepEqual(
              step.stillToFill.map(({ name }) => name),
              [...listed.filter((name) => !filled.has(name)), ...promptLevel],
              `${systemType} ${kind} ${prompt.name} ${closed}=${value}: ${step.tool}`,
            );
          }
        }
      }
    }
    assert.ok(steps > 1000, `${steps} steps checked`);
  });
});
