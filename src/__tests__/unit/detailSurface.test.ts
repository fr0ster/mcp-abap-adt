/**
 * The audit of `detail` itself, its platform-independent part (the rest,
 * and the audit's account of its three checks:
 * `unit/platform/detailSurface.test.ts`): `detailWiring` and `toolNameOf`
 * (`scripts/lib/analyseOmissions.ts`) read the committed fixtures of
 * `src/__tests__/fixtures/detail/` as they should, and the one worked
 * example — the projection — proves `raw` and `terse` answer different
 * bytes for a real handler, which `detailWiring` (a wiring check, not a
 * behavioural one) cannot see.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it, mock } from 'node:test';
import { format } from 'node:util';
import ts from 'typescript';
import {
  detailWiring,
  toolNameOf,
} from '../../../scripts/lib/analyseOmissions';
import { handleCheckClass } from '../../handlers/class/low/handleCheckClass';
import * as clients from '../../lib/clients';
import { fakeClientOf, okResponse, reading } from '../helpers/fakeClient';

mock.method(clients, 'createAdtClient', () => fakeClient);

// The real client swapped for a fake one on the module that defines
// `createAdtClient` (`mock.method`): the handlers read it at call time, so
// the swap reaches `handleCheckClass` though it was imported above.
let fakeClient: unknown;

it('resolves the tool name past a decoy name property above TOOL_DEFINITION', () => {
  const file =
    'src/__tests__/fixtures/detail/decoy-name-above-tool-definition.ts';
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  // "First quoted name: in the file" would answer 'NotTheToolName' — the
  // decoy object's own property, textually first. The real tool name,
  // `TOOL_DEFINITION`'s, comes second in the file.
  assert.equal(toolNameOf(source), 'DecoyFixtureTool');
});

for (const [fixture, declaring] of [
  // The absence hides six ways: no `detail` property at all, a context
  // assembled in a variable this walk cannot see into, the shorthand
  // `{ detail }` bound to something other than `detailOf(args)` (the exact
  // form the entire already-migrated corpus writes, so the hidden defect is
  // what the shared `const` holds, not the shorthand itself), a projection
  // that ignores a correctly-wired context (passed inline, or bound to a
  // `const` and handed over by name — fix round 2's finding, live today in
  // five handlers that happen not to declare `detail`), and no `answer()`
  // at all. Two more for the debugger's adapters: one handed a context of
  // its own instead of the tool's arguments, and one that reads `detail`
  // from the arguments of a tool that does not offer it.
  ['declares-passes-none', ['FixtureDeclaresPassesNone']],
  ['declares-indirect-context', ['FixtureIndirectContext']],
  ['declares-shorthand', ['FixtureShorthand']],
  ['declares-hardcoded-projection', ['FixtureHardcodedProjection']],
  ['declares-aliased-projection', ['FixtureAliasedProjection']],
  ['declares-structured-fixed-context', ['FixtureStructuredFixedContext']],
  [
    'declares-structured-fixed-projection',
    ['FixtureStructuredFixedProjection'],
  ],
  // The emptiest case, and the last one a loop-based check can miss: no
  // `answer()` in the file, so there is nothing to iterate and nothing to
  // report — indistinguishable from correct.
  ['declares-no-answer-call', ['FixtureDeclaresNoAnswerCall']],
  // A handler that hands the library a fixed level instead of detailOf(args).
  ['declares-hands-fixed-detail', ['FixtureHandsFixedDetail']],
  ['declares-debug-fixed-level', ['FixtureDebugFixedLevel']],
  ['declares-reading-at-fixed-level', ['FixtureReadingAtFixedLevel']],
  ['declares-uncalled-selector', ['FixtureUncalledSelector']],
  ['declares-inner-unselected', ['FixtureInnerUnselected']],
  ['undeclared-debug-reads-args', []],
] as const) {
  it(format('reports %s rather than skipping it', fixture), () => {
    assert.equal(
      detailWiring(
        [`src/__tests__/fixtures/detail/${fixture}.ts`],
        new Set(declaring),
      ).length,
      1,
    );
  });
}

it('checks the context and legacy projection through answerWithStructure()', () => {
  assert.deepStrictEqual(
    detailWiring(
      ['src/__tests__/fixtures/detail/declares-structured-wired.ts'],
      new Set(['FixtureStructuredWired']),
    ),
    [],
  );
});

it('accepts a tool without answer() whose handler selects its formatter by the level asked for', () => {
  assert.deepStrictEqual(
    detailWiring(
      ['src/__tests__/fixtures/detail/declares-answer-selected.ts'],
      new Set(['FixtureAnswerSelected']),
    ),
    [],
  );
});

it('accepts a tool whose handler hands its arguments to a function of its file that selects by level', () => {
  assert.deepStrictEqual(
    detailWiring(
      ['src/__tests__/fixtures/detail/declares-answer-selected-inner.ts'],
      new Set(['FixtureAnswerSelectedInner']),
    ),
    [],
  );
});

it('accepts a tool that hands its arguments, whole, to the handler that reads detail', () => {
  assert.deepStrictEqual(
    detailWiring(
      ['src/__tests__/fixtures/detail/declares-delegates-args.ts'],
      new Set(['FixtureDelegatesArgs']),
    ),
    [],
  );
});

it('accepts a tool that hands detailOf(args) to the library function that answers', () => {
  assert.deepStrictEqual(
    detailWiring(
      ['src/__tests__/fixtures/detail/declares-hands-detail-on.ts'],
      new Set(['FixtureHandsDetailOn']),
    ),
    [],
  );
});

it('accepts a tool that selects its reading by the level asked for', () => {
  assert.deepStrictEqual(
    detailWiring(
      ['src/__tests__/fixtures/detail/declares-reading-by-level.ts'],
      new Set(['FixtureReadingByLevel']),
    ),
    [],
  );
});

it('accepts a debug tool that hands its arguments to the adapters', () => {
  assert.deepStrictEqual(
    detailWiring(
      ['src/__tests__/fixtures/detail/declares-debug-wired.ts'],
      new Set(['FixtureDebugWired']),
    ),
    [],
  );
});

// One worked example beside the invariant, since `detailWiring` proves the
// argument is wired and not that the projection honours it.
//
// `detail` is a claim about SUCCESSES, with one exception on failures: SAP's
// own refusal carries raw_body at every level, a failure a strategy raised on
// a 2xx only at `raw` — answerFailure.test.ts is where that is held.
describe('a JSON-answering tool actually varies with detail', () => {
  const context = {
    connection: { getSessionId: () => null } as any,
    logger: undefined,
  };

  it('answers raw as the document and terse as the summary', async () => {
    const checkDocument =
      '<?xml version="1.0" encoding="utf-8"?><chkrun:checkRunReports/>';
    const value = {
      'chkrun:checkRunReports': {
        'chkrun:checkReport': {
          '@': {
            'chkrun:status': 'processed',
            'chkrun:statusText': 'Check ran without errors',
          },
        },
      },
    };
    fakeClient = fakeClientOf({
      check: async () => okResponse(reading(value, checkDocument, 200)),
    });

    const terse: any = await handleCheckClass(context as any, {
      class_name: 'ZCL_X',
    });
    const raw: any = await handleCheckClass(context as any, {
      class_name: 'ZCL_X',
      detail: 'raw',
    });
    assert.ok(raw.content[0].text.includes('<?xml'));
    assert.ok(!terse.content[0].text.includes('<?xml'));
  });
});
