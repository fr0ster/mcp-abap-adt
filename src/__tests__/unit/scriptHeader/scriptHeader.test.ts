/**
 * A script's typed header (`@script`, `@description`, `@input`, `@output`):
 * read by plain code, its interface on one line, `args` checked against its
 * `@input`.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseScriptHeader,
  type ScriptHeader,
  scriptArgsProblems,
  scriptArgsRefusalWords,
  scriptSignature,
} from '../../../lib/scriptHeader';

const INPUT = {
  type: 'object',
  properties: {
    text: { type: 'string', description: 'The text whose words are counted.' },
    letter_case: { enum: ['fold', 'keep'], description: 'How case counts.' },
    top: { type: 'integer' },
    root: {
      type: 'object',
      properties: { type: { type: 'string' }, name: { type: 'string' } },
      required: ['type', 'name'],
    },
    names: { type: 'array', items: { type: 'string' } },
  },
  required: ['text', 'letter_case'],
};

const OUTPUT = {
  type: 'object',
  properties: { words: { type: 'integer' } },
  required: ['words'],
};

/** A script whose header spreads its JSON over several lines, as the library writes it. */
function script(lines: readonly string[]): string {
  return [
    '/**',
    ...lines.map((line) => ` * ${line}`),
    ' */',
    'return { words: 1 };',
  ].join('\n');
}

const FULL = script([
  '@script word-stats',
  '@description Counts the words of a text; returns the count;',
  'stores nothing.',
  `@input ${JSON.stringify(INPUT, null, 2).split('\n').join('\n * ')}`,
  `@output ${JSON.stringify(OUTPUT)}`,
  '@calls ReadResource',
  '@set core',
]);

function header(code: string): ScriptHeader {
  const parsed = parseScriptHeader(code);
  assert.ok(
    parsed !== undefined && !('problems' in parsed),
    JSON.stringify(parsed),
  );
  return parsed;
}

describe('parseScriptHeader', () => {
  it('reads a full header: name, one-line description, both schemas, the other tags', () => {
    const read = header(FULL);
    assert.equal(read.name, 'word-stats');
    assert.equal(
      read.description,
      'Counts the words of a text; returns the count; stores nothing.',
    );
    assert.deepEqual(read.inputSource, INPUT);
    assert.deepEqual(read.outputSource, OUTPUT);
    assert.deepEqual(read.tags, [
      { name: 'calls', text: 'ReadResource' },
      { name: 'set', text: 'core' },
    ]);
  });

  it('without @output the script returns nothing', () => {
    const read = header(
      script([
        '@script noop',
        '@description Logs a message; returns nothing.',
        '@input {"type": "object", "properties": {}}',
      ]),
    );
    assert.equal(read.output, undefined);
    assert.equal(read.outputSource, undefined);
  });

  it('a script without a leading block, or a block without @script, has no typed header', () => {
    assert.equal(parseScriptHeader('return 1'), undefined);
    assert.equal(parseScriptHeader('// @script x\nreturn 1'), undefined);
    assert.equal(
      parseScriptHeader(
        '/**\n * Plain doc comment.\n * @summary old\n */\nreturn 1',
      ),
      undefined,
    );
  });

  it('names each missing tag', () => {
    assert.deepEqual(parseScriptHeader(script(['@script x'])), {
      problems: ['@description is missing', '@input is missing'],
    });
  });

  it('refuses JSON that does not parse, a non-object, an unknown keyword, a non-object input', () => {
    const problemsOf = (input: string): readonly string[] => {
      const parsed = parseScriptHeader(
        script(['@script x', '@description d', `@input ${input}`]),
      );
      assert.ok(parsed !== undefined && 'problems' in parsed);
      return parsed.problems;
    };
    assert.deepEqual(problemsOf('{"type": "object",'), ['@input is not JSON']);
    assert.deepEqual(problemsOf('[1]'), ['@input is not a JSON object']);
    assert.deepEqual(
      problemsOf(
        '{"type": "object", "properties": {"a": {"type": "string", "pattern": "x"}}}',
      ),
      ['@input.properties.a: the keyword pattern is not one a script declares'],
    );
    assert.deepEqual(problemsOf('{"type": "string"}'), [
      '@input must be an object schema: "type": "object"',
    ]);
    assert.deepEqual(
      problemsOf('{"type": "object", "required": ["a"], "properties": {}}'),
      ['@input.required: a is no property'],
    );
  });

  it('reads the kind of data an arg takes (dataKind), a kebab-case name with an optional part', () => {
    const inputOf = (kind: string) =>
      parseScriptHeader(
        script([
          '@script x',
          '@description d',
          `@input {"type": "object", "properties": {"index": {"type": "string", "dataKind": ${JSON.stringify(kind)}}}}`,
        ]),
      );
    for (const kind of ['corpus-index', 'code-facts.enhancement_calls', 'x2']) {
      const parsed = inputOf(kind);
      assert.ok(parsed !== undefined && !('problems' in parsed), kind);
      assert.equal(parsed.input.properties?.[0]?.schema.dataKind, kind);
    }
    for (const kind of [
      '',
      'Corpus',
      'corpus_index',
      '-x',
      'x-',
      'a--b',
      'a.',
      '.a',
      'a.b.c',
      'a b',
    ]) {
      assert.deepEqual(
        inputOf(kind),
        {
          problems: [
            '@input.properties.index.dataKind: must be a kebab-case name, with a .part where it takes a part',
          ],
        },
        kind,
      );
    }
  });

  it('refuses a name that is not plain, an empty tag and a tag given twice', () => {
    assert.deepEqual(
      parseScriptHeader(
        script([
          '@script a b',
          '@description',
          '@input {"type": "object"}',
          '@input {"type": "object"}',
        ]),
      ),
      {
        problems: [
          '@script must be a plain name: letters, digits, - and _, nothing else',
          '@description is empty',
          '@input is given more than once',
        ],
      },
    );
  });
});

describe('scriptSignature', () => {
  it('shows the args with their types, enum values and ? for an optional one, then what it returns', () => {
    assert.equal(
      scriptSignature(header(FULL)),
      'word-stats(text: string, letter_case: "fold"|"keep", top?: integer, root?: { type, name }, names?: string[]) → { words: integer } — Counts the words of a text; returns the count; stores nothing.',
    );
  });

  it('names the fields of the answer: a scalar with its type, an array by its name, an object by its own members one level down; none without @output', () => {
    const read = header(
      script([
        '@script answer',
        '@description Returns the URIs.',
        '@input {"type": "object", "properties": {}}',
        '@output {"type": "object", "properties": {"index_uri": {"type": "string"}, "count": {"type": ["integer", "null"]}, "mode": {"enum": ["a", "b"]}, "resources": {"type": "array", "items": {"type": "string"}}, "facts": {"type": "object", "properties": {"x": {"type": "string"}, "deep": {"type": "object", "properties": {"y": {"type": "string"}}}}}, "loose": {}}}',
      ]),
    );
    assert.equal(
      scriptSignature(read),
      'answer() → { index_uri: string, count: integer|null, mode: "a"|"b", resources, facts: { x: string, deep }, loose } — Returns the URIs.',
    );
    const bare = header(
      script([
        '@script bare',
        '@description Returns nothing.',
        '@input {"type": "object"}',
      ]),
    );
    assert.equal(scriptSignature(bare), 'bare() → Returns nothing.');
  });

  it('writes a long argument list short: {…} for an object, a string by its name, enums and arrays kept', () => {
    const read = header(
      script([
        '@script wide',
        '@description Returns one.',
        '@input {"type": "object", "properties": {"alpha_name": {"type": "string"}, "beta_name": {"type": "string"}, "gamma_name": {"type": "string"}, "delta_name": {"type": "string"}, "epsilon_name": {"type": "string"}, "root": {"type": "object", "properties": {"type": {"type": "string"}, "name": {"type": "string"}}, "required": ["type"]}, "mode": {"enum": ["a", "b"]}, "names": {"type": "array", "items": {"type": "string"}}}, "required": ["alpha_name"]}',
      ]),
    );
    assert.equal(
      scriptSignature(read),
      'wide(alpha_name, beta_name?, gamma_name?, delta_name?, epsilon_name?, root?: {…}, mode?: "a"|"b", names?: string[]) → Returns one.',
    );
  });

  it('names alternatives of which one must be given', () => {
    const read = header(
      script([
        '@script pick',
        '@description Returns one.',
        '@input {"type": "object", "properties": {"a": {"type": "string"}, "b": {"type": "string"}}, "anyOf": [{"required": ["a"]}, {"required": ["b"]}]}',
      ]),
    );
    assert.equal(
      scriptSignature(read),
      'pick(a?: string, b?: string; give a, or b) → Returns one.',
    );
  });
});

describe('scriptArgsProblems', () => {
  const read = header(FULL);

  it('accepts args the input takes', () => {
    assert.deepEqual(
      scriptArgsProblems(read, {
        text: 'a b',
        letter_case: 'fold',
        top: 3,
        root: { type: 'CLAS', name: 'X' },
        names: ['a'],
        extra: true,
      }),
      [],
    );
  });

  it('names each missing or invalid field by its place', () => {
    assert.deepEqual(
      scriptArgsProblems(read, {
        letter_case: 'upper',
        top: 1.5,
        root: { type: 'CLAS' },
        names: ['a', 2],
      }),
      [
        'args.text: required',
        'args.letter_case: must be one of "fold", "keep"',
        'args.top: must be integer',
        'args.root.name: required',
        'args.names[1]: must be string',
      ],
    );
  });

  it('names alternatives none of which is met', () => {
    const pick = header(
      script([
        '@script pick',
        '@description Returns one.',
        '@input {"type": "object", "properties": {"a": {"type": "string"}, "b": {"type": "string"}}, "anyOf": [{"required": ["a"]}, {"required": ["b"]}]}',
      ]),
    );
    assert.deepEqual(scriptArgsProblems(pick, {}), ['args: give a, or b']);
    assert.deepEqual(scriptArgsProblems(pick, { b: 'x' }), []);
  });

  it('refuses a member not taken where additionalProperties is false', () => {
    const closed = header(
      script([
        '@script closed',
        '@description Returns nothing.',
        '@input {"type": "object", "properties": {}, "additionalProperties": false}',
      ]),
    );
    assert.deepEqual(scriptArgsProblems(closed, { x: 1 }), [
      'args.x: not taken',
    ]);
  });

  it('the refusal words quote the input the script takes', () => {
    const words = scriptArgsRefusalWords(read, ['args.text: required']);
    assert.ok(
      words.startsWith(
        'args do not match the input of script word-stats: args.text: required. It takes: ',
      ),
    );
    assert.ok(words.includes(JSON.stringify(INPUT)), words);
    assert.ok(words.endsWith('; nothing was started'));
  });
});
