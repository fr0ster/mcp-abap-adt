/**
 * `HandlerSystem` is a listed long tool (D25, D24's rules), one case per
 * action, against the ADT stand-in, on a host that gave a background-run
 * strategy and on one that gave none:
 *
 * - called with `background: true`, it answers a `run_handle` at once while
 *   its first request is held; the read runs on an ABAP session of its own,
 *   logged off after SAP's answer; `HandlerScript` `run_get` answers it
 *   `finished` once;
 * - without `background`, as with `background: false`, it answers the result
 *   in the call, on a session of its own;
 * - `HandlerScript` `run_discard` cancels a running read: its session's
 *   logoff is sent, the run is `cancelled`;
 * - a background run opens one fresh connection: the action's call into the
 *   full entry opens no second one and starts no second run;
 * - with no strategy it lists no `background` and answers in the call.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { format } from 'node:util';
import { InMemoryBackgroundRuns } from '@mcp-abap-adt/background-runs-memory';
import { runToolsOf } from '../../../lib/backgroundRuns/tools';
import { SYSTEM_ACTIONS, type SystemAction } from '../../../lib/compact';
import * as longCall from '../../../lib/longCall';
import {
  BACKGROUND_NOT_FOR_RUN_WORDS,
  isLongRead,
  isLongTool,
  LONG_TOOLS,
} from '../../../lib/longTools';
import * as packageSessions from '../../../lib/packageSessions';
import { assertMatchObject } from '../../helpers/assertions';
import {
  type CallAnswer,
  type LongStand,
  longStand,
  payloadOf,
  until,
} from '../longTools/harness';

beforeEach(() => {
  mock.method(console, 'error', () => {});
  mock.method(process.stderr, 'write', () => true);
});

afterEach(() => mock.restoreAll());

const TOOL = 'HandlerSystem';

/** The actions that start or follow an ATC run in SAP: ordinary calls, no reads. */
const RUN_ACTIONS = ['atc_run', 'atc_status'] as const;
type ReadAction = Exclude<SystemAction, (typeof RUN_ACTIONS)[number]>;
const isRead = (action: SystemAction): action is ReadAction =>
  !RUN_ACTIONS.some((run) => run === action);
const READ_ACTIONS = SYSTEM_ACTIONS.filter(isRead);

/** Each action's arguments: valid, enough for its first request. Placeholder names only. */
const ARGS: Readonly<Record<ReadAction, Record<string, unknown>>> = {
  search_source: { query: 'placeholder', packages: ['PLACEHOLDER_PACKAGE'] },
  search_object: { object_name: 'PLACEHOLDER*' },
  where_used: { object_name: 'PLACEHOLDER_CLASS', object_type: 'class' },
  package_tree: { package_name: 'PLACEHOLDER_PACKAGE' },
  transports: {},
  atc_findings: { worklist_id: 'worklist-placeholder-1' },
  atc_results: { created_by: '*' },
  atc_result: { display_id: 'result-placeholder-1' },
  keyword_documentation: { query: 'placeholder' },
};

const argsOf = (action: ReadAction) => ({ action, ...ARGS[action] });

const handleOf = (answer: CallAnswer): string => {
  const handle = payloadOf(answer).run_handle;
  return typeof handle === 'string' ? handle : '';
};

/** The run `handle`'s state as `HandlerScript` `run_list` lists it. */
async function listedState(
  stand: LongStand,
  handle: string,
): Promise<string | undefined> {
  const listed = payloadOf(
    await stand.call('HandlerScript', { action: 'run_list' }),
  );
  const runs = Array.isArray(listed.runs) ? listed.runs : [];
  for (const run of runs) {
    if (
      typeof run === 'object' &&
      run !== null &&
      'run_handle' in run &&
      run.run_handle === handle &&
      'state' in run &&
      typeof run.state === 'string'
    ) {
      return run.state;
    }
  }
  return undefined;
}

describe('HandlerSystem is a long tool', () => {
  it('is on the approved list, its runs read and discarded by compact’s tools', () => {
    assert.equal(isLongTool(TOOL), true);
    assert.ok(LONG_TOOLS.includes(TOOL));
    assert.deepStrictEqual(runToolsOf(TOOL), {
      get: 'HandlerScript',
      discard: 'HandlerScript',
    });
  });

  for (const action of READ_ACTIONS) {
    it(format('a read of HandlerSystem is no run mode: %s', action), () => {
      assert.equal(isLongRead(TOOL, argsOf(action)), true);
      assert.equal(
        isLongRead(TOOL, { ...argsOf(action), background: true }),
        true,
      );
    });
  }
});

describe('an ATC run and its status read are no long reads', () => {
  const calls = [
    { action: 'atc_run', atc_objects: [{ name: 'ZCL_A', type: 'class' }] },
    { action: 'atc_status', run_id: 'run-placeholder-1' },
  ];
  for (const args of calls) {
    it(
      format(
        '%s refuses background true, nothing sent; false passes',
        args.action,
      ),
      async () => {
        assert.equal(isLongRead(TOOL, args), false);
        const stand = await longStand(TOOL, {
          backgroundRuns: new InMemoryBackgroundRuns(),
        });
        try {
          const refused = await stand.call(TOOL, { ...args, background: true });
          assert.equal(refused.isError, true);
          assert.ok(
            (refused.content?.[0]?.text ?? '').includes(
              BACKGROUND_NOT_FOR_RUN_WORDS,
            ),
          );
          assert.deepStrictEqual(
            stand.standIn.requests.filter((r) => r.url.includes('/atc/')),
            [],
          );
          const passed = await stand.call(TOOL, { ...args, background: false });
          assert.ok(
            !(passed.content?.[0]?.text ?? '').includes(
              BACKGROUND_NOT_FOR_RUN_WORDS,
            ),
          );
          assert.ok(
            stand.standIn.requests.some((r) => r.url.includes('/atc/')),
          );
        } finally {
          await stand.close();
        }
      },
    );
  }
});

for (const action of READ_ACTIONS) {
  describe(format('HandlerSystem %s', action), () => {
    const args = argsOf(action);

    it('a call with background: true answers a run_handle, the read on a session of its own, logged off after; HandlerScript run_get answers it once', async () => {
      const stand = await longStand(TOOL, {
        backgroundRuns: new InMemoryBackgroundRuns(),
      });
      try {
        const hold = stand.standIn.hold(stand.isToolRequest);
        const started = await stand.call(TOOL, { ...args, background: true });
        await hold.arrived;
        assert.ok(!started.isError);
        assertMatchObject(payloadOf(started), {
          state: 'running',
          tool: TOOL,
        });
        const handle = handleOf(started);
        assert.notEqual(handle, '');
        assert.deepStrictEqual(stand.standIn.loggedOff(), []);

        hold.release();
        await until(() => stand.standIn.loggedOff().length === 1);
        const own = stand.standIn.requests.filter(stand.isToolRequest);
        const sessions = [...new Set(own.map((r) => r.session))];
        assert.equal(sessions.length, 1);
        assert.notEqual(sessions[0], stand.instanceSession);
        assert.deepStrictEqual(stand.standIn.loggedOff(), sessions);

        await until(
          async () => (await listedState(stand, handle)) === 'finished',
        );
        const read = await stand.call('HandlerScript', {
          action: 'run_get',
          run_handle: handle,
        });
        assertMatchObject(payloadOf(read), {
          run_handle: handle,
          state: 'finished',
          tool: TOOL,
        });
        const again = await stand.call('HandlerScript', {
          action: 'run_get',
          run_handle: handle,
        });
        assert.equal(again.isError, true);
        assert.equal(payloadOf(again).error, 'background_run_not_available');
      } finally {
        await stand.close();
      }
    });

    for (const [form, given] of [
      ['without background', args],
      ['background: false', { ...args, background: false }],
    ] as const) {
      it(`${form} answers in the call, on a session of its own`, async () => {
        const stand = await longStand(TOOL, {
          backgroundRuns: new InMemoryBackgroundRuns(),
        });
        try {
          // The call stays unanswered while SAP holds the read.
          const hold = stand.standIn.hold(stand.isToolRequest);
          let settled = false;
          const pending = stand.call(TOOL, given).finally(() => {
            settled = true;
          });
          await hold.arrived;
          assert.equal(settled, false);
          hold.release();
          const answer = await pending;
          assert.equal(payloadOf(answer).run_handle, undefined);
          const own = stand.standIn.requests.filter(stand.isToolRequest);
          assert.ok(own.length > 0);
          const sessions = [...new Set(own.map((r) => r.session))];
          assert.equal(sessions.length, 1);
          assert.notEqual(sessions[0], stand.instanceSession);
          await until(() => stand.standIn.loggedOff().length === 1);
          assert.deepStrictEqual(stand.standIn.loggedOff(), sessions);
          // Its answer is the read's result: what the same read run in the
          // background keeps, below the run's own header.
          const handle = handleOf(
            await stand.call(TOOL, { ...args, background: true }),
          );
          await until(
            async () => (await listedState(stand, handle)) === 'finished',
          );
          const read = await stand.call('HandlerScript', {
            action: 'run_get',
            run_handle: handle,
          });
          assert.ok((answer.content ?? []).length > 0);
          assert.equal(read.isError, answer.isError);
          assert.deepStrictEqual((read.content ?? []).slice(1), answer.content);
        } finally {
          await stand.close();
        }
      });
    }

    it('HandlerScript run_discard cancels a running read: its session logged off, the run cancelled', async () => {
      const stand = await longStand(TOOL, {
        backgroundRuns: new InMemoryBackgroundRuns(),
      });
      try {
        const hold = stand.standIn.hold(stand.isToolRequest);
        const started = await stand.call(TOOL, { ...args, background: true });
        await hold.arrived;
        const handle = handleOf(started);
        const session = stand.standIn.requests
          .filter(stand.isToolRequest)
          .at(-1)?.session;
        assert.notEqual(session, undefined);

        const discarded = await stand.call('HandlerScript', {
          action: 'run_discard',
          run_handle: handle,
        });
        assert.ok(!discarded.isError);
        assert.deepStrictEqual(payloadOf(discarded), {
          run_handle: handle,
          state: 'cancelled',
        });
        await until(() => stand.standIn.loggedOff().includes(session ?? ''));
        assert.equal(await listedState(stand, handle), 'cancelled');
        hold.release();
      } finally {
        await stand.close();
      }
    });

    it('one connection per background run: the call into the full entry opens no second one', async (t) => {
      const fresh = t.mock.method(packageSessions, 'openFreshConnection');
      const inCall = t.mock.method(longCall, 'runLongCall');
      const stand = await longStand(TOOL, {
        backgroundRuns: new InMemoryBackgroundRuns(),
      });
      try {
        const started = await stand.call(TOOL, { ...args, background: true });
        const handle = handleOf(started);
        await until(
          async () => (await listedState(stand, handle)) === 'finished',
        );
        assert.equal(fresh.mock.callCount(), 1);
        assert.equal(inCall.mock.callCount(), 0);
        const sessions = new Set(
          stand.standIn.requests
            .filter(stand.isToolRequest)
            .map((r) => r.session),
        );
        assert.equal(sessions.size, 1);
      } finally {
        await stand.close();
      }
    });

    it('without a strategy, HandlerSystem is listed without background and answers in the call', async () => {
      const stand = await longStand(TOOL);
      try {
        assert.ok(!(await stand.inputs(TOOL)).includes('background'));
        const described = await stand.described(TOOL);
        assert.ok(
          described.includes(
            'Runs on an ABAP session of its own and answers its result in the call.',
          ),
        );
        assert.ok(!described.includes('run_handle'));
        const answer = await stand.call(TOOL, args);
        assert.equal(payloadOf(answer).run_handle, undefined);
        assert.ok(
          stand.standIn.requests.filter(stand.isToolRequest).length > 0,
        );
      } finally {
        await stand.close();
      }
    });
  });
}
