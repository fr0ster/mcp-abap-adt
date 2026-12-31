/**
 * `read-atc-setup` and `atc-variant-usage` (workaround), run in real QuickJS
 * against a fake of the calls they make, core and compact. The rows are of
 * the shapes the tables answered (measured on premise, 2026-12-31); the
 * exemption policy and the inspections were empty there, so a row of them
 * here has the fields the tables declare and no measured value.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { JsonObject } from '../../../script-runs/src/runner/wire';
import {
  type Answers,
  answered,
  refused,
  runOf,
  SETS,
  StepServer,
} from './atcFakeServer';

const statementOf = (args: JsonObject) => String(args.sql_query ?? '');

/** The rows of each table by its name in the statement's FROM. */
const tables =
  (rows: Readonly<Record<string, JsonObject[]>>): Answers =>
  (step, args) => {
    if (step !== 'GetSqlQuery') return undefined;
    const from = statementOf(args).split(' FROM ')[1]?.split(' ')[0] ?? '';
    const found = rows[from] ?? [];
    // SAP counts the rows a COUNT( * ) went over, not the one it answers.
    const counted = statementOf(args).includes(' GROUP BY ')
      ? found.length
      : Number(found[0]?.MADE ?? found.length);
    return answered({ total_rows: counted, rows: found });
  };

const ADT: Answers = (step) =>
  step === 'GetATCCustomizing'
    ? answered({
        system_variant: 'ZSYSTEM',
        reasons: [{ id: 'FPOS' }],
        validities: [{ id: 'U' }],
      })
    : step === 'GetCheckVariant'
      ? answered({ check_count: 2, checks: ['CHECK_A', 'CHECK_B'] })
      : undefined;

const SETUP = {
  satc_ci_cf: [
    {
      CONF_NAME: 'DEFAULT_GENERATED',
      CHECKVARIANT: 'ZSYSTEM',
      PSEUDO_COMMENT_POLICY: 'SP',
      BLOCK_FINDINGS: '2',
      INFORM_FINDINGS: '9',
      TRANSPORT_CHECK_POLICY: 'C',
      LAST_CHANGED_AT: '20260804151659.8173320',
      LAST_CHANGED_BY: 'SAPUSER01',
    },
  ],
  dd04l: [
    {
      ROLLNAME: 'SATC_CI_TRANSPORT_SETTING',
      DOMVALUE_L: '2',
      DDTEXT: 'On priority 1 and 2',
    },
    {
      ROLLNAME: 'SATC_D_AC_MODE_FND_XTD_IN_CODE',
      DOMVALUE_L: 'SP',
      DDTEXT: 'Suppress Findings',
    },
  ],
  satc_ci_cf_p_e: [
    {
      TEST: 'CL_CHECK_WHERE',
      MESSAGE_ID: '0001',
      MSG_TITLE: 'No WHERE condition',
      DEFAULT_PRIORITY: '2',
      PRIORITY: '1',
      LAST_CHANGED_BY: 'SAPUSER01',
    },
  ],
};

const part = (answer: JsonObject, name: string): JsonObject => {
  const value = answer[name];
  assert.ok(
    value !== null && typeof value === 'object' && !Array.isArray(value),
  );
  return value;
};

for (const set of SETS) {
  describe(`workaround/${set}/read-atc-setup.js`, () => {
    const run = (server: StepServer) =>
      runOf('workaround', 'read-atc-setup', set, {}, server);

    it("the setup by ADT and the tables, each setting with SAP's words; reads alone", async () => {
      const read = tables(SETUP);
      const server = new StepServer(
        (step, args) => ADT(step, args) ?? read(step, args),
      );
      const answer = await run(server);
      assert.deepEqual(part(answer, 'summary'), {
        routes: ['adt', 'sql'],
        system_variant: 'ZSYSTEM',
        configurations: [
          {
            name: 'DEFAULT_GENERATED',
            check_variant: 'ZSYSTEM',
            checked_at_release:
              'nothing but the tasks of a correction transport (attribute SAPCORR): for any other transport blocks_release and informs_at_release have no effect',
            release_check_flags: {
              check_tasks: false,
              check_requests: false,
              check_tocs: false,
            },
            blocks_release: { value: '2', means: 'On priority 1 and 2' },
            informs_at_release: { value: '9' },
            release_check: { value: 'C' },
            pseudo_comments: { value: 'SP', means: 'Suppress Findings' },
            changed_at: '2026-08-04 15:16:59 UTC',
            changed_by: 'SAPUSER01',
          },
        ],
        counts: { checks: 2, changed_priorities: 1, exemption_policy: 0 },
      });
      const data = part(answer, 'data');
      assert.deepEqual(data.checks, ['CHECK_A', 'CHECK_B']);
      assert.deepEqual(data.exemption_policy, []);
      assert.deepEqual(data.changed_priorities, [
        {
          class: 'CL_CHECK_WHERE',
          code: '0001',
          message: 'No WHERE condition',
          default_priority: '2',
          priority: '1',
          changed_by: 'SAPUSER01',
        },
      ]);
      const priorities = server.steps
        .map((each) => statementOf(each.args))
        .find((each) => each.includes('satc_ci_cf_p_e'));
      assert.ok(
        priorities?.endsWith('WHERE p~priority <> p~default_priority'),
        'the unchanged priorities are not read',
      );
    });

    /** The setup with the configuration's `fields`: what is said of the release, and what stays unread. */
    const released = async (fields: JsonObject) => {
      const read = tables({
        ...SETUP,
        satc_ci_cf: SETUP.satc_ci_cf.map((row) => ({ ...row, ...fields })),
      });
      const summary = part(
        await run(
          new StepServer((step, args) => ADT(step, args) ?? read(step, args)),
        ),
        'summary',
      );
      const [first] = Array.isArray(summary.configurations)
        ? summary.configurations
        : [];
      assert.ok(first !== null && typeof first === 'object');
      assert.ok(!Array.isArray(first) && first !== undefined);
      return {
        said: String(first.checked_at_release),
        flags: first.release_check_flags,
        unread: JSON.stringify(summary.unread ?? []),
        opens: Object.keys(summary)[0],
      };
    };

    it('the policy C checks at release the transports whose flag is set, those alone', async () => {
      const { said, flags } = await released({
        CHECK_TASKS: null,
        CHECK_REQUESTS: 'X',
        CHECK_TOCS: 'X',
      });
      assert.ok(said.startsWith('requests, transports of copies; of a corr'));
      assert.deepEqual(flags, {
        check_tasks: false,
        check_requests: true,
        check_tocs: true,
      });
    });

    it("the policy G leaves it to the Transport Organizer's setting, whatever the flags: said unread first", async () => {
      const { said, unread, opens } = await released({
        TRANSPORT_CHECK_POLICY: 'G',
        CHECK_REQUESTS: 'X',
      });
      assert.ok(said.includes('not read here'), said);
      assert.equal(opens, 'unread');
      assert.ok(unread.includes("Transport Organizer's global setting"));
    });

    it('a policy that is neither checks nothing, whatever the flags', async () => {
      const { said } = await released({
        TRANSPORT_CHECK_POLICY: '',
        CHECK_REQUESTS: 'X',
      });
      assert.ok(said.startsWith('nothing but the tasks'), said);
    });

    it('a default variant that stands for a remote one: its checks said unread, never counted', async () => {
      const read = tables(SETUP);
      const answer = await run(
        new StepServer((step, args) =>
          step === 'GetCheckVariant'
            ? answered({ kind: 'classic', remote_variant: 'ZREMOTE' })
            : (ADT(step, args) ?? read(step, args)),
        ),
      );
      const summary = part(answer, 'summary');
      assert.ok(JSON.stringify(summary.unread).includes('ZREMOTE'));
      assert.equal('checks' in part(summary, 'counts'), false);
      assert.equal('checks' in part(answer, 'data'), false);
    });

    it('without the SQL read: what stays unread is said first, asked once', async () => {
      const server = new StepServer(ADT);
      const summary = part(await run(server), 'summary');
      assert.equal(Object.keys(summary)[0], 'unread');
      assert.ok(JSON.stringify(summary.unread).includes('--enable-data-tools'));
      assert.deepEqual(summary.routes, ['adt']);
      assert.deepEqual(summary.counts, { checks: 2 });
      assert.equal(
        server.names().filter((step) => step === 'GetSqlQuery').length,
        1,
      );
    });

    it('a table that SAP cuts is read whole; one it cuts again is said', async () => {
      const read = tables(SETUP);
      const asked: unknown[] = [];
      const server = new StepServer((step, args) => {
        if (!statementOf(args).includes('satc_ci_check_policy'))
          return ADT(step, args) ?? read(step, args);
        asked.push(args.row_number ?? args.max_rows);
        return answered({ total_rows: 300, rows: [{ CHKCLASS: 'CL_X' }] });
      });
      const summary = part(await run(server), 'summary');
      assert.deepEqual(asked, [200, 300]);
      assert.ok(
        JSON.stringify(summary.unread).includes('1 of the 300 rows'),
        JSON.stringify(summary),
      );
    });
  });

  describe(`workaround/${set}/atc-variant-usage.js`, () => {
    const run = (server: StepServer) =>
      runOf(
        'workaround',
        'atc-variant-usage',
        set,
        { variant: "zown'" },
        server,
      );
    const USED = {
      satc_ci_cf: [{ CONF_NAME: 'DEFAULT_GENERATED' }],
      satc_ci_cfg_srie: [
        {
          NAME: 'NIGHTLY',
          TITLE: 'Each night',
          CHANGED_BY: 'SAPUSER01',
          CHANGED_ON: '20260502124607',
        },
      ],
      satc_ac_resulth: [
        { SCHEDULED_BY: 'SAPUSER01', MADE: '5', LATEST: '20261230114915' },
        { SCHEDULED_BY: 'SAPUSER02', MADE: '17', LATEST: '20261224080000' },
      ],
      satc_wl_head: [{ MADE: '0', LATEST: null }],
      sciins_inf: [
        {
          INSPECNAME: 'ZINSPECTION',
          INSPECVERS: '001',
          CIUSER: 'SAPUSER01',
          EXECDATE: '20260101',
        },
      ],
      scichkv_alter: [{ CHECKVNAME_DEF: 'DEFAULT' }],
    };

    it('who names the variant, and its latest results; the name quoted in every statement', async () => {
      const server = new StepServer(tables(USED));
      const answer = await run(server);
      assert.deepEqual(answer, {
        summary: {
          routes: ['sql'],
          variant: "ZOWN'",
          configurations: ['DEFAULT_GENERATED'],
          run_series: 1,
          results: {
            count: 22,
            users: 2,
            latest: '2026-12-30 11:49:15 UTC',
          },
          worklists: { count: 0 },
          inspections: 1,
          stands_for: ['DEFAULT'],
        },
        data: {
          results_by: [
            {
              user: 'SAPUSER02',
              count: 17,
              latest: '2026-12-24 08:00:00 UTC',
            },
            {
              user: 'SAPUSER01',
              count: 5,
              latest: '2026-12-30 11:49:15 UTC',
            },
          ],
          run_series: [
            {
              name: 'NIGHTLY',
              title: 'Each night',
              changed_by: 'SAPUSER01',
              changed_at: '2026-05-02 12:46:07 UTC',
            },
          ],
          inspections: [
            {
              name: 'ZINSPECTION',
              version: '001',
              user: 'SAPUSER01',
              executed: '2026-01-01',
            },
          ],
        },
      });
      for (const each of server.steps) {
        assert.ok(statementOf(each.args).includes("= 'ZOWN'''"));
        assert.equal(statementOf(each.args).includes('memento'), false);
      }
    });

    it('a table refused is unread, said first; every one refused fails the run', async () => {
      const read = tables(USED);
      const one = new StepServer((step, args) =>
        statementOf(args).includes('satc_wl_head')
          ? refused({ message: 'not allowed' })
          : read(step, args),
      );
      const summary = part(await run(one), 'summary');
      assert.equal(Object.keys(summary)[0], 'unread');
      assert.ok(JSON.stringify(summary.unread).includes('SATC_WL_HEAD'));
      assert.equal(summary.worklists, undefined);
      await assert.rejects(
        run(new StepServer(() => undefined)),
        /read by the SQL read alone/,
      );
    });
  });
}
