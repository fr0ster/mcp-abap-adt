/**
 * The trace of a profiled run among the traces of the list
 * (`src/lib/runTrace.ts`): of the object, recorded not before the run began.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IAbapTraceEntry } from '../../lib/readings';
import { runTraceIn } from '../../lib/runTrace';
import { traceEntry } from '../helpers/traceEntry';

const READ_AT = '2026-01-01T10:00:30Z';
const at = (id: string, time: string, given: Partial<IAbapTraceEntry> = {}) =>
  traceEntry({ id, recordedAt: `2026-01-01T${time}Z`, ...given });
const find = (entries: IAbapTraceEntry[], elapsedMs = 5_400) =>
  runTraceIn({ readAt: READ_AT, entries }, 'ZPROG', elapsedMs);

describe('the trace of a profiled run', () => {
  it('is the one recorded since the run began, in short, wherever it stands in the list', () => {
    assert.deepStrictEqual(
      find([at('OWN', '10:00:26', { title: 'mine' }), at('OLD', '09:59:00')]),
      {
        trace_id: 'OWN',
        title: 'mine',
        recorded_at: '2026-01-01T10:00:26Z',
        user: 'SAPUSER01',
        state: 'Finished',
        runtime: 42,
        runtime_abap: 30,
        runtime_system: 10,
        runtime_database: 2,
      },
    );
  });

  it('counts the second the run began in, and not the one before', () => {
    // Begun at 10:00:24.600: a trace of that second is recorded as 10:00:24.
    assert.ok('trace_id' in find([at('OWN', '10:00:24')]));
    assert.ok('no_trace' in find([at('OLD', '10:00:23')]));
  });

  it('an older trace of the object is never answered for the run', () => {
    const none = find([at('OLD', '10:00:10')]);
    assert.ok('no_trace' in none && none.no_trace.includes('ZPROG'));
  });

  it("a trace of another object is not the run's", () => {
    assert.ok(
      'no_trace' in find([at('OTHER', '10:00:28', { objectName: 'ZOTHER' })]),
    );
  });

  it('several since then are all answered, each with its user, none chosen', () => {
    const several = find([
      at('A', '10:00:26'),
      at('B', '10:00:28', { user: 'SAPUSER02' }),
    ]);
    assert.ok('traces' in several);
    assert.deepStrictEqual(
      several.traces.map(({ trace_id, user }) => [trace_id, user]),
      [
        ['A', 'SAPUSER01'],
        ['B', 'SAPUSER02'],
      ],
    );
  });

  it('a list that states no time names no trace', () => {
    for (const readAt of [undefined, '', 'yesterday']) {
      const none = runTraceIn(
        { readAt, entries: [at('OWN', '10:00:26')] },
        'ZPROG',
        0,
      );
      assert.ok('no_trace' in none && none.no_trace.includes('no time'));
    }
  });
});
