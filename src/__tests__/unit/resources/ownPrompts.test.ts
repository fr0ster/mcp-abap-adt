/**
 * Offline suite: an own prompt as it is read (`parseOwnPrompt`) — its
 * frontmatter alone judged, the text below it taken as written — and what
 * its names are resolved against in a store's answers.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  ResourceKind,
  ResourceRecord,
  ResourceReference,
} from '../../../lib/resources';
import {
  ownPromptFaults,
  type PromptSource,
  parseOwnPrompt,
  promptsThatNeed,
  storedPrompts,
} from '../../../lib/resources/ownPrompts';
import {
  LiveSessionKeys,
  type SessionKey,
} from '../../../lib/state/sessionKeys';
import { defaultProfileRules } from '../../../lib/toolSet';
import { OWN_GUIDE, ownProfile, ownPrompt } from '../../helpers/ownDocuments';

const CORE = defaultProfileRules('core');

const faultsOf = (text: string): readonly string[] => {
  const read = parseOwnPrompt(text);
  assert.ok(read !== 'plain' && 'faults' in read, text);
  return read.faults;
};

describe('parseOwnPrompt', () => {
  it('every key read; the text below as written', () => {
    const body = 'ABAP <fs>\n---\n{{x}}\r\n  ';
    assert.deepEqual(
      parseOwnPrompt(
        ownPrompt(
          [
            'name: check',
            'description: What it does',
            'tools: compact',
            'arguments:',
            '  - { name: object, description: The class, required: true }',
            '  - { name: depth, required: false }',
            '  - name: note',
            'profile: read-code',
            'guides: [a, b]',
          ],
          body,
        ),
      ),
      {
        name: 'check',
        description: 'What it does',
        tools: 'compact',
        profile: 'read-code',
        guides: ['a', 'b'],
        arguments: [
          { name: 'object', description: 'The class', required: true },
          { name: 'depth', required: false },
          { name: 'note', required: false },
        ],
        goal: body,
      },
    );
  });

  it('a name alone is enough; keys without a value are not given', () => {
    const bare = { name: 'x', guides: [], arguments: [], goal: 'Do it.' };
    assert.deepEqual(parseOwnPrompt(ownPrompt(['name: x'], 'Do it.')), bare);
    assert.deepEqual(
      parseOwnPrompt(
        ownPrompt(
          [
            'name: x',
            'description:',
            'tools:',
            'arguments:',
            'profile:',
            'guides:',
          ],
          'Do it.',
        ),
      ),
      bare,
    );
  });

  it('no frontmatter, an empty one, or one without a name: plain', () => {
    for (const text of [
      '',
      'Explain <this>.',
      'text\n---\nname: x\n---\n',
      ownPrompt([]),
      ownPrompt(['description: no name']),
    ]) {
      assert.equal(parseOwnPrompt(text), 'plain', text);
    }
  });

  it('a malformed key is a fault, with a name or without', () => {
    assert.deepEqual(faultsOf(ownPrompt(['model: x'])), [
      '"model" is no key of a prompt',
    ]);
    for (const [line, fault] of [
      ['description: ""', 'description is empty'],
      ['profile: 1', 'profile is not text: put it in quotes'],
      ['guides: [1]', 'an entry of guides is not text: put it in quotes'],
      ['guides: [null]', 'an entry of guides is empty'],
      ['arguments: {a: b}', 'arguments is no list'],
      ['arguments: [{}]', 'an argument: name is missing'],
      [
        'arguments: [{name: "a\\"b"}]',
        'an argument: name holds a quotation mark',
      ],
      [
        'arguments: [{name: " a"}]',
        'an argument: name is not one line, or has white space around it',
      ],
      [
        'arguments: [{name: a, required: "true"}]',
        'argument "a": required is neither true nor false',
      ],
    ] as const) {
      assert.deepEqual(faultsOf(ownPrompt(['name: x', line])), [fault]);
    }
  });
});

/** A store of what `add` was given: a document of the session `of`, or of none. */
function kept() {
  const keys = new LiveSessionKeys();
  const mine = keys.begin();
  const records: {
    readonly record: ResourceRecord;
    readonly of: SessionKey | undefined;
  }[] = [];
  const reached = (key: SessionKey | undefined) =>
    records.filter(({ of }) => of === undefined || of === key);
  const source: PromptSource = {
    list: async (key) =>
      reached(key).map(
        ({ record: { text: _text, ...reference } }): ResourceReference =>
          reference,
      ),
    read: async (key, uri) =>
      reached(key).find(({ record }) => record.uri === uri)?.record,
  };
  const add = (kind: ResourceKind, text: string, own = false): string => {
    const uri = `mcp-abap://resource/${String(records.length).padStart(32, '0')}`;
    records.push({
      of: own ? mine : undefined,
      record: {
        uri,
        kind,
        mime_type: 'text/markdown',
        scope: own ? 'session' : 'global',
        bytes: Buffer.byteLength(text),
        text,
      },
    });
    return uri;
  };
  return { source, mine, add };
}

describe('stored prompts', () => {
  it('a session’s own wins its name; the global one is neither offered nor judged', async () => {
    const { source, mine, add } = kept();
    const shared = add('prompt', ownPrompt(['name: x', 'guides: [none]']));
    const own = add('prompt', ownPrompt(['name: x']), true);
    const forMine = await storedPrompts(source, mine, CORE);
    assert.deepEqual(
      [forMine.prompts.map(({ place }) => place), forMine.faulty],
      [[own], []],
    );
    const forNone = await storedPrompts(source, undefined, CORE);
    assert.deepEqual(forNone.faulty, [
      { place: shared, name: 'x', faults: ['there is no guide none'] },
    ]);
  });

  it('of two global ones of a name the later is at fault', async () => {
    const { source, add } = kept();
    const first = add('prompt', ownPrompt(['name: x']));
    const second = add('prompt', ownPrompt(['name: x']));
    const { prompts, faulty } = await storedPrompts(source, undefined, CORE);
    assert.deepEqual(
      prompts.map(({ place }) => place),
      [first],
    );
    assert.deepEqual(faulty, [
      {
        place: second,
        name: 'x',
        faults: [`the name "x" is taken by the stored prompt ${first}`],
      },
    ]);
  });

  it('a profile a prompt names is one of its own family', async () => {
    const { source, mine, add } = kept();
    add('profile', ownProfile({ name: 'mine', tools: 'compact' }));
    assert.deepEqual(
      await ownPromptFaults(
        ownPrompt(['name: x', 'tools: core', 'profile: mine']),
        'global',
        source,
        mine,
        CORE,
      ),
      ['there is no tool profile "mine"'],
    );
  });

  it('a discard is stopped only by a prompt that would lose what it names', async () => {
    const { source, mine, add } = kept();
    const guide = add('guide', OWN_GUIDE);
    const spare = add('guide', OWN_GUIDE);
    const profile = add('profile', ownProfile({ name: 'mine' }));
    const needed = (uri: string) => promptsThatNeed(uri, source, mine, CORE);
    assert.deepEqual(await needed(guide), []);
    const prompt = add(
      'prompt',
      ownPrompt([
        'name: x',
        'tools: core',
        'profile: mine',
        `guides: ["${guide}"]`,
      ]),
    );
    const nameless = add('prompt', ownPrompt([`guides: ["${guide}"]`]));
    assert.deepEqual(await needed(guide), [`"x" (${prompt})`, nameless]);
    assert.deepEqual(await needed(profile), [`"x" (${prompt})`]);
    assert.deepEqual(await needed(spare), []);
    // The session's own of the name is not what the global prompt reaches.
    const own = add('profile', ownProfile({ name: 'mine' }), true);
    assert.deepEqual(await needed(own), []);
    // Nor is one that stands alone: the global prompt never reached it.
    add('prompt', ownPrompt(['name: y', 'tools: core', 'profile: lone']));
    const lone = add('profile', ownProfile({ name: 'lone' }), true);
    assert.deepEqual(await needed(lone), []);
    assert.deepEqual(await needed(profile), [`"x" (${prompt})`]);
  });
});
