/**
 * The library script header (spec §4): the `@` lines of a script's leading
 * `/** … *\/` block, read by plain code.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseHeader } from '../index';

const FULL = [
  '/**',
  ' * @summary Reads the classes of a package.',
  ' * @arg package string The package whose classes are read',
  ' * @arg parallel number How many session keys the script uses',
  ' * @returns The URI of the index resource and the counts.',
  ' * @calls GetClass',
  ' * @calls GetPackageContents',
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
  it('parses a full header', () => {
    assert.deepEqual(parseHeader(FULL), {
      summary: 'Reads the classes of a package.',
      args: [
        {
          name: 'package',
          type: 'string',
          description: 'The package whose classes are read',
        },
        {
          name: 'parallel',
          type: 'number',
          description: 'How many session keys the script uses',
        },
      ],
      returns: 'The URI of the index resource and the counts.',
      calls: ['GetClass', 'GetPackageContents'],
      callsWhenServed: [],
      set: 'core',
      group: 'analytics',
    });
  });

  it('names each missing tag', () => {
    for (const tag of ['summary', 'returns', 'calls', 'set', 'group']) {
      assert.deepEqual(parseHeader(without(tag)), { missing: [tag] }, tag);
    }
    assert.deepEqual(parseHeader(without('summary').replace('@set', 'x')), {
      missing: ['summary', 'set'],
    });
  });

  it('takes a script without args', () => {
    const parsed = parseHeader(without('arg'));
    assert.ok(!('missing' in parsed));
    assert.deepEqual(parsed.args, []);
  });

  it('names a set that is neither core nor compact, and an arg without a description', () => {
    assert.deepEqual(parseHeader(FULL.replace('@set core', '@set full')), {
      missing: ['set'],
    });
    assert.deepEqual(
      parseHeader(
        FULL.replace(
          '@arg package string The package whose classes are read',
          '@arg package string',
        ),
      ),
      { missing: ['arg'] },
    );
  });

  it('keeps a multi-word arg description, and a continued line', () => {
    const parsed = parseHeader(
      FULL.replace(
        ' * @returns The URI',
        ' * @returns The URI\n *   of the index resource,\n * and then',
      ),
    );
    assert.ok(!('missing' in parsed));
    assert.equal(
      parsed.args[0]?.description,
      'The package whose classes are read',
    );
    assert.equal(
      parsed.returns,
      'The URI of the index resource, and then of the index resource and the counts.',
    );
  });

  it('reads an arg in brackets as optional, and refuses empty brackets', () => {
    const parsed = parseHeader(
      FULL.replace('@arg parallel number', '@arg [parallel] number'),
    );
    assert.ok(!('missing' in parsed));
    assert.deepEqual(parsed.args[1], {
      name: 'parallel',
      type: 'number',
      description: 'How many session keys the script uses',
      optional: true,
    });
    assert.equal('optional' in (parsed.args[0] ?? {}), false);
    assert.deepEqual(
      parseHeader(FULL.replace('@arg parallel number', '@arg [] number')),
      { missing: ['arg'] },
    );
  });

  it('reads a tool in brackets as one called only where served, and needs one called always', () => {
    const parsed = parseHeader(
      FULL.replace(
        ' * @calls GetClass',
        ' * @calls GetClass\n * @calls [GetSqlQuery]',
      ),
    );
    assert.ok(!('missing' in parsed));
    assert.deepEqual(parsed.calls, ['GetClass', 'GetPackageContents']);
    assert.deepEqual(parsed.callsWhenServed, ['GetSqlQuery']);
    assert.deepEqual(
      parseHeader(
        FULL.replace(' * @calls GetClass', ' * @calls [GetClass]').replace(
          ' * @calls GetPackageContents',
          ' * @calls [GetPackageContents]',
        ),
      ),
      { missing: ['calls'] },
    );
    assert.deepEqual(
      parseHeader(
        FULL.replace(' * @calls GetClass', ' * @calls GetClass\n * @calls []'),
      ),
      { missing: ['calls'] },
    );
  });

  it('reads only the leading block, after white space', () => {
    assert.ok(!('missing' in parseHeader(`\n\n  ${FULL}`)));
    const later = `const x = 1;\n${FULL}`;
    assert.deepEqual(parseHeader(later), {
      missing: ['summary', 'returns', 'calls', 'set', 'group'],
    });
  });

  it('has everything missing in a file without a leading block', () => {
    for (const code of [
      '',
      "mcp.call('GetClass', {});",
      '/* @summary not a doc block */',
      '/** @summary never closed',
    ]) {
      assert.deepEqual(
        parseHeader(code),
        { missing: ['summary', 'returns', 'calls', 'set', 'group'] },
        code,
      );
    }
  });
});
