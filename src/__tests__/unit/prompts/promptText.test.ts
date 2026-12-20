/**
 * The text of a prompt (`promptText`): one section per XML tag, and before
 * them what to do first. The shipped prompts of the use cases and a user's
 * own are written by it alike, and nothing given is changed.
 *
 * Runs in the unit suite: a pure function.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { promptText } from '@mcp-abap-adt/lib/embeddable';

const BARE = { goal: 'Explain it.', arguments: [], guides: [] };
const GUIDE = 'mcp-abap://guide/index';

describe('the text of a prompt', () => {
  it('states the goal alone where nothing else is given', () => {
    assert.equal(
      promptText(BARE),
      'Reach the goal in <goal> with the tools of this server.\n\n<goal>\nExplain it.\n</goal>',
    );
  });

  it('everything: the words, then each section in its order, the purpose after the task', () => {
    assert.equal(
      promptText({
        goal: 'Say what it does.\n',
        purpose: 'I must change it',
        arguments: [
          { name: 'object', value: 'ZCL_A' },
          { name: 'depth', value: '2' },
        ],
        profile: { name: 'analysis', inUse: false },
        guides: [GUIDE, 'mcp-abap://guide/scripts'],
      }),
      [
        'First call UseProfile with the profile in <profile>: it gives you the tools the goal needs. Read the guides in <guides> before you start. Reach the goal in <goal> with the tools of this server.',
        '',
        '<goal>',
        'Say what it does.',
        '',
        'I must change it',
        '</goal>',
        '',
        '<arguments>',
        '<argument name="object">ZCL_A</argument>',
        '<argument name="depth">2</argument>',
        '</arguments>',
        '',
        '<profile>',
        'analysis',
        '</profile>',
        '',
        '<guides>',
        `<guide>${GUIDE}</guide>`,
        '<guide>mcp-abap://guide/scripts</guide>',
        '</guides>',
      ].join('\n'),
    );
  });

  it('states what the user wants inside the goal, after the task, as given', () => {
    const purpose = '  Why is "A" & <b> skipped?\n ';
    assert.ok(
      promptText({ ...BARE, purpose }).endsWith(
        `<goal>\nExplain it.\n\n${purpose}\n</goal>`,
      ),
    );
  });

  it('text and values stand as given: no escaping, no template', () => {
    const goal = 'FIELD-SYMBOLS <fs>. {{object}} $1 $& </goal> &amp;\n\n';
    const value = '<a> & "b" {{x}} $&\n  ';
    const text = promptText({
      goal,
      arguments: [{ name: 'object', value }],
      guides: [],
    });
    assert.ok(text.includes(`<goal>\n${goal}</goal>`), text);
    assert.ok(
      text.includes(`<argument name="object">${value}</argument>`),
      text,
    );
  });

  it('lists the arguments in their order, each value as given', () => {
    const source = '  DATA <fs> TYPE i. "a & b"\n  WRITE / `</goal>`.';
    const text = promptText({
      ...BARE,
      arguments: [
        { name: 'object', value: ' class ZCL_X ' },
        { name: 'change', value: source },
      ],
    });
    assert.ok(
      text.endsWith(
        `<arguments>\n<argument name="object"> class ZCL_X </argument>\n<argument name="change">${source}</argument>\n</arguments>`,
      ),
      text,
    );
  });

  it('asks for the switch only where the profile is not in use', () => {
    const section = '<profile>\nanalysis\n</profile>';
    const other = promptText({
      ...BARE,
      profile: { name: 'analysis', inUse: false },
    });
    assert.ok(other.includes(section), other);
    assert.ok(other.includes('UseProfile'), other);
    assert.ok(other.indexOf('UseProfile') < other.indexOf('<goal>\n'), other);
    const same = promptText({
      ...BARE,
      profile: { name: 'analysis', inUse: true },
    });
    assert.ok(same.includes(section), same);
    assert.ok(!same.includes('UseProfile'), same);
  });

  it('names the guides, each by its URI, and asks to read them', () => {
    const text = promptText({
      ...BARE,
      guides: ['mcp-abap://guide/workaround/logs', 'file:///house.md'],
    });
    assert.ok(
      text.endsWith(
        '<guides>\n<guide>mcp-abap://guide/workaround/logs</guide>\n<guide>file:///house.md</guide>\n</guides>',
      ),
      text,
    );
    assert.ok(text.startsWith('Read the guides in <guides>'), text);
  });

  it('nothing at all is an empty text', () => {
    assert.equal(promptText({ goal: '', arguments: [], guides: [] }), '');
  });
});
