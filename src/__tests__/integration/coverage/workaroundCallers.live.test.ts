/**
 * Who calls a customer exit and where a message is sent, live, on premise
 * (the bench's round 2, 2026-12-22): the stdio binary `full` is started from
 * the build through the live harness's guarded launch (`launchStdio`, the
 * data tools on), and
 *
 * - `workaround/read-callers.js` with `modules` and `messages` answers, from
 *   SAP's cross-reference index, the includes that call the customer exit
 *   `EXIT_SAPMM06E_012` (`LMEOUTD32`, `MM06EF0C_CUSTOMER_DATA_CHECK`) and
 *   one that sends message `FE` `752` (`RFBILA00_F01`);
 * - `workaround/read-enhancements.js` with the exit in `functions` answers,
 *   by ADT first, its function group `XM06` and the includes its function
 *   names, then, on route `sql`, its SAP enhancement `MM06E005` and the same
 *   callers;
 * - `GetWhereUsed` of the exit answers no usage and names read-callers.js in
 *   `next`; of message `FE` `752` (`MSAG/NN`, `FE|752`) it answers SAP's
 *   where-used list of that message: its three uses, `RFBILA00_F01`,
 *   `RFSBWA00` and `/CCEE/RSFI_RFBILA00`;
 * - the customer exit `EXIT_SAPMV45A_002`, which SAP's cross-reference index
 *   does not record under its name (its call is `CALL CUSTOMER-FUNCTION
 *   '002'` in an include of `SAPMV45A`): read-callers.js and
 *   read-enhancements.js search no source and say first that the callers
 *   come from the index alone, naming search-exit-callers-in-source.js; that
 *   script, a heavy operation (it reads every include of `SAPMV45A`, minutes),
 *   answers as callers the includes `SearchSource` finds with that call in
 *   the program's package. Each case runs to its end.
 *
 * Read only: SAP standard objects, nothing is created. On premise only: the
 * workaround scripts are listed on premise, and these are objects of an
 * on-premise application.
 *
 * **What is covered.** No coverage key: every call goes to the launched
 * child directly, never `liveCall`; the tools' rows are other suites'.
 */

import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import {
  SCRIPT_RUNS_UNSUPPORTED,
  scriptRunsSupported,
} from '../../../../script-runs/src/launch';
import { loadTestConfig } from '../helpers/configHelpers';
import { type LiveAnswer, liveAnswerOf, liveSuite } from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import {
  destinationArgs,
  getHardModeConfig,
  type HardModeClient,
  launchStdio,
  testConnectionLogOn,
} from '../helpers/testers/hardMode';
import { member } from './ownObjects';

const EXIT = 'EXIT_SAPMM06E_012';
const EXIT_CALLERS = ['LMEOUTD32', 'MM06EF0C_CUSTOMER_DATA_CHECK'];
/** What SAP's where-used list answers for message FE 752 (measured on premise, 2026-12-22). */
const MESSAGE_USES = ['RFBILA00_F01', 'RFSBWA00', '/CCEE/RSFI_RFBILA00'];
const CALLERS_URI = 'mcp-abap://library/workaround/read-callers.js';
/** A customer exit SAP's cross-reference index records no call of, and how its program calls it. */
const UNRECORDED_EXIT = {
  module: 'EXIT_SAPMV45A_002',
  call: "CUSTOMER-FUNCTION '002'",
  package: 'VA',
  includes: 'MV45A*',
};
const ENHANCEMENTS_URI = 'mcp-abap://library/workaround/read-enhancements.js';
const SOURCE_SEARCH_URI =
  'mcp-abap://library/workaround/search-exit-callers-in-source.js';
const PROGRAM_ENHANCEMENTS_URI =
  'mcp-abap://library/workaround/read-program-enhancements.js';
const PROGRAM_INCLUDES_URI =
  'mcp-abap://library/workaround/read-program-includes.js';

/** What the child answered `tool` with `args`, as a live answer. */
async function call(
  server: HardModeClient,
  tool: string,
  args: Record<string, unknown>,
): Promise<LiveAnswer> {
  return liveAnswerOf(await server.call(tool, args));
}

/** The answer's JSON, or the case fails naming the step and what was answered. */
function answered(step: string, answer: LiveAnswer): unknown {
  if (answer.isError) throw new Error(`${step}: ${answer.text}`);
  return JSON.parse(answer.text);
}

/** A library script run to its end: its result, or the case fails with the run. */
async function ran(
  server: HardModeClient,
  uri: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const run = answered(
    `RunScript ${uri}`,
    await call(server, 'RunScript', { script_uri: uri, args }),
  );
  if (member(run, 'state') !== 'finished') {
    throw new Error(`${uri} did not finish: ${JSON.stringify(run)}`);
  }
  return member(run, 'result');
}

/** A session resource the run wrote, as JSON. */
async function resource(
  server: HardModeClient,
  uri: unknown,
): Promise<unknown> {
  const read = answered(
    `ReadResource ${String(uri)}`,
    await call(server, 'ReadResource', { uri }),
  );
  return JSON.parse(String(member(read, 'text')));
}

/** The lists of a script's result: in the answer, or, above the threshold, in the resources it names. */
async function units(
  server: HardModeClient,
  result: unknown,
): Promise<Record<string, unknown[]>> {
  const inline = member(result, 'data');
  if (inline !== undefined) return inline as Record<string, unknown[]>;
  const parts = member(member(result, 'data_stored'), 'resources');
  assert.ok(Array.isArray(parts), JSON.stringify(result));
  const read: Record<string, unknown[]> = {};
  for (const part of parts) {
    Object.assign(read, await resource(server, member(part, 'uri')));
  }
  return read;
}

/** The include names of a unit's callers. */
function includesOf(unit: unknown): string[] {
  const callers = member(unit, 'callers');
  assert.ok(Array.isArray(callers), JSON.stringify(unit));
  return callers.map((caller) => String(member(caller, 'include')));
}

liveSuite(
  ['onprem'],
  'Callers of a customer exit and senders of a message',
  () => {
    let server: HardModeClient | undefined;
    before(async () => {
      if (!scriptRunsSupported()) return;
      const config = loadTestConfig();
      server = await launchStdio({
        set: 'full',
        kind: 'onprem',
        // The workaround scripts are served only under --allow-workaround.
        args: [
          ...destinationArgs(getHardModeConfig(config), config),
          '--allow-workaround',
        ],
        logOn: testConnectionLogOn,
      });
    });
    after(async () => {
      const ending = server;
      server = undefined;
      if (ending !== undefined) await ending.close();
    });

    /** The child, where script runs can run here; else the case skips. */
    function child(): HardModeClient | undefined {
      if (!scriptRunsSupported()) {
        skipRunningTest(SCRIPT_RUNS_UNSUPPORTED);
        return undefined;
      }
      if (server === undefined) throw new Error('no server was started');
      return server;
    }

    it('read-callers: the includes that call the customer exit, and those that send message FE 752', async () => {
      const started = child();
      if (started === undefined) return;
      const result = await ran(started, CALLERS_URI, {
        modules: [EXIT],
        messages: [{ class: 'FE', number: 752 }],
      });
      assert.equal(
        member(member(result, 'summary'), 'absent'),
        undefined,
        JSON.stringify(result),
      );
      const read = await units(started, result);
      const [module] = read.modules ?? [];
      assert.equal(member(module, 'module'), EXIT);
      for (const include of EXIT_CALLERS) {
        assert.ok(includesOf(module).includes(include), JSON.stringify(module));
      }
      const [message] = read.messages ?? [];
      assert.equal(member(message, 'class'), 'FE');
      assert.equal(member(message, 'number'), '752');
      assert.ok(
        includesOf(message).includes('RFBILA00_F01'),
        JSON.stringify(message),
      );
    });

    it('read-enhancements: the customer exit by ADT first, its group and includes, then its enhancement and its callers, on route sql', async () => {
      const started = child();
      if (started === undefined) return;
      const result = await ran(started, ENHANCEMENTS_URI, {
        functions: [EXIT],
      });
      assert.deepEqual(
        member(member(result, 'summary'), 'routes'),
        ['adt', 'sql'],
        JSON.stringify(result),
      );
      const read = await units(started, result);
      const [exit] = read.functions ?? [];
      assert.equal(member(exit, 'function'), EXIT);
      assert.equal(member(exit, 'enhancement'), 'MM06E005');
      // ADT's read, taken first: the group and the includes its function names.
      assert.equal(
        member(exit, 'function_group'),
        'XM06',
        JSON.stringify(exit),
      );
      const includes = member(exit, 'includes');
      assert.ok(
        Array.isArray(includes) && includes.length > 0,
        JSON.stringify(exit),
      );
      for (const include of EXIT_CALLERS) {
        assert.ok(includesOf(exit).includes(include), JSON.stringify(exit));
      }
    });

    it('GetWhereUsed: the customer exit answers no usage and names read-callers.js', async () => {
      const started = child();
      if (started === undefined) return;
      const exit = answered(
        'GetWhereUsed of the exit',
        await call(started, 'GetWhereUsed', {
          object_name: EXIT,
          object_type: 'FUGR/FF',
          detail: 'medium',
        }),
      );
      assert.ok(
        String(member(exit, 'next')).includes(
          `run ${CALLERS_URI} with args { modules: ['${EXIT}'] }`,
        ),
        JSON.stringify(exit),
      );
    });

    it("GetWhereUsed: message FE 752 answers its uses, read by SAP's where-used", async () => {
      const started = child();
      if (started === undefined) return;
      const message = answered(
        'GetWhereUsed of message FE 752',
        await call(started, 'GetWhereUsed', {
          object_name: 'FE|752',
          object_type: 'MSAG/NN',
          detail: 'medium',
        }),
      );
      const references = member(message, 'references');
      assert.ok(Array.isArray(references), JSON.stringify(message));
      const names = references.map((reference) =>
        String(member(reference, 'name')),
      );
      for (const use of MESSAGE_USES) {
        assert.ok(names.includes(use), JSON.stringify(message));
      }
      assert.equal(
        member(message, 'total_references'),
        MESSAGE_USES.length,
        JSON.stringify(message),
      );
      assert.equal(member(message, 'next'), undefined, JSON.stringify(message));
    });

    /** The includes of the exit's program that call it, by a source search. */
    async function sourceCallers(started: HardModeClient): Promise<string[]> {
      const found = answered(
        `SearchSource ${UNRECORDED_EXIT.call}`,
        await call(started, 'SearchSource', {
          query: UNRECORDED_EXIT.call,
          packages: [UNRECORDED_EXIT.package],
          include_subpackages: false,
          object_filter: UNRECORDED_EXIT.includes,
          object_types: ['PROG'],
          detail: 'medium',
        }),
      );
      const results = member(found, 'results');
      assert.ok(Array.isArray(results), JSON.stringify(found));
      const includes = [
        ...new Set(results.map((hit) => String(member(hit, 'include')))),
      ];
      assert.ok(includes.length > 0, JSON.stringify(found));
      return includes;
    }

    /** What the light scripts say first for the exit: the index alone, no source search, the heavy script named. */
    function assertIndexOnly(result: unknown): void {
      assert.ok(
        result !== null && typeof result === 'object',
        JSON.stringify(result),
      );
      assert.equal(
        Object.keys(result)[0],
        'callers_from',
        JSON.stringify(result),
      );
      const words = String(member(result, 'callers_from'));
      assert.ok(words.includes('no source search ran'), words);
      assert.ok(
        words.includes(
          `${SOURCE_SEARCH_URI} with args { exits: ['${UNRECORDED_EXIT.module}'] }`,
        ),
        words,
      );
      assert.ok(words.includes('ask the user for confirmation'), words);
    }

    it("read-callers: the exit's callers from the index alone, said first, the heavy source search named", async () => {
      const started = child();
      if (started === undefined) return;
      const result = await ran(started, CALLERS_URI, {
        modules: [UNRECORDED_EXIT.module],
      });
      assertIndexOnly(member(result, 'summary'));
    });

    it("read-enhancements: the exit's callers from the index alone, said first, the heavy source search named", async () => {
      const started = child();
      if (started === undefined) return;
      const result = await ran(started, ENHANCEMENTS_URI, {
        functions: [UNRECORDED_EXIT.module],
      });
      assertIndexOnly(member(result, 'summary'));
    });

    it("search-exit-callers-in-source: the exit's callers are the includes whose source calls it, which the index misses", async () => {
      const started = child();
      if (started === undefined) return;
      const includes = await sourceCallers(started);
      const result = await ran(started, SOURCE_SEARCH_URI, {
        exits: [UNRECORDED_EXIT.module],
      });
      assert.equal(
        member(member(result, 'summary'), 'absent'),
        undefined,
        JSON.stringify(result),
      );
      assert.equal(
        member(member(result, 'summary'), 'incomplete'),
        undefined,
        JSON.stringify(result),
      );
      const [exit] = (await units(started, result)).exits ?? [];
      assert.equal(member(exit, 'exit'), UNRECORDED_EXIT.module);
      for (const include of includes) {
        assert.ok(
          includesOf(exit).includes(include),
          `${include} calls ${UNRECORDED_EXIT.module} (${UNRECORDED_EXIT.call}), the answer: ${JSON.stringify(exit)}`,
        );
      }
    });

    /** The rows of a direct SQL read, each field as text. */
    async function sqlRowsOf(
      started: HardModeClient,
      sql: string,
    ): Promise<Record<string, string>[]> {
      const read = answered(
        `GetSqlQuery ${sql}`,
        await call(started, 'GetSqlQuery', {
          sql_query: sql,
          row_number: 100000,
          detail: 'medium',
        }),
      );
      const rows = member(read, 'rows');
      assert.ok(Array.isArray(rows), JSON.stringify(read));
      return rows.map((row) =>
        Object.fromEntries(
          Object.entries(row as Record<string, unknown>).map(([key, value]) => [
            key.toUpperCase(),
            String(value ?? '').trimEnd(),
          ]),
        ),
      );
    }

    it("read-program-enhancements: every enhancement implementation hooked into the program and its customer exits, as a direct read of SAP's tables holds them", async () => {
      const started = child();
      if (started === undefined) return;
      const program = 'SAPMV45A';
      const result = await ran(started, PROGRAM_ENHANCEMENTS_URI, {
        programs: [program],
      });
      assert.equal(
        member(member(result, 'summary'), 'incomplete'),
        undefined,
        JSON.stringify(result),
      );
      const [read] = (await units(started, result)).programs ?? [];
      assert.equal(member(read, 'program'), program);
      const implementations = member(read, 'implementations');
      const exits = member(read, 'exits');
      assert.ok(Array.isArray(implementations), JSON.stringify(read));
      assert.ok(Array.isArray(exits), JSON.stringify(read));
      const hooked = await sqlRowsOf(
        started,
        `SELECT enhname, full_name FROM enhincinx WHERE programname = '${program}'`,
      );
      const expected = [
        ...new Set(hooked.map((row) => `${row.ENHNAME} ${row.FULL_NAME}`)),
      ].sort();
      assert.ok(
        expected.length > 0,
        'the program has enhancement implementations',
      );
      assert.deepEqual(
        implementations
          .map(
            (each) =>
              `${String(member(each, 'enhancement'))} ${String(member(each, 'point'))}`,
          )
          .sort(),
        expected,
      );
      const members = await sqlRowsOf(
        started,
        `SELECT member FROM modsap WHERE typ = 'E' AND member LIKE 'EXIT_${program}_%'`,
      );
      const functions = members
        .map((row) => row.MEMBER ?? '')
        .filter((name) => name.startsWith(`EXIT_${program}_`))
        .sort();
      assert.ok(
        functions.includes(UNRECORDED_EXIT.module),
        JSON.stringify(functions),
      );
      assert.deepEqual(
        exits.map((each) => String(member(each, 'function'))).sort(),
        functions,
      );
    });

    it("read-program-includes: the program's includes, as a direct read of the program index holds them", async () => {
      const started = child();
      if (started === undefined) return;
      const program = 'SAPMV45A';
      const result = await ran(started, PROGRAM_INCLUDES_URI, { program });
      const summary = member(result, 'summary');
      assert.equal(member(summary, 'incomplete'), undefined);
      const { includes = [] } = await units(started, result);
      assert.equal(member(summary, 'includes'), includes.length);
      const held = (
        await sqlRowsOf(
          started,
          `SELECT include FROM d010inc WHERE master = '${program}'`,
        )
      ).map((row) => row.INCLUDE ?? '');
      const names = new Set(includes.map(String));
      for (const name of ['MV45ATOP', 'MV45AFZZ', 'MV45AFZB']) {
        assert.ok(names.has(name), name);
      }
      // What it lists and what it counts apart are all the index holds.
      const apart = Object.values(
        member(summary, 'not_includes') as Record<string, number>,
      ).reduce((sum, count) => sum + count, 0);
      assert.equal(includes.length + apart, new Set(held).size);
    });
  },
);
