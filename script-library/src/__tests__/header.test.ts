/**
 * The library script header (spec §4): the script's typed header (lib's
 * `parseScriptHeader`) and the library's own tags — `@calls`, `@set`,
 * `@group` —, read by plain code.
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
  ' * @group analytics',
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
    assert.deepEqual(header.calls, ['GetClass', 'GetPackageContents']);
    assert.deepEqual(header.callsWhenServed, ['GetSqlQuery']);
    assert.equal(header.set, 'core');
    assert.equal(header.group, 'analytics');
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
