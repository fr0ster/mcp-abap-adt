/**
 * An own guide is one SKILL.md: its frontmatter read (`readFrontmatter`),
 * its `name` and `description` judged by the Agent Skills specification's
 * rules, every fault named; nothing else of it is looked at.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFrontmatter } from '../../../lib/resources/frontmatter';
import { guideFaults } from '../../../lib/resources/ownGuides';
import { OWN_GUIDE } from '../../helpers/ownDocuments';

const guide = (...lines: string[]) => ['---', ...lines, '---', 'x'].join('\n');
const NAME = 'name: a-guide';
const DESCRIPTION = 'description: What it says';

describe('readFrontmatter', () => {
  it('answers the keys as JSON values and the text below as written', () => {
    assert.deepEqual(
      readFrontmatter(
        '---\r\nname: a\r\nlist: [1, {b: true}]\r\n---\r\n# x\r\n---\r\ny',
      ),
      {
        keys: { name: 'a', list: [1, { b: true }] },
        body: '# x\r\n---\r\ny',
      },
    );
  });

  it('an empty one has no keys; a document without one is told from a faulty one', () => {
    assert.deepEqual(readFrontmatter('---\n---'), { keys: {}, body: '' });
    assert.deepEqual(readFrontmatter('---\n# only a remark\n---\n'), {
      keys: {},
      body: '',
    });
    for (const text of ['', 'text', '\n---\nname: a\n---\n', '----\n']) {
      assert.equal(readFrontmatter(text), undefined, text);
    }
  });

  it('a faulty one is told with the line of the document, and nothing of its text', () => {
    const faults = (text: string) => {
      const read = readFrontmatter(text);
      assert.ok(read !== undefined && 'faults' in read, text);
      return read.faults;
    };
    assert.deepEqual(faults('---\nname: a\n'), [
      'the frontmatter has no closing line ---',
    ]);
    assert.deepEqual(faults('---\n- a\n---\n'), [
      'the frontmatter is not a mapping of keys',
    ]);
    const [repeated = ''] = faults('---\nsecret: 1\nsecret: 2\n---\n');
    assert.ok(repeated.includes('(line 3, column 1)'), repeated);
    assert.equal(repeated.includes('secret'), false);
  });

  it('a scalar between the lines is no mapping, null written out included', () => {
    for (const stated of ['null', '~', 'just text', '.inf', '7']) {
      assert.deepEqual(
        readFrontmatter(`---\n${stated}\n---\n`),
        { faults: ['the frontmatter is not a mapping of keys'] },
        stated,
      );
    }
  });

  it('a byte order mark before the first line is no part of it', () => {
    assert.deepEqual(readFrontmatter('\uFEFF---\r\nname: a\r\n---\r\nx'), {
      keys: { name: 'a' },
      body: 'x',
    });
    assert.deepEqual(guideFaults(`\uFEFF${OWN_GUIDE}`), []);
    assert.equal(readFrontmatter('\uFEFFtext'), undefined);
  });

  it('an alias is not taken: a few lines of them state a document of any size', () => {
    const lines = ['a0: &a0 [x, x]'];
    for (let at = 1; at < 4; at += 1) {
      lines.push(`a${at}: &a${at} [*a${at - 1}, *a${at - 1}]`);
    }
    const read = readFrontmatter(`---\n${lines.join('\n')}\n---\n`);
    assert.ok(read !== undefined && 'faults' in read);
    assert.ok(read.faults[0]?.includes('uses an alias'), read.faults[0]);
  });
});

describe('the faults of a guide', () => {
  it('none, with any other field and any text', () => {
    assert.deepEqual(guideFaults(OWN_GUIDE), []);
    assert.deepEqual(
      guideFaults(
        guide(
          NAME,
          DESCRIPTION,
          'allowed-tools: Bash(rm *)',
          'metadata: {a: [1]}',
          'anything: 1',
        ),
      ),
      [],
    );
    assert.deepEqual(
      guideFaults(guide(`name: ${'a'.repeat(64)}`, DESCRIPTION)),
      [],
    );
    assert.deepEqual(
      guideFaults(guide(NAME, `description: ${'é'.repeat(1024)}`)),
      [],
    );
  });

  for (const [what, text, faults] of [
    [
      'no frontmatter',
      '# A guide',
      ['it has no frontmatter: its first line is not ---'],
    ],
    ['no name', guide(DESCRIPTION), ['name is missing']],
    [
      'a name that is no text',
      guide('name: 12', DESCRIPTION),
      ['name is not text: put it in quotes'],
    ],
    [
      'an empty name',
      guide("name: ''", DESCRIPTION),
      ['name has 0 characters, not 1 to 64'],
    ],
    [
      'a long name',
      guide(`name: ${'a'.repeat(65)}`, DESCRIPTION),
      ['name has 65 characters, not 1 to 64'],
    ],
    [
      'a name of other characters',
      guide('name: My guide', DESCRIPTION),
      ['name holds a character other than a to z, 0 to 9 and the hyphen'],
    ],
    ...['-a', 'a-', 'a--b'].map(
      (name) =>
        [
          `the name ${name}`,
          guide(`name: '${name}'`, DESCRIPTION),
          ['name begins or ends with a hyphen, or has two in a row'],
        ] as const,
    ),
    ['no description', guide(NAME), ['description is missing']],
    [
      'a description that is no text',
      guide(NAME, 'description: [a]'),
      ['description is not text: put it in quotes'],
    ],
    [
      'a blank description',
      guide(NAME, "description: ' '"),
      ['description is empty'],
    ],
    [
      'a long description',
      guide(NAME, `description: ${'a'.repeat(1025)}`),
      ['description has 1025 characters, not 1 to 1024'],
    ],
    [
      'several at once',
      guide(`name: -${'A'.repeat(64)}`),
      [
        'name has 65 characters, not 1 to 64',
        'name holds a character other than a to z, 0 to 9 and the hyphen',
        'name begins or ends with a hyphen, or has two in a row',
        'description is missing',
      ],
    ],
  ] as const) {
    it(what, () => {
      assert.deepEqual(guideFaults(text), faults);
    });
  }
});
