/**
 * `analysis/where-used.js`, live, on premise: the stdio binaries of core and
 * compact, each started from the build with `--set=rw --profile=read-code`
 * alone (`analysisScripts.ts`), list the users of the class
 * `CLAS ZCL_ZAA_KEYBOARD` (`targets`, `depth: 1`). Each fact is checked
 * against a direct read of a core server with the data tools:
 *
 * - the object is not its own user: no use row, no edge of the reverse
 *   graph, names the target as the user of itself;
 * - its users are the users SAP's where-used list names (`GetWhereUsed`),
 *   the class itself and the package nodes left out — count and names;
 * - the answer names each thing it could not read and says first that it
 *   is incomplete (vacuous when the run has no gap);
 * - compact answers the same uses as core (resource URIs masked).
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
  listOf,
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

const LABEL = 'analysis impact';
const TARGET = { type: 'CLAS', name: 'ZCL_ZAA_KEYBOARD' } as const;
const TARGET_ID = `CLAS/OC ${TARGET.name}`;

interface Ran {
  readonly result: Record<string, unknown>;
  readonly uses: unknown;
  readonly graph: unknown;
}

const answers = new Map<Binary, Ran>();

function impactCases(
  binary: Binary,
  facts: () => ScriptServer | undefined,
): void {
  const server = analysisServerFor(binary);
  const run = once(async () => {
    const started = server();
    const factsServer = facts();
    if (started === undefined || factsServer === undefined) return undefined;
    const want = await whereUsedUsers(factsServer, 'CLAS/OC', TARGET.name);
    const result = await analysisRun(started, 'where-used', {
      targets: [TARGET],
      depth: 1,
    });
    const ran: Ran = {
      result,
      // No user, no resource of uses: the answer's own data says it.
      uses:
        result.uses_uri === undefined
          ? {
              uses: listOf(member(result.data, 'uses'), 'data.uses').flatMap(
                (each) => listOf(member(each, 'uses'), 'uses'),
              ),
            }
          : await resourceJson(started, result.uses_uri),
      graph: await resourceJson(started, result.graph_uri),
    };
    answers.set(binary, ran);
    return { want, ...ran };
  });

  it(`${binary}: the object is not its own user`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const selfRows = listOf(member(ran.uses, 'uses'), 'uses')
      .filter(
        (row) => `${text(row, 'type')} ${text(row, 'name')}` === TARGET_ID,
      )
      .map(
        (row) => `line ${String(member(row, 'line'))}: ${text(row, 'code')}`,
      );
    const selfEdges = listOf(member(ran.graph, 'edges'), 'edges')
      .filter(
        (edge) =>
          text(edge, 'user') === TARGET_ID &&
          text(edge, 'target') === TARGET_ID,
      )
      .map(
        (edge) =>
          `line ${String(member(edge, 'line'))}: ${text(edge, 'statement')}`,
      );
    assert.deepEqual(
      { use_rows: selfRows, graph_edges: selfEdges },
      { use_rows: [], graph_edges: [] },
      `${TARGET_ID} counted as a user of itself`,
    );
  });

  it(`${binary}: its users are the users SAP's where-used list names, the class itself left out`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    const users = sorted(
      new Set(
        listOf(member(ran.uses, 'uses'), 'uses').map(
          (row) => `${text(row, 'type')} ${text(row, 'name')}`,
        ),
      ),
    );
    assert.deepEqual(
      { users: ran.result.users, named: users },
      { users: ran.want.length, named: ran.want },
      `GetWhereUsed ${TARGET_ID}, itself and its packages left out: ${ran.want.join(', ') || 'no user'}; the answer says: ${String(ran.result.evidence)}`,
    );
  });

  it(`${binary}: the answer names each thing it could not read`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertNamesGaps(
      'where-used',
      ran.result,
      listOf(member(ran.graph, 'gaps'), 'gaps'),
    );
  });

  it(`${binary}: the answer says first that it is incomplete`, async () => {
    const ran = await run();
    if (ran === undefined) return;
    assertSaysIncompleteFirst(
      'where-used',
      ran.result,
      listOf(member(ran.graph, 'gaps'), 'gaps'),
    );
  });

  if (binary === 'compact') {
    it('compact: the same uses as core', async () => {
      const ran = await run();
      if (ran === undefined) return;
      const core = answers.get('core');
      assert.ok(core !== undefined, 'core answered nothing');
      const factsOf = (answer: Ran) =>
        urisMasked({
          result: answer.result,
          uses: answer.uses,
          graph: answer.graph,
        });
      assert.deepEqual(factsOf(ran), factsOf(core));
    });
  }
}

liveSuite(['onprem'], 'analysis: impact of a class', () => {
  temporaryClassesUnchanged(LABEL);
  const facts = serverFor('core', ROUTE_FLAGS.sql);
  describe('core', () => impactCases('core', facts));
  describe('compact', () => impactCases('compact', facts));
});
