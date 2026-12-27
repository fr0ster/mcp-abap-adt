/**
 * `HandlerSearch` is a listed long tool (D25, D24's rules), one case per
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
import { SEARCH_ACTIONS, type SearchAction } from '../../../lib/compact';
import * as longCall from '../../../lib/longCall';
import { isLongRead, isLongTool, LONG_TOOLS } from '../../../lib/longTools';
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

const TOOL = 'HandlerSearch';

/** The actions that send one request: ordinary calls in the call, no long reads. */
const SINGLE_ACTIONS = ['inactive_objects', 'adt_types', 'type_info'] as const;
type ReadAction = Exclude<SearchAction, (typeof SINGLE_ACTIONS)[number]>;
const isRead = (action: SearchAction): action is ReadAction =>
  !SINGLE_ACTIONS.some((single) => single === action);
const READ_ACTIONS = SEARCH_ACTIONS.filter(isRead);

/** Each action's arguments: valid, enough for its first request. Placeholder names only. */
const ARGS: Readonly<Record<ReadAction, Record<string, unknown>>> = {
  search_source: { query: 'placeholder', packages: ['PLACEHOLDER_PACKAGE'] },
  search_object: { query: 'PLACEHOLDER*' },
  where_used: { object_name: 'PLACEHOLDER_CLASS', object_type: 'class' },
  package_tree: { package_name: 'PLACEHOLDER_PACKAGE' },
  transports: {},
  keyword_documentation: { query: 'placeholder' },
  describe: { objects: [{ object_name: 'PLACEHOLDER_CLASS' }] },
  structures: { structure_name: 'PLACEHOLDER_STRUCTURE' },
  object_list: { object_type: 'program', object_name: 'PLACEHOLDER_PROGRAM' },
  browse: { object_search_pattern: 'PLACEHOLDER*' },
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

describe('HandlerSearch is a long tool', () => {
  it('is on the approved list, its runs read and discarded by compact’s tools', () => {
    assert.equal(isLongTool(TOOL), true);
    assert.ok(LONG_TOOLS.includes(TOOL));
    assert.deepStrictEqual(runToolsOf(TOOL), {
      get: 'HandlerScript',
      discard: 'HandlerScript',
    });
  });

  for (const action of READ_ACTIONS) {
    it(format('a read of HandlerSearch is no run mode: %s', action), () => {
      assert.equal(isLongRead(TOOL, argsOf(action)), true);
      assert.equal(
        isLongRead(TOOL, { ...argsOf(action), background: true }),
        true,
      );
    });
  }
});

describe('the single-request actions are no long reads', () => {
  const calls = [
    { action: 'inactive_objects' },
    { action: 'adt_types' },
    { action: 'type_info', type_name: 'PLACEHOLDER_TYPE' },
  ];
  for (const args of calls) {
    it(
      format('%s refuses background true, nothing sent', args.action),
      async () => {
        assert.equal(isLongRead(TOOL, args), false);
        const stand = await longStand(TOOL, {
          backgroundRuns: new InMemoryBackgroundRuns(),
        });
        try {
          const before = stand.standIn.requests.filter(
            stand.isToolRequest,
          ).length;
          const refused = await stand.call(TOOL, { ...args, background: true });
          assert.equal(refused.isError, true);
          assert.equal(
            stand.standIn.requests.filter(stand.isToolRequest).length,
            before,
          );
        } finally {
          await stand.close();
        }
      },
    );
  }
});

for (const action of READ_ACTIONS) {
  describe(format('HandlerSearch %s', action), () => {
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
          assert.ok(!(answer.content?.[0]?.text ?? '').includes('run_handle'));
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

    it('without a strategy, HandlerSearch is listed without background and answers in the call', async () => {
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
        assert.ok(!(answer.content?.[0]?.text ?? '').includes('run_handle'));
        assert.ok(
          stand.standIn.requests.filter(stand.isToolRequest).length > 0,
        );
      } finally {
        await stand.close();
      }
    });
  });
}
