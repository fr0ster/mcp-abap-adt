/**
 * Every script of the library states how it read: it declares its routes
 * (`@route`) by the library's names, the same in core and compact, and
 * its answer names those it took in `routes` (a source check, `npm run
 * check:sources`). The rule: `unit/sources/helpers/libraryRouteRule.ts`.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { libraryScripts } from '../unit/sources/helpers/libraryRegexScan';
import {
  routeNames,
  routeRuleProblems,
} from '../unit/sources/helpers/libraryRouteRule';
import { REPO } from '../unit/sources/helpers/repoFiles';

const read = (file: string) => fs.readFileSync(path.join(REPO, file), 'utf8');

/** A script that keeps the rule, with `route` lines, `output` and `code` of the case. */
const script = (route: string[], output: object, code = 'return { routes };') =>
  [
    '/**',
    ' * @script probe',
    ' * @description Reads a thing.',
    ' * @input {"type": "object", "properties": {}}',
    ` * @output ${JSON.stringify(output)}`,
    ...route.map((each) => ` * @route ${each}`),
    ' */',
    code,
  ].join('\n');

const answers = (...names: string[]) => ({
  type: 'object',
  properties: { routes: { type: 'array', items: { enum: names } } },
  required: ['routes'],
});

describe("every script of the library states its answer's routes", () => {
  const files = libraryScripts(REPO, 'script-library/scripts');

  it('reads the library scripts', () => {
    assert.ok(files.length > 0);
  });

  it('each declares its routes by the library names and answers routes', () => {
    const problems = files.flatMap((file) =>
      routeRuleProblems(read(file)).map((problem) => `${file}: ${problem}`),
    );
    assert.deepEqual(problems, []);
  });

  it('core and compact declare the same routes', () => {
    for (const file of files.filter((each) => each.includes('/core/'))) {
      assert.deepEqual(
        routeNames(read(file.split('/core/').join('/compact/'))),
        routeNames(read(file)),
        file,
      );
    }
  });
});

describe('the rule of the routes', () => {
  it('passes one way, joined ways and own names of one means', () => {
    assert.deepEqual(routeRuleProblems(script(['adt'], answers('adt'))), []);
    assert.deepEqual(
      routeRuleProblems(
        script(['sql+rfc: tool T, rfc M'], answers('sql', 'rfc')),
      ),
      [],
    );
    assert.deepEqual(
      routeRuleProblems(
        script(['read-it: rfc M', 'by-screen: rfc N'], {
          type: 'object',
          description: 'summary: routes, those taken',
          properties: { summary: {}, data: {} },
        }),
      ),
      [],
    );
  });

  it('refuses a script without a route, or with a name of its own for a means no other route needs', () => {
    assert.deepEqual(routeRuleProblems(script([], answers('adt'))), [
      'no @route: it declares no way it takes',
    ]);
    assert.equal(
      routeRuleProblems(script(['helper: temporary-class'], answers('helper')))
        .length,
      1,
    );
  });

  it('refuses an answer that does not state its routes', () => {
    const none = { type: 'object', properties: {}, required: [] };
    assert.equal(routeRuleProblems(script(['adt'], none)).length, 2);
    assert.equal(
      routeRuleProblems(script(['adt'], answers('adt', 'sql'))).length,
      1,
    );
    assert.deepEqual(
      routeRuleProblems(
        script(['adt'], {
          type: 'object',
          properties: { summary: {}, data: {} },
        }),
      ),
      ['@output says nothing of routes in its summary'],
    );
    assert.deepEqual(
      routeRuleProblems(script(['adt'], answers('adt'), 'return {};')),
      ['its code answers no routes'],
    );
  });
});
