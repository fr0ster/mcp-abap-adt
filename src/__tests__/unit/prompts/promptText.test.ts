/**
 * The text of a prompt (`promptText`): one section per XML tag, and before
 * them what to do first. The shipped prompts of the use cases and a user's
 * own are written by it alike.
 *
 * Runs in the unit suite: a pure function.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { promptText } from '@mcp-abap-adt/lib/embeddable';

const BARE = { goal: 'Explain it.', arguments: [], guides: [] };

describe('the text of a prompt', () => {
  it('states the goal alone where nothing else is given', () => {
    assert.equal(
      promptText(BARE),
      'Reach the goal in <goal> with the tools of this server.\n\n<goal>\nExplain it.\n</goal>',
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
});
