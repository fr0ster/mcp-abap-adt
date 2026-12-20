/**
 * Offline suite: the text of a prompt that states a goal (`promptText`):
 * its sections, the words before them, and that nothing given is changed.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { promptText } from '../../../lib/prompts/promptText';

const GUIDE = 'mcp-abap://guide/index';

describe('promptText', () => {
  it('a goal alone: the goal alone', () => {
    assert.equal(
      promptText({ goal: 'Do it.', arguments: [], guides: [] }),
      '<goal>\nDo it.\n</goal>',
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
        'This task needs the tool profile named in <profile>: switch to it with UseProfile first.',
        'Read the guides named in <guides> before you begin.',
        '',
        '<goal>',
        'Say what it does.',
        'I must change it',
        '</goal>',
        '<arguments>',
        '<argument name="object">ZCL_A</argument>',
        '<argument name="depth">2</argument>',
        '</arguments>',
        '<profile>analysis</profile>',
        '<guides>',
        `<guide>${GUIDE}</guide>`,
        '<guide>mcp-abap://guide/scripts</guide>',
        '</guides>',
      ].join('\n'),
    );
  });

  it('a profile in use is named and no switch asked for', () => {
    assert.equal(
      promptText({
        goal: 'Do it.',
        arguments: [],
        profile: { name: 'analysis', inUse: true },
        guides: [],
      }),
      '<goal>\nDo it.\n</goal>\n<profile>analysis</profile>',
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

  it('nothing at all is an empty text', () => {
    assert.equal(promptText({ goal: '', arguments: [], guides: [] }), '');
  });
});
