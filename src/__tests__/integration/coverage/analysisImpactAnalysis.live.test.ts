/**
 * `analysis/impact-analysis.js`, live, on premise: the stdio binaries of
 * core and compact, each started from the build with `--set=rw
 * --profile=read-code` alone (`analysisScripts.ts`), examine a change of the
 * report `PROG ZZAA_R_ADOBE_FORM` given as `root` with `depth: 1` (the
 * script runs corpus, then impact on its index). Each fact is checked
 * against a direct read of a core server with the data tools:
 *
 * - its direct users are the users SAP's where-used list names for the
 *   root (`GetWhereUsed`), itself and the package nodes left out;
 * - the "users of the rest of the corpus" are users of what the change
 *   touches: each object the uses overview lists is one the root reaches
 *   within depth 1, by the corpus index's own record of the walk;
 * - the answer names each thing it could not read — the corpus's gaps and
 *   the impact's — and says first that it is incomplete;
 * - compact answers the same examination as core (resource URIs masked).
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
  assertNamesGaps,
  assertSaysIncompleteFirst,
  DEPTH,
  listOf,
  ROOT,
  reachedFromRoot,
  resourceJson,
  text,
  urisMasked,
  whereUsedUsers,
} from './analysisScripts';
import { member } from './ownObjects';
import {
  type Binary,
  once,
  ROUTE_FLAGS,
  type ScriptServer,
  serverFor,
  sorted,
  temporaryClassesUnchanged,
} from './workaroundScripts';

const SCRIPT = 'impact-analysis';

interface Ran {
  readonly result: Record<string, unknown>;
  readonly index: unknown;
  /** The uses overview `users_of_the_rest_of_the_corpus.all` names. */
  readonly rest: unknown;
  /** The impact's gaps, the resource `not_known.all` names. */
  readonly impactGaps: unknown;
}

const answers = new Map<Binary, Ran>();

function examineCases(
  binary: Binary,
  facts: () => ScriptServer | undefined,
): void {
  const server = analysisServerFor(binary);
  const run = once(async () => {
    const started = server();
    const factsServer = facts();
    if (started === undefined || factsServer === undefined) return undefined;
    const want = await whereUsedUsers(factsServer, 'PROG/P', ROOT.name);
    const result = await analysisRun(started, SCRIPT, {
      root: ROOT,
      depth: DEPTH,
    });
    const found = member(result, 'facts');
    // Absent where no other object of the corpus has a user.
    const others = member(found, 'users_of_the_rest_of_the_corpus');
    const ran: Ran = {
      result,
      index: await resourceJson(started, result.index_uri),
      rest:
        others === undefined
          ? { used: [] }
          : await resourceJson(started, member(others, 'all')),
      impactGaps: await resourceJson(
        started,
        member(member(found, 'not_known'), 'all'),
      ),
    };
    answers.set(binary, ran);
    return { want, ...ran };
  });

  const gapsOf = (ran: Ran): unknown[] => [
    ...listOf(member(ran.index, 'gaps'), 'corpus gaps'),
    ...listOf(member(ran.impactGaps, 'gaps'), 'impact gaps'),
  ];

  it(`${binary}: its direct users are the users SAP's where-used list names for the root`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const direct = member(member(ran.result, 'facts'), 'direct_users');
    const named = [
      ...listOf(member(direct, 'in_development'), 'in_development'),
      ...listOf(member(direct, 'outside'), 'outside'),
    ].map((user) =>
      typeof user === 'string'
        ? user
        : `${text(user, 'type')} ${text(user, 'name')}`,
    );
    assert.deepEqual(sorted(named), ran.want);
  });

  it(`${binary}: the users of the rest of the corpus are users of what the root reaches`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const reached = reachedFromRoot(ran.index, DEPTH);
    const unrelated = listOf(member(ran.rest, 'used'), 'the objects used')
      .filter(
        (used) => !reached.has(`${text(used, 'type')} ${text(used, 'name')}`),
      )
      .map(
        (used) =>
          `${text(used, 'type')} ${text(used, 'name')} (${String(member(used, 'users'))} user(s))`,
      );
    assert.deepEqual(
      unrelated,
      [],
      `users_of_the_rest_of_the_corpus: ${JSON.stringify(member(member(ran.result, 'facts'), 'users_of_the_rest_of_the_corpus'))}; objects the walk from ${ROOT.name} reaches: ${[...reached].join(', ')}`,
    );
  });

  it(`${binary}: the answer names each thing it could not read`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertNamesGaps(SCRIPT, ran.result, gapsOf(ran));
  });

  it(`${binary}: the answer says first that it is incomplete`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertSaysIncompleteFirst(SCRIPT, ran.result, gapsOf(ran));
  });

  if (binary === 'compact') {
    it('compact: the same examination as core', async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = answers.get('core');
      assert.ok(core !== undefined, 'core answered nothing');
      const factsOf = (answer: Ran) =>
        urisMasked({
          result: answer.result,
          index: answer.index,
          rest: answer.rest,
          impactGaps: answer.impactGaps,
        });
      assert.deepEqual(factsOf(ran), factsOf(core));
    });
  }
}

liveSuite(['onprem'], 'analysis: impact-analysis of a root', () => {
  temporaryClassesUnchanged(`analysis ${SCRIPT}`);
  const facts = serverFor('core', ROUTE_FLAGS.sql);
  describe('core', () => examineCases('core', facts));
  describe('compact', () => examineCases('compact', facts));
});
