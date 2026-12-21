/**
 * The library script header (spec §4): the script's typed header (lib's
 * `parseScriptHeader`) and the library's own tags — `@calls`, `@runs`,
 * `@stores`, `@set`, `@group` —, read by plain code.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseHeader } from '../index';

const FULL = [
  '/**',
  ' * @script classes',
  ' * @description Reads the classes of a package. Returns the URI of the',
  ' * index resource and the counts; stores resources.',
  ' * @input {"type": "object", "properties": {',
  ' *   "package": {"type": "string", "description": "The package whose classes are read"}',
  ' * }, "required": ["package"]}',
  ' * @output {"type": "object", "properties": {"index_uri": {"type": "string"}}}',
  ' * @calls GetClass',
  ' * @calls GetPackageContents',
  ' * @calls [GetSqlQuery]',
  ' * @set core',
  ' * @group analysis',
  ' */',
  "const answer = await mcp.call('GetClass', { class_name: 'X' });",
].join('\n');

/** `FULL` without the lines whose tag is `tag`. */
function without(tag: string): string {
  return FULL.split('\n')
    .filter((line) => !line.startsWith(` * @${tag} `))
    .join('\n');
}

describe('parseHeader', () => {
  it('parses a full header: the typed interface and the library tags', () => {
    const header = parseHeader(FULL);
    assert.ok(!('problems' in header), JSON.stringify(header));
    assert.equal(header.script.name, 'classes');
    assert.equal(
      header.script.description,
      'Reads the classes of a package. Returns the URI of the index resource and the counts; stores resources.',
    );
    assert.deepEqual(header.script.inputSource, {
      type: 'object',
      properties: {
        package: {
          type: 'string',
          description: 'The package whose classes are read',
        },
      },
      required: ['package'],
    });
    assert.deepEqual(header.calls, [
      { tool: 'GetClass' },
      { tool: 'GetPackageContents' },
    ]);
    assert.deepEqual(header.callsWhenServed, ['GetSqlQuery']);
    assert.deepEqual(header.runs, []);
    assert.deepEqual(header.stores, []);
    assert.equal('kind' in header, false);
    assert.equal(header.set, 'core');
    assert.equal(header.group, 'analysis');
  });

  it('reads @kind, a @calls value and @runs', () => {
    const header = parseHeader(
      FULL.replace(
        ' * @calls GetClass\n',
        [
          ' * @calls HandlerCreate CLASS',
          ' * @calls GetClass',
          ' * @runs analysis/corpus',
          ' * @runs analysis/call-graph',
          ' * @kind onprem',
          '',
        ].join('\n'),
      ),
    );
    assert.ok(!('problems' in header), JSON.stringify(header));
    assert.deepEqual(header.calls, [
      { tool: 'HandlerCreate', value: 'CLASS' },
      { tool: 'GetClass' },
      { tool: 'GetPackageContents' },
    ]);
    assert.deepEqual(header.runs, ['analysis/corpus', 'analysis/call-graph']);
    assert.equal(header.kind, 'onprem');
    const cloud = parseHeader(
      FULL.replace('@set core', '@kind cloud\n * @set core'),
    );
    assert.ok(!('problems' in cloud));
    assert.equal(cloud.kind, 'cloud');
  });

  it('reads @stores: the kinds of data it stores', () => {
    const header = parseHeader(
      FULL.replace(
        '@set core',
        '@stores corpus-index\n * @stores code-facts.enhancement_calls\n * @set core',
      ),
    );
    assert.ok(!('problems' in header), JSON.stringify(header));
    assert.deepEqual(header.stores, [
      'corpus-index',
      'code-facts.enhancement_calls',
    ]);
    assert.equal('after' in header, false);
  });

  it('names a @stores it cannot read', () => {
    for (const text of ['Corpus', 'corpus_index', 'a/b', 'a b', '-a', '']) {
      assert.deepEqual(
        parseHeader(FULL.replace('@set core', `@stores ${text}\n * @set core`)),
        {
          problems: [
            '@stores names a kebab-case kind, with a .part where it stores a part',
          ],
        },
        text,
      );
    }
  });

  it('names a @kind, @calls or @runs it cannot read', () => {
    assert.deepEqual(
      parseHeader(FULL.replace('@set core', '@kind lunar\n * @set core')),
      { problems: ['@kind must be onprem or cloud'] },
    );
    assert.deepEqual(
      parseHeader(FULL.replace('@calls GetClass', '@calls A B C')),
      { problems: ['@calls takes a tool and at most one value'] },
    );
    assert.deepEqual(
      parseHeader(
        FULL.replace('@calls [GetSqlQuery]', '@calls [HandlerGet PACKAGE]'),
      ),
      { problems: ['@calls takes a tool and at most one value'] },
    );
    assert.deepEqual(
      parseHeader(FULL.replace('@set core', '@runs corpus\n * @set core')),
      { problems: ['@runs names <group>/<name>'] },
    );
    assert.deepEqual(
      parseHeader(FULL.replace('@set core', '@runs a/b/c\n * @set core')),
      { problems: ['@runs names <group>/<name>'] },
    );
  });

  it('names a missing library tag', () => {
    assert.deepEqual(parseHeader(without('calls')), {
      problems: ['@calls is missing'],
    });
    assert.deepEqual(parseHeader(without('group')), {
      problems: ['@group is missing'],
    });
    assert.deepEqual(parseHeader(FULL.replace('@set core', '@set full')), {
      problems: ['@set must be core or compact'],
    });
    assert.deepEqual(
      parseHeader(FULL.replace('@calls [GetSqlQuery]', '@calls []')),
      {
        problems: ['@calls is missing'],
      },
    );
  });

  it('passes on the typed header’s problems, and names a script without one', () => {
    assert.deepEqual(parseHeader(without('input')), {
      problems: ['@input is missing'],
    });
    assert.deepEqual(parseHeader('return 1'), {
      problems: ['no typed header (@script)'],
    });
    const old = FULL.replace(' * @script classes\n', '');
    assert.deepEqual(parseHeader(old), {
      problems: ['no typed header (@script)'],
    });
  });

  it('a script without @output returns nothing', () => {
    const header = parseHeader(without('output'));
    assert.ok(!('problems' in header));
    assert.equal(header.script.output, undefined);
  });
});
