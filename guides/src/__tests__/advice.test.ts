/**
 * The tool hints' content (owner, 2026-12-13): a hint says what the tool
 * schema does not — what a tool is for, when another serves better, how to
 * save tokens, its pitfalls —, one advice line per tool where there is
 * something to say, never a tool's own description; a tool with nothing to
 * say is named once, in a closing line; on tiny, where the model does not
 * see the tools, every listed tool carries its call from a script. An
 * advice line names only tools this server serves. The instructions send
 * the model to the use cases for a multi-step task.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { ProviderView } from '@mcp-abap-adt/lib/embeddable';
import { fullToolSet } from '@mcp-abap-adt/lib/tool-set';
import { tinyToolSet } from '../../../src/__tests__/helpers/tinySets';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { GUIDE_PREFIX, guidesProvider, TOOL_GROUPS } from '../index';
import { firstSentence } from '../render';
import { compactSet, type Served, TOOL_SETS, viewOf } from './views';

afterEach(() => {
  resetProcessLatchForTests();
});

const provider = guidesProvider();

function hintOf(view: ProviderView, group: string): string | undefined {
  return provider.read(`${GUIDE_PREFIX}tools/${group}`, view)?.text;
}

/** Every tool name any set serves, model or script. */
async function everyToolName(): Promise<Set<string>> {
  const names = new Set<string>();
  for (const set of Object.values(TOOL_SETS)) {
    const view = await viewOf(set);
    for (const name of view.modelTools.keys()) names.add(name);
    for (const name of view.scriptTools.keys()) names.add(name);
  }
  return names;
}

/** The pieces of `text` between backticks. */
function backticked(text: string): string[] {
  return text.split('`').filter((_, at) => at % 2 === 1);
}

const VIEWS: readonly (readonly [string, () => Promise<ProviderView>])[] = [
  ['core', () => viewOf(fullToolSet)],
  ['compact', () => viewOf(compactSet)],
  ['tiny', () => viewOf(tinyToolSet)],
];

describe('the tool hints’ content', () => {
  it('holds no tool’s description sentence', async () => {
    for (const [label, make] of VIEWS) {
      const view = await make();
      for (const group of TOOL_GROUPS) {
        const text = hintOf(view, group);
        if (text === undefined) continue;
        for (const tools of [view.modelTools, view.scriptTools]) {
          for (const [name, tool] of tools) {
            const sentence = firstSentence(tool.description);
            assert.equal(
              text.includes(sentence),
              false,
              `${label} ${group}: ${name}'s description "${sentence}"`,
            );
          }
        }
      }
    }
  });

  it('says what a read answers and how large, never an order or the cheapest read (owner, 2026-12-16)', async () => {
    for (const [label, make] of VIEWS) {
      const view = await make();
      for (const group of TOOL_GROUPS) {
        const text = hintOf(view, group) ?? '';
        for (const words of [
          'cheapest',
          'first read',
          'To save tokens',
          'Read the group first',
        ]) {
          assert.equal(
            text.includes(words),
            false,
            `${label} ${group}: ${words}`,
          );
        }
      }
    }
    const include = (hintOf(await viewOf(fullToolSet), 'program-include') ?? '')
      .split('\n')
      .find((each) => each.startsWith('- **GetInclude**'));
    assert.ok(include?.includes('as large as'), include);
  });

  it('GetObjectOutline’s view promises no first read: kinds is the smallest answer (owner ruling, 2026-12-16)', async () => {
    const tool = (await viewOf(fullToolSet)).modelTools.get('GetObjectOutline');
    const words = JSON.stringify(tool?.inputSchema ?? {});
    assert.ok(
      words.includes('kinds: counts by type and include, the smallest answer.'),
      words,
    );
    assert.equal(words.includes('first read'), false);
  });

  it('says what a search narrowed by object_filter covers, per kind: a program’s main source alone, its includes objects of their own (review, 2026-12-17)', async () => {
    const line =
      (hintOf(await viewOf(fullToolSet), 'search') ?? '')
        .split('\n')
        .find((each) => each.startsWith('- **SearchSource**')) ?? '';
    for (const words of [
      'Read the lists and outline to find units and their lines',
      'read the unit you need by name',
      'when you do not know which object, include or unit holds the text',
      'includes subpackages by default',
      'never a whole application area',
      'A class is searched in its source and its local includes',
      'a function group in its modules and includes',
      'a program in its main source alone',
      'includes are objects of their own',
    ]) {
      assert.ok(line.includes(words), `${words}\n${line}`);
    }
  });

  it('warns in both families that the source search reads every source of its packages (owner, 2026-12-21)', async () => {
    const cost =
      'It reads every source of the packages it is given, seconds per package and longer for a wide mask such as `/FTI/*`: where-used, an object’s outline or a read of a known object come first.';
    const core = hintOf(await viewOf(fullToolSet), 'search') ?? '';
    const compact = hintOf(await viewOf(compactSet), 'search') ?? '';
    assert.deepEqual(
      [core.includes(cost), compact.includes(cost)],
      [true, true],
      `${core}\n---\n${compact}`,
    );
  });

  it('names the partial read beside the whole one only where it serves the group (compact)', async () => {
    const view = await viewOf(compactSet);
    for (const group of TOOL_GROUPS) {
      const text = hintOf(view, group) ?? '';
      const block = text.split('### HandlerRead\n')[1]?.split('\n')[0] ?? '';
      const partial = [
        'class-interface',
        'program-include',
        'function',
      ].includes(group);
      assert.equal(
        block.includes('parts `outline` and `elements`'),
        partial,
        `${group}: ${block}`,
      );
    }
  });

  it('names a tool with nothing to say once, in the closing line', async () => {
    const text = hintOf(await viewOf(fullToolSet), 'class-interface') ?? '';
    const also = text
      .split('\n')
      .find((each) => each.startsWith('Also in this group:'));
    assert.ok(also !== undefined, text);
    assert.ok(also.includes('`GetLocalMacros`'), also);
  });

  it('names only served tools in an advice line', async () => {
    const known = await everyToolName();
    const configs: readonly (readonly [string, Served, boolean])[] = [
      ['core', {}, false],
      [
        'core',
        {
          denied: [
            'GetObjectOutline',
            'GetSourcePart',
            'UpdateSourcePart',
            'GetSqlQuery',
          ],
        },
        false,
      ],
      ['compact', {}, true],
      [
        'compact',
        {
          denied: [
            ...['CLASS', 'INTERFACE', 'PROGRAM', 'INCLUDE'].flatMap((type) => [
              `HandlerRead.${type}.outline`,
              `HandlerRead.${type}.elements`,
            ]),
            'HandlerUpdatePartial',
          ],
        },
        true,
      ],
    ];
    let checked = 0;
    for (const [label, served, isCompact] of configs) {
      const view = await viewOf(isCompact ? compactSet : fullToolSet, served);
      for (const group of TOOL_GROUPS) {
        const text = hintOf(view, group);
        if (text === undefined) continue;
        for (const name of backticked(text)) {
          if (!known.has(name)) continue;
          checked += 1;
          assert.ok(
            view.modelTools.has(name) || view.scriptTools.has(name),
            `${label} ${JSON.stringify(served)} ${group} names ${name}`,
          );
        }
      }
    }
    assert.ok(checked > 0);
  });

  it('shows on tiny every listed tool with its call from a script', async () => {
    const view = await viewOf(tinyToolSet);
    for (const group of TOOL_GROUPS) {
      const text = hintOf(view, group);
      if (text === undefined) continue;
      // Only a tool the model sees itself (a run or resource tool) may be
      // named alone.
      const also = text
        .split('\n')
        .find((line) => line.startsWith('Also in this group:'));
      for (const name of also === undefined ? [] : backticked(also)) {
        assert.ok(view.modelTools.has(name), `${group}: ${name}`);
      }
      for (const line of text.split('\n')) {
        if (!line.startsWith('- **')) continue;
        const name = line.slice(4, line.indexOf('**', 4));
        if (view.modelTools.has(name)) continue;
        assert.ok(line.includes(`\`mcp.call('${name}', `), line);
      }
    }
  });
});
