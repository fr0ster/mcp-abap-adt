/**
 * `RuntimeRunClass` with and without `profile` (resource-store spec §9). With
 * `profile` the handler schedules the trace, runs the class and answers
 * `profiler_id` and `object_name`; it reads no trace list, before or after.
 *
 * The corpus holds no profiling exchange, so every case here runs on fakes,
 * not on a recording connection. Nothing in this file is measured against a
 * real SAP response; it pins the handler's own composition.
 */

// A new file, so nothing is in scope from anywhere else — unlike the tasks that
// extend an existing test.
import assert from 'node:assert/strict';
import { it, mock } from 'node:test';
import { format } from 'node:util';
import { mockModuleExports } from '../helpers/moduleMock';

// adt-clients replaced for this file before any module under test loads: the
// handlers and src/lib/clients bind it when they load (node:test mock.module,
// helpers/moduleMock.ts; its other exports stay the real ones).
const AdtExecutorMock = mock.fn<(...args: any[]) => any>(
  function AdtExecutor() {
    return {
      getClassExecutor: () => classExecutor,
    };
  },
);
const AdtRuntimeClientMock = mock.fn<(...args: any[]) => any>(
  function AdtRuntimeClient() {
    return {
      getProfiler: () => profiler,
    };
  },
);
mockModuleExports(require.resolve('@mcp-abap-adt/adt-clients'), {
  AdtExecutor: AdtExecutorMock,
  AdtRuntimeClient: AdtRuntimeClientMock,
});

import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import {
  handleRuntimeRunClass,
  TOOL_DEFINITION,
} from '../../handlers/system/high/handleRuntimeRunClass';
import { classPoolName } from '../../lib/strategies/runProjections';
import { assertNoProperty } from '../helpers/assertions';
import { okResponse, refusedResponse } from '../helpers/fakeClient';

const context = { connection: {} as any, logger: undefined };

let classExecutor: Record<string, unknown>;
let profiler: Record<string, unknown>;

// `scheduleTrace` answers the profiler id `runWithProfiler` consumes.
const PROFILER_REQUEST = 'profiler-request-1';

const handlers = [
  [
    'RuntimeRunClass',
    handleRuntimeRunClass,
    { class_name: 'ZCL_X', profile: true },
  ],
] as const;

// `RuntimeRunClass` has TWO branches and only one of them profiles. Without
// this, a migration that routes every run through the profiler workflow passes
// every other test in this file — they all pass `profile: true`.
it('RuntimeRunClass without profile runs the class and touches no profiler', async () => {
  const run = mock.fn(async () => okResponse('output'));
  const schedule = mock.fn();
  const withProfiler = mock.fn();
  const list = mock.fn();
  classExecutor = {
    run,
    scheduleTrace: schedule,
    runWithProfiler: withProfiler,
  };
  profiler = { list };
  // The mocked constructor itself, so "does not construct AdtRuntimeClient" is
  // asserted rather than approximated by "did not call list()". A handler that
  // builds the client and asks it nothing passes the weaker check.
  AdtRuntimeClientMock.mock.resetCalls();

  const result: any = await handleRuntimeRunClass(context as any, {
    class_name: 'ZCL_X',
    profile: false,
  });

  assert.equal(run.mock.callCount(), 1);
  assert.equal(schedule.mock.callCount(), 0);
  assert.equal(withProfiler.mock.callCount(), 0);
  // Not even the snapshot: a plain run must not read the profiler feed, and
  // must not construct AdtRuntimeClient at all.
  assert.equal(list.mock.callCount(), 0);
  assert.equal(AdtRuntimeClientMock.mock.callCount(), 0);
  const payload = JSON.parse(result.content[0].text);
  assert.equal(payload.output, 'output');
  assert.equal(payload.profile, undefined);
});

for (const [_n, handler, args] of handlers) {
  it(format('%s passes the scheduled id to the profiler run', _n), async () => {
    const order: string[] = [];
    let passed: unknown;
    classExecutor = {
      scheduleTrace: async () => {
        order.push('schedule');
        return okResponse(PROFILER_REQUEST);
      },
      runWithProfiler: async (_target: unknown, options: any) => {
        order.push('run');
        passed = options?.profilerId;
        return okResponse('done');
      },
    };
    profiler = { list: async () => okResponse([]) };
    await (handler as any)(context as any, args);
    assert.deepStrictEqual(order, ['schedule', 'run']);
    // The order alone proves nothing about the join: a handler calling
    // `runWithProfiler` with no id, the wrong id or a constant passes it.
    assert.equal(passed, PROFILER_REQUEST);
  });
}

for (const [_n, handler, args] of handlers) {
  it(format('%s stops at a refused schedule and never runs', _n), async () => {
    const run = mock.fn();
    classExecutor = {
      scheduleTrace: async () => refusedResponse('Trace scheduling refused'),
      runWithProfiler: run,
    };
    profiler = { list: async () => okResponse([]) };
    const result: any = await (handler as any)(context as any, args);
    assert.equal(result.isError, true);
    assert.equal(
      JSON.parse(result.content[0].text).message,
      'Trace scheduling refused',
    );
    assert.equal(JSON.parse(result.content[0].text).origin, 'refusal');
    assert.equal(run.mock.callCount(), 0);
  });
}

// The point of spec §9: with `profile` the handler reads no trace list. The
// profiler client is not even constructed, and a `list` that would answer is
// never asked, before the run or after it.
for (const [_n, handler, args] of handlers) {
  it(
    format('%s reads no trace list, before or after the run', _n),
    async () => {
      const list = mock.fn(async () => okResponse([]));
      classExecutor = {
        scheduleTrace: async () => okResponse(PROFILER_REQUEST),
        runWithProfiler: async () => okResponse('done'),
      };
      profiler = { list };
      AdtRuntimeClientMock.mock.resetCalls();
      const result: any = await (handler as any)(context as any, args);
      assert.equal(result.isError, false);
      assert.equal(list.mock.callCount(), 0);
      assert.equal(AdtRuntimeClientMock.mock.callCount(), 0);
    },
  );
}

for (const [_n, handler, args] of handlers) {
  it(
    format('%s answers profiler_id and the generated object_name', _n),
    async () => {
      classExecutor = {
        scheduleTrace: async () => okResponse(PROFILER_REQUEST),
        runWithProfiler: async () => okResponse('done'),
      };
      profiler = { list: async () => okResponse([]) };
      const result: any = await (handler as any)(context as any, args);
      const payload = JSON.parse(result.content[0].text);
      assert.equal(payload.success, true);
      assert.equal(payload.class_name, 'ZCL_X');
      assert.equal(payload.output, 'done');
      // The class pool: the name padded with `=` to 30 characters, then CP.
      assert.deepStrictEqual(payload.profile, {
        profiler_id: PROFILER_REQUEST,
        object_name: `ZCL_X${'='.repeat(25)}CP`,
      });
      assert.equal(payload.profile.object_name.length, 32);
      // Nothing the server cannot know: no trace id, no timestamp, no status.
      assert.equal('trace_id' in payload.profile, false);
      assert.equal('trace_id' in payload, false);
      assert.equal('run_status' in payload, false);
      assert.equal('trace_requests_status' in payload.profile, false);
    },
  );
}

it('the class pool name pads to 30 and appends CP, namespaces included', () => {
  assert.equal(
    classPoolName('ZCL_OK_TEST'),
    'ZCL_OK_TEST===================CP',
  );
  assert.equal(
    classPoolName('/NS/CL_DEMO'),
    '/NS/CL_DEMO===================CP',
  );
  assert.equal(classPoolName('Z'.repeat(30)), `${'Z'.repeat(30)}CP`);
});

it('the schema has none of the trace-search arguments', () => {
  const shape = Object.keys(TOOL_DEFINITION.inputSchema.shape);
  for (const gone of [
    'max_trace_attempts',
    'trace_retry_delay_ms',
    'trace_lookup_uris',
  ])
    assert.equal(shape.includes(gone), false, gone);
  assert.ok(shape.includes('profile'));
});

it('the profile argument says what correlates and what does not', () => {
  const words = TOOL_DEFINITION.inputSchema.shape.profile.description ?? '';
  for (const part of [
    'SAP writes the trace after the run',
    'carries no profiler id',
    'newest entry',
    'cannot be told apart',
    'RuntimeListProfilerTraceFiles',
    'RuntimeGetProfilerTraceData',
    'RuntimeAnalyzeProfilerTrace',
    'No timestamp',
  ])
    assert.ok(words.includes(part), part);
});

// A profiler option the caller did not give must not reach adt-clients as a
// key holding `undefined`: the client merges `{ ...DEFAULTS, ...options }`,
// and an undefined key there REPLACES the default. maxSizeForTraceFile lost
// its 30720 that way and left the parameters document altogether; an on-premise system
// (2026-09-25) then recorded every trace in state "Size violation". With the
// size given, the same run finished.
for (const [_n, handler, args] of handlers) {
  it(
    format('%s sends only the profiler options it was given', _n),
    async () => {
      let options: Record<string, unknown> | undefined;
      classExecutor = {
        scheduleTrace: async (given: Record<string, unknown>) => {
          options = given;
          return okResponse(PROFILER_REQUEST);
        },
        runWithProfiler: async () => okResponse('done'),
      };
      profiler = { list: async () => okResponse([]) };
      await (handler as any)(context as any, args);
      assert.notEqual(options, undefined);
      const undefinedKeys = Object.entries(options ?? {})
        .filter(([, value]) => value === undefined)
        .map(([key]) => key);
      assert.deepStrictEqual(undefinedKeys, []);
      assertNoProperty(options, 'maxSizeForTraceFile');
    },
  );
}
