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
          ' * @calls HandlerGet CLASS',
          ' * @calls HandlerWrite create CLASS',
          ' * @calls HandlerScript run',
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
      { tool: 'HandlerGet', value: 'CLASS' },
      { tool: 'HandlerWrite', value: 'create', type: 'CLASS' },
      { tool: 'HandlerScript', value: 'run' },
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
      parseHeader(FULL.replace('@calls GetClass', '@calls A B C D')),
      { problems: ['@calls takes a tool and at most an action and a type'] },
    );
    for (const text of ['A  B', 'A B  C']) {
      assert.deepEqual(
        parseHeader(FULL.replace('@calls GetClass', `@calls ${text}`)),
        { problems: ['@calls takes a tool and at most an action and a type'] },
        text,
      );
    }
    assert.deepEqual(
      parseHeader(
        FULL.replace('@calls [GetSqlQuery]', '@calls [HandlerRead PACKAGE]'),
      ),
      { problems: ['@calls takes a tool and at most an action and a type'] },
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

  it('takes only optional @calls where the header declares routes, and reads temporary-class writes', () => {
    const optional = FULL.replace(' * @calls GetClass\n', '')
      .replace(' * @calls GetPackageContents\n', '')
      .replace(
        ' * @calls [GetSqlQuery]',
        [
          ' * @calls [GetSqlQuery]',
          ' * @calls [CreateClass]',
          ' * @calls [UpdateClass]',
          ' * @calls [ActivateClass]',
          ' * @calls [RuntimeRunClass]',
          ' * @calls [DeleteClass]',
          ' * @route sql: tool GetSqlQuery; when read',
          ' * @route write: temporary-class writes; when write',
        ].join('\n'),
      );
    const header = parseHeader(optional);
    assert.ok(!('problems' in header), JSON.stringify(header));
    assert.deepEqual(header.routes, [
      {
        name: 'sql',
        needs: [{ kind: 'tool', tool: 'GetSqlQuery' }],
        when: 'read',
      },
      {
        name: 'write',
        needs: [{ kind: 'temporary-class', writes: true }],
        when: 'write',
      },
    ]);
    // Without a route, a header of optional tools alone still lacks @calls.
    assert.deepEqual(
      parseHeader(
        FULL.replace(' * @calls GetClass\n', '').replace(
          ' * @calls GetPackageContents\n',
          '',
        ),
      ),
      { problems: ['@calls is missing'] },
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

/** `FULL` with `lines` added before its `@set`. */
function withTags(...lines: readonly string[]): string {
  return FULL.replace(' * @set core', [...lines, ' * @set core'].join('\n'));
}

/** The problems of `code`'s header; none where it is complete. */
function problemsOf(code: string): readonly string[] {
  const header = parseHeader(code);
  return 'problems' in header ? header.problems : [];
}

describe('parseHeader: @purpose and @route', () => {
  it('reads a purpose: one sentence of at most 160 characters, a verb first', () => {
    const header = parseHeader(
      withTags(' * @purpose Reads the classes of a package, one by one.'),
    );
    assert.ok(!('problems' in header), JSON.stringify(header));
    assert.equal(header.purpose, 'Reads the classes of a package, one by one.');
    const none = parseHeader(FULL);
    assert.ok(!('problems' in none));
    assert.equal(none.purpose, undefined);
    assert.deepEqual(none.routes, []);
  });

  it('refuses a purpose too long, without a verb first, or of two sentences', () => {
    assert.deepEqual(
      problemsOf(withTags(` * @purpose Reads ${'a'.repeat(160)}.`)),
      ['@purpose is longer than 160 characters'],
    );
    assert.deepEqual(
      problemsOf(withTags(' * @purpose The classes of a package.')),
      ['@purpose opens with a verb'],
    );
    assert.deepEqual(
      problemsOf(withTags(' * @purpose Reads classes. Stores them.')),
      ['@purpose is one sentence ending with a full stop'],
    );
    assert.deepEqual(problemsOf(withTags(' * @purpose Reads classes')), [
      '@purpose is one sentence ending with a full stop',
    ]);
  });

  it('reads the routes in order, each with its means and its case', () => {
    const header = parseHeader(
      withTags(
        ' * @calls [CreateClass]',
        ' * @calls [DeleteClass]',
        ' * @rfc [RPY_PROGRAM_READ]',
        ' * @route rfc: rfc RPY_PROGRAM_READ; when the includes are named',
        ' * @route sql+temporary-class: tool GetSqlQuery, temporary-class',
        ' * @route temporary-class: temporary-class',
      ),
    );
    assert.ok(!('problems' in header), JSON.stringify(header));
    assert.deepEqual(header.routes, [
      {
        name: 'rfc',
        needs: [{ kind: 'rfc', module: 'RPY_PROGRAM_READ', writes: false }],
        when: 'the includes are named',
      },
      {
        name: 'sql+temporary-class',
        needs: [
          { kind: 'tool', tool: 'GetSqlQuery' },
          { kind: 'temporary-class', writes: false },
        ],
      },
      {
        name: 'temporary-class',
        needs: [{ kind: 'temporary-class', writes: false }],
      },
    ]);
  });

  it('reads a route that needs only the tools @calls names: its name alone', () => {
    const header = parseHeader(withTags(' * @route adt', ' * @route library'));
    assert.ok(!('problems' in header), JSON.stringify(header));
    assert.deepEqual(header.routes, [
      { name: 'adt', needs: [] },
      { name: 'library', needs: [] },
    ]);
  });

  it('refuses a route written otherwise, or needing what the header leaves undeclared', () => {
    assert.deepEqual(problemsOf(withTags(' * @route sql GetSqlQuery')), [
      '@route is <name>, or <name>: <means>, …[; when <words>]',
    ]);
    assert.deepEqual(problemsOf(withTags(' * @route sql: sql')), [
      '@route is <name>, or <name>: <means>, …[; when <words>]',
    ]);
    assert.deepEqual(
      problemsOf(withTags(' * @route sql: tool GetSqlQuery; if asked')),
      ['@route is <name>, or <name>: <means>, …[; when <words>]'],
    );
    assert.deepEqual(problemsOf(withTags(' * @route Sql: tool GetSqlQuery')), [
      '@route is <name>, or <name>: <means>, …[; when <words>]',
    ]);
    assert.deepEqual(problemsOf(withTags(' * @route sql: tool GetDdl')), [
      '@route sql needs GetDdl, which no @calls names',
    ]);
    assert.deepEqual(problemsOf(withTags(' * @route rfc: rfc RFC_READ_TEXT')), [
      '@route rfc needs RFC_READ_TEXT, which no @rfc names',
    ]);
    assert.deepEqual(
      problemsOf(withTags(' * @route temporary-class: temporary-class')),
      [
        '@route temporary-class needs a temporary class: @calls names CreateClass and DeleteClass',
      ],
    );
    assert.deepEqual(
      problemsOf(
        withTags(
          ' * @route sql: tool GetSqlQuery',
          ' * @route sql: tool GetClass',
        ),
      ),
      ['@route sql is given twice'],
    );
  });
});

describe('parseHeader: @tables', () => {
  it('reads the tables, upper-case, each once, in order, over one tag or several', () => {
    const header = parseHeader(
      withTags(' * @tables DOKHL, DOKTL', ' * @tables /ABC/T1, DOKHL'),
    );
    assert.ok(!('problems' in header), JSON.stringify(header));
    assert.deepEqual(header.tables, ['DOKHL', 'DOKTL', '/ABC/T1']);
    const none = parseHeader(FULL);
    assert.ok(!('problems' in none));
    assert.deepEqual(none.tables, []);
  });

  it('refuses an empty tag, a lower-case name, a pattern or a name longer than 30', () => {
    const words =
      '@tables names upper-case table names (A-Z, 0-9, _ and /, at most 30), separated by ","';
    for (const text of [
      '',
      'dokhl',
      'DOK*',
      'DOKHL,',
      'DOKHL DOKTL',
      'A'.repeat(31),
    ]) {
      assert.deepEqual(
        problemsOf(withTags(` * @tables ${text}`.trimEnd())),
        [words],
        text,
      );
    }
  });

  it('needs the SQL read tool of its set in @calls', () => {
    const withoutSql = withTags(' * @tables DOKHL').replace(
      ' * @calls [GetSqlQuery]\n',
      '',
    );
    assert.deepEqual(problemsOf(withoutSql), [
      '@tables needs the SQL read tool in @calls: GetSqlQuery or GetTableContents',
    ]);
    const tableContents = withoutSql.replace(
      ' * @calls GetClass',
      ' * @calls GetClass\n * @calls GetTableContents',
    );
    assert.deepEqual(problemsOf(tableContents), []);
    const compact = withoutSql.replace(' * @set core', ' * @set compact');
    assert.deepEqual(problemsOf(compact), [
      '@tables needs the SQL read tool in @calls: HandlerGetData',
    ]);
    assert.deepEqual(
      problemsOf(
        compact.replace(
          ' * @calls GetClass',
          ' * @calls GetClass\n * @calls [HandlerGetData]',
        ),
      ),
      [],
    );
  });
});

describe('parseHeader: @rfc … writes', () => {
  it('reads the author’s word that a module writes, required or optional, and carries it to the route', () => {
    const header = parseHeader(
      withTags(
        ' * @rfc BAPI_XBP_JOB_DELETE writes',
        ' * @rfc [BAPI_XBP_JOB_ABORT] writes',
        ' * @rfc RFC_READ_TEXT',
        ' * @route rfc: rfc BAPI_XBP_JOB_DELETE, rfc RFC_READ_TEXT',
      ),
    );
    assert.ok(!('problems' in header), JSON.stringify(header));
    assert.deepEqual(header.rfc, ['BAPI_XBP_JOB_DELETE', 'RFC_READ_TEXT']);
    assert.deepEqual(header.rfcWhenAllowed, ['BAPI_XBP_JOB_ABORT']);
    assert.deepEqual(header.rfcWrites, [
      'BAPI_XBP_JOB_DELETE',
      'BAPI_XBP_JOB_ABORT',
    ]);
    assert.deepEqual(header.routes, [
      {
        name: 'rfc',
        needs: [
          { kind: 'rfc', module: 'BAPI_XBP_JOB_DELETE', writes: true },
          { kind: 'rfc', module: 'RFC_READ_TEXT', writes: false },
        ],
      },
    ]);
  });

  it('refuses another word after the module', () => {
    assert.deepEqual(problemsOf(withTags(' * @rfc RFC_READ_TEXT reads')), [
      '@rfc names one function module, or [one] where optional, with writes after it where the module changes the system',
    ]);
  });
});
