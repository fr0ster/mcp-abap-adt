import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { handleAmdpDebugCancel } from '../../../handlers/debugger/debug/handleAmdpDebugCancel';
import { handleAmdpDebugGetTable } from '../../../handlers/debugger/debug/handleAmdpDebugGetTable';
import { handleAmdpDebugSetBreakpoints } from '../../../handlers/debugger/debug/handleAmdpDebugSetBreakpoints';
import { handleAmdpDebugStart } from '../../../handlers/debugger/debug/handleAmdpDebugStart';
import { handleAmdpDebugStep } from '../../../handlers/debugger/debug/handleAmdpDebugStep';
import { handleAmdpDebugStop } from '../../../handlers/debugger/debug/handleAmdpDebugStop';
import { handleAmdpDebugWait } from '../../../handlers/debugger/debug/handleAmdpDebugWait';
import { AmdpSession } from '../../../lib/debugger/AmdpSession';
import {
  outOfFlowContext,
  outOfFlowHandler,
} from '../../../lib/debugger/access';
import { DebuggerInstance } from '../../../lib/debugger/DebuggerInstance';
import { DebugHandlersGroup } from '../../../lib/handlers/groups/DebugHandlersGroup';
import { InstanceState } from '../../../lib/state/InstanceState';

const json = (r: any) => JSON.parse(r.content[0].text);

/** An AMDP session that records what the handlers asked of it. */
function fakeAmdp() {
  const calls: Array<[string, ...unknown[]]> = [];
  let holds = true;
  let tell = () => {};
  const amdp = {
    holdsState: () => holds,
    pending: () => false,
    failures: () => [],
    bind() {
      return this;
    },
    observe: (f: () => void) => {
      tell = f;
    },
    start: async (o: unknown): ReturnType<AmdpSession['start']> => {
      calls.push(['start', o]);
      return {
        mainId: 'M1',
        breakpoints: [{ class_name: 'ZCL_A', line: 14, state: 'PENDING' }],
      };
    },
    setBreakpoints: async (
      l: unknown,
    ): ReturnType<AmdpSession['setBreakpoints']> => {
      calls.push(['setBreakpoints', l]);
      return {
        value: [{ class_name: 'ZCL_A', line: 20, state: 'VALID' }],
        raw: '<sync/>',
      };
    },
    wait: async (s: unknown): ReturnType<AmdpSession['wait']> => {
      calls.push(['wait', s]);
      return {
        state: 'event',
        events: [
          {
            kind: 'ON_BREAK',
            requestId: 'Q7',
            debuggeeId: 'D1',
            line: 14,
            variables: [{ name: 'LV_I', value: '1' }],
            breakpoints: [],
            body: '<b/>',
          },
        ],
      };
    },
    step: async (a: unknown) => {
      calls.push(['step', a]);
      return { value: 'moving', raw: '' };
    },
    getTable: async (v: unknown, q: unknown) => {
      calls.push(['getTable', v, q]);
      return { value: { rows: [{ A: '1' }], columns: ['A'] }, raw: '<t/>' };
    },
    cancel: async () => {
      calls.push(['cancel']);
    },
    stop: async () => {
      calls.push(['stop']);
      holds = false;
      tell();
    },
  } as any;
  return { amdp, calls };
}

function install(amdp: any = fakeAmdp().amdp, abapHolds = false) {
  const state = new InstanceState();
  const abap = {
    holdsState: () => abapHolds,
    pending: () => false,
    failures: () => [],
    bind() {
      return this;
    },
    observe() {},
    ids: {},
  } as any;
  const instance = new DebuggerInstance({ abap, amdp });
  state.attach(instance);
  const context = { connection: {}, state, debugger: () => instance } as any;
  return { state, context, instance };
}

describe('AMDP debugger handlers', () => {
  it('the group serves the seven AMDP tools', () => {
    const names = new DebugHandlersGroup({} as any)
      .getHandlers()
      .map((e) => e.toolDefinition.name);
    for (const n of [
      'AmdpDebugStart',
      'AmdpDebugSetBreakpoints',
      'AmdpDebugWait',
      'AmdpDebugStep',
      'AmdpDebugGetTable',
      'AmdpDebugCancel',
      'AmdpDebugStop',
    ])
      assert.ok(names.includes(n));
  });

  it('start passes stop_existing, the breakpoints and the run, and answers the handle', async () => {
    const f = fakeAmdp();
    const { context, state } = install(f.amdp);
    const r: any = await handleAmdpDebugStart(outOfFlowContext(context), {
      stop_existing: true,
      breakpoints: [{ class_name: 'zcl_a', line: 14 }],
      run: { kind: 'class', name: 'zcl_a' },
    });
    assert.deepStrictEqual(f.calls, [
      [
        'start',
        {
          stopExisting: true,
          breakpoints: [{ class_name: 'zcl_a', line: 14 }],
          run: { kind: 'class', name: 'ZCL_A' },
        },
      ],
    ]);
    assert.deepStrictEqual(json(r), {
      mainId: 'M1',
      breakpoints: [{ class_name: 'ZCL_A', line: 14, state: 'PENDING' }],
      state_handle: state.handle,
    });
  });

  it('a refused start answers the handle with its error while the state holds something, and none when it holds nothing', async () => {
    const f = fakeAmdp();
    f.amdp.start = async () => {
      throw new Error('socket hang up; not undone: stop: not stopped');
    };
    const { context, state } = install(f.amdp);
    const r: any = await handleAmdpDebugStart(outOfFlowContext(context), {
      breakpoints: [{ class_name: 'zcl_a', line: 14 }],
    });
    assert.equal(r.isError, true);
    assert.ok(
      r.content
        .map((c: any) => c.text)
        .join('\n')
        .includes(state.handle),
    );
    const g = fakeAmdp();
    g.amdp.holdsState = () => false;
    g.amdp.start = async () => {
      throw new Error('socket hang up');
    };
    const other = install(g.amdp);
    const r2: any = await handleAmdpDebugStart(
      outOfFlowContext(other.context),
      {
        breakpoints: [{ class_name: 'zcl_a', line: 14 }],
      },
    );
    assert.equal(r2.isError, true);
    assert.equal(r2.content.length, 1);
  });

  it('start without stop_existing does not stop an existing one', async () => {
    const f = fakeAmdp();
    const { context } = install(f.amdp);
    await handleAmdpDebugStart(outOfFlowContext(context), {
      breakpoints: [{ class_name: 'ZCL_A', line: 1 }],
    });
    assert.equal((f.calls[0][1] as any).stopExisting, false);
  });

  it('set breakpoints replaces the list on the session', async () => {
    const f = fakeAmdp();
    const { context, state } = install(f.amdp);
    const r: any = await handleAmdpDebugSetBreakpoints(
      outOfFlowContext(context),
      {
        state_handle: state.handle,
        breakpoints: [{ class_name: 'ZCL_A', line: 20 }],
      },
    );
    assert.deepStrictEqual(f.calls, [
      ['setBreakpoints', [{ class_name: 'ZCL_A', line: 20 }]],
    ]);
    assert.deepStrictEqual(json(r), {
      breakpoints: [{ class_name: 'ZCL_A', line: 20, state: 'VALID' }],
    });
  });

  it('wait passes hold_seconds (10 by default); terse events keep the ids that tell them apart', async () => {
    const f = fakeAmdp();
    const { context, state } = install(f.amdp);
    const r: any = await handleAmdpDebugWait(outOfFlowContext(context), {
      state_handle: state.handle,
      hold_seconds: 3,
    });
    await handleAmdpDebugWait(outOfFlowContext(context), {
      state_handle: state.handle,
    });
    assert.deepStrictEqual(f.calls, [
      ['wait', 3],
      ['wait', 10],
    ]);
    assert.deepStrictEqual(json(r), {
      state: 'event',
      events: [
        {
          kind: 'ON_BREAK',
          requestId: 'Q7',
          debuggeeId: 'D1',
          line: 14,
          variables: [{ name: 'LV_I', value: '1' }],
        },
      ],
    });
  });

  it('step passes over and continue', async () => {
    const f = fakeAmdp();
    const { context, state } = install(f.amdp);
    const a: any = await handleAmdpDebugStep(outOfFlowContext(context), {
      state_handle: state.handle,
      action: 'over',
    });
    await handleAmdpDebugStep(outOfFlowContext(context), {
      state_handle: state.handle,
      action: 'continue',
    });
    assert.deepStrictEqual(f.calls, [
      ['step', 'over'],
      ['step', 'continue'],
    ]);
    assert.deepStrictEqual(json(a), { state: 'moving' });
  });

  it('get table passes the variable and the query; a blank variable is an error', async () => {
    const f = fakeAmdp();
    const { context, state } = install(f.amdp);
    const r: any = await handleAmdpDebugGetTable(outOfFlowContext(context), {
      state_handle: state.handle,
      variable: 'lt_x',
      query: 'SELECT 1 FROM :lt_x',
      row_number: 5,
    });
    await handleAmdpDebugGetTable(outOfFlowContext(context), {
      state_handle: state.handle,
      variable: 'lt_x',
      row_number: 5,
    });
    assert.deepStrictEqual(f.calls, [
      ['getTable', 'lt_x', 'SELECT 1 FROM :lt_x'],
      ['getTable', 'lt_x', undefined],
    ]);
    assert.deepStrictEqual(json(r), [{ A: '1' }]);
    for (const variable of ['', '  ']) {
      const e: any = await handleAmdpDebugGetTable(outOfFlowContext(context), {
        state_handle: state.handle,
        variable,
        row_number: 5,
      });
      assert.equal(e.isError, true);
    }
    assert.equal(f.calls.length, 2);
  });

  it('cancel cancels the debuggee', async () => {
    const f = fakeAmdp();
    const { context, state } = install(f.amdp);
    const r: any = await handleAmdpDebugCancel(outOfFlowContext(context), {
      state_handle: state.handle,
    });
    assert.deepStrictEqual(f.calls, [['cancel']]);
    assert.equal(r.content[0].text, 'cancelled');
  });

  it("every tool but the start refuses a handle that is not the instance's", async () => {
    const f = fakeAmdp();
    const { context } = install(f.amdp);
    const args = {
      state_handle: 'NOPE',
      action: 'over' as const,
      variable: 'v',
      row_number: 5,
      breakpoints: [{ class_name: 'ZCL_A', line: 1 }],
    };
    for (const h of [
      outOfFlowHandler(handleAmdpDebugSetBreakpoints),
      outOfFlowHandler(handleAmdpDebugWait),
      outOfFlowHandler(handleAmdpDebugStep),
      outOfFlowHandler(handleAmdpDebugGetTable),
      outOfFlowHandler(handleAmdpDebugCancel),
      outOfFlowHandler(handleAmdpDebugStop),
    ]) {
      const r: any = await h(context, args);
      assert.equal(r.isError, true);
      assert.ok(r.content[0].text.includes('state is not available'));
    }
    assert.deepStrictEqual(f.calls, []);
  });

  it('an AMDP stop invalidates the handle once nothing else is held; with ABAP still held, the handle stays', async () => {
    for (const abapHolds of [false, true]) {
      const f = fakeAmdp();
      const { context, state } = install(f.amdp, abapHolds);
      const old = state.handle;
      await handleAmdpDebugStop(outOfFlowContext(context), {
        state_handle: old,
      });
      assert.deepStrictEqual(f.calls, [['stop']]);
      assert.equal(state.handle === old, abapHolds);
    }
  });

  it('a step without a session is not available', async () => {
    const state = new InstanceState();
    const instance = new DebuggerInstance({
      abap: {
        holdsState: () => false,
        pending: () => false,
        failures: () => [],
        bind() {
          return this;
        },
        observe() {},
        ids: {},
      } as any,
      amdp: new AmdpSession({} as any),
    });
    state.attach(instance);
    const r: any = await handleAmdpDebugStep(
      outOfFlowContext({
        connection: {},
        state,
        debugger: () => instance,
      } as any),
      { state_handle: state.handle, action: 'over' },
    );
    assert.equal(r.isError, true);
    assert.ok(r.content[0].text.includes('state is not available'));
  });
});
