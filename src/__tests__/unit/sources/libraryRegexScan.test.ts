/**
 * The library regex scan's own cases (`helpers/libraryRegexScan.ts`): a
 * regex allowed only in a corpus script's `DYNAMIC` and `dynamicKind`; every
 * other regex literal, `RegExp` and regex-running call refused, with its
 * line. The run over the repository: `static/libraryScriptRegex.test.ts`.
 *
 * Runs in the unit suite: plain parsing, nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holdsDetection, regexFindings } from './helpers/libraryRegexScan';

const DETECTION = [
  "const DYNAMIC = [['SUBMIT (…)', /^SUBMIT\\s+\\(/i]];",
  'function dynamicKind(text) {',
  '  for (const [kind, pattern] of DYNAMIC) if (pattern.test(text)) return kind;',
  '  return undefined;',
  '}',
].join('\n');

describe('the library regex scan', () => {
  it('allows the detection in a corpus script, and finds it there', () => {
    assert.deepEqual(regexFindings('corpus.js', DETECTION, true), []);
    assert.equal(holdsDetection(DETECTION), true);
    assert.equal(holdsDetection('const x = 1;'), false);
  });

  it('refuses the detection outside a corpus script', () => {
    assert.deepEqual(
      regexFindings('graph.js', DETECTION, false).map((each) => each.where),
      ['graph.js:1', 'graph.js:3'],
    );
  });

  for (const [name, code] of [
    ['a literal', 'const x = 1;\nconst p = /a/;'],
    ['RegExp', "const x = 1;\nconst p = new RegExp('a');"],
    ['match', "const x = 1;\nconst m = text.match('a');"],
    ['search', "const x = 1;\nconst m = text['search']('a');"],
    ['test', 'const x = 1;\nconst m = pattern.test(text);'],
    ['exec', 'const x = 1;\nconst m = pattern.exec(text);'],
    ['matchAll', "const x = 1;\nconst m = text.matchAll('a');"],
  ] as const) {
    it(`refuses ${name} outside the detection, naming its line`, () => {
      const findings = regexFindings('corpus.js', code, true);
      assert.ok(findings.length > 0, name);
      assert.ok(
        findings.every((each) => each.where === 'corpus.js:2'),
        JSON.stringify(findings),
      );
    });
  }

  it('refuses replace and split given a regex, not given a string', () => {
    assert.equal(
      regexFindings('a.js', "const t = s.replace(/x/g, '');", false).length > 0,
      true,
    );
    assert.deepEqual(
      regexFindings('a.js', "const t = s.replace('x', '').split(',');", false),
      [],
    );
  });
});
