/**
 * `analysis/development-overview.js`, live, on premise: the stdio binaries
 * of core and compact, each started from the build with `--set=rw
 * --profile=read-code` alone (`analysisScripts.ts`), explain the report
 * `PROG ZZAA_R_ADOBE_FORM` given as `root` with `depth: 1` (the script
 * runs development, corpus and the two graphs itself). Each fact is checked
 * against a direct read of a core server with the data tools
 * (`explanationCases`):
 *
 * - its sources and their line counts are SAP's (`GetProgram`,
 *   `GetInclude`, `part: 'size'`), its units the sources' event blocks and
 *   `FORM`s, the function groups it uses outside those of the modules it
 *   calls by name (TFDIR);
 * - what enhances it is ENHOBJ's — and where the corpus could not read the
 *   plug-ins of its includes, it says not known rather than `[]`;
 * - the corpus it ran holds only what the root reaches within depth 1;
 * - the answer names each thing it could not read and says first that it
 *   is incomplete;
 * - compact answers the same explanation as core (resource URIs masked).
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
  urisMasked,
} from './analysisScripts';
import {
  type Binary,
  once,
  ROUTE_FLAGS,
  type ScriptServer,
  serverFor,
  temporaryClassesUnchanged,
} from './workaroundScripts';

const SCRIPT = 'development-overview';

const answers = new Map<Binary, Explained>();

function explainCases(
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

  if (binary === 'compact') {
    it('compact: the same explanation as core', async () => {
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

liveSuite(['onprem'], 'analysis: development-overview of a root', () => {
  temporaryClassesUnchanged(`analysis ${SCRIPT}`);
  const facts = serverFor('core', ROUTE_FLAGS.sql);
  describe('core', () => explainCases('core', facts));
  describe('compact', () => explainCases('compact', facts));
});
