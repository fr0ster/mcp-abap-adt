/**
 * `analysis/write-specification.js`, live, on premise: the stdio binaries
 * of core and compact, each started from the build with `--set=rw
 * --profile=analysis` alone (`analysisScripts.ts`), write the specification
 * of the report `PROG ZZAA_R_ADOBE_FORM` given as `root` with `depth: 1`
 * (the script runs explain-development, then code-facts on its corpus).
 * Each fact is checked against a direct read of a core server with the
 * data tools:
 *
 * - what explain-development must hold (`explanationCases`): its sources
 *   and line counts, its units, the function groups it uses outside, what
 *   enhances it (not known where the plug-ins of its includes were not
 *   read), a corpus of only what the root reaches within depth 1, its gaps
 *   named and said first;
 * - its tables count a function call for every `CALL FUNCTION` and a
 *   message for every `MESSAGE` statement of the root's sources;
 * - compact answers the same specification as core (resource URIs masked).
 *
 * Read only: nothing created; `$TMP`'s `ZCL_TMP_*` classes are listed before
 * the first run and after the last and must be the same. On premise only.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { liveSuite } from '../helpers/live';
import {
  analysisRun,
  analysisServerFor,
  DEPTH,
  type Explained,
  explanationCases,
  ROOT,
  resourceJson,
  rootFacts,
  statementsStarting,
  urisMasked,
} from './analysisScripts';
import { member } from './ownObjects';
import {
  type Binary,
  once,
  ROUTE_FLAGS,
  type ScriptServer,
  serverFor,
  temporaryClassesUnchanged,
} from './workaroundScripts';

const SCRIPT = 'write-specification';

const answers = new Map<Binary, Explained>();

function specificationCases(
  binary: Binary,
  facts: () => ScriptServer | undefined,
): void {
  const server = analysisServerFor(binary);
  const run = once(async (): Promise<Explained | undefined> => {
    const started = server();
    const factsServer = facts();
    if (started === undefined || factsServer === undefined) return undefined;
    const want = await rootFacts(factsServer);
    const result = await analysisRun(started, SCRIPT, {
      root: ROOT,
      depth: DEPTH,
    });
    const explained = {
      want,
      result,
      index: await resourceJson(started, result.index_uri),
    };
    answers.set(binary, explained);
    return explained;
  });

  explanationCases(binary, SCRIPT, run);

  it(`${binary}: its tables count every CALL FUNCTION and every MESSAGE of the root`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const rows = member(member(ran.result, 'tables'), 'rows');
    assert.deepEqual(
      {
        function_calls: member(rows, 'function_calls'),
        messages: member(rows, 'messages'),
      },
      {
        function_calls: statementsStarting(ran.want.sources, 'CALL FUNCTION')
          .length,
        messages: statementsStarting(ran.want.sources, 'MESSAGE').length,
      },
    );
  });

  if (binary === 'compact') {
    it('compact: the same specification as core', async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = answers.get('core');
      assert.ok(core !== undefined, 'core answered nothing');
      assert.deepEqual(
        urisMasked({ result: ran.result, index: ran.index }),
        urisMasked({ result: core.result, index: core.index }),
      );
    });
  }
}

liveSuite(['onprem'], 'analysis: write-specification of a root', () => {
  temporaryClassesUnchanged(`analysis ${SCRIPT}`);
  const facts = serverFor('core', ROUTE_FLAGS.sql);
  describe('core', () => specificationCases('core', facts));
  describe('compact', () => specificationCases('compact', facts));
});
