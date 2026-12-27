/**
 * `HandlerProfile`'s run, `HandlerGetData`, `HandlerSession` and the five
 * debugger tools with a value denied, live (plan Task 14): an in-process
 * server started with denied actions (`withRestriction`) refuses the denied
 * value at the parse, sending nothing, and runs the values left end to end.
 *
 * - `HandlerProfile` `run`: `CLASS` profiles the shared run class; on premise
 *   `PROGRAM` the shared program; with `PROGRAM` denied, `PROGRAM` refused
 *   and `CLASS` runs.
 * - `HandlerGetData`: a table read by `object_name` and by `sql_query`; with
 *   `HandlerGetData.sql` denied, `sql_query` is no argument (a call with it alone
 *   names no table and sends nothing) and `object_name` reads.
 * - `HandlerSession`: `open` then `close`; with `close` denied, refused.
 * - the debugger: a line breakpoint in the shared run class set
 *   (`HandlerDebug`), a listen held (`HandlerDebug`)
 *   while the class runs in the background, the debuggee attached, its
 *   stack read in a debugger batch (`HandlerDebug` batch_begin, batch_end) and
 *   directly (`HandlerDebug`), one step over and a continue
 *   (`HandlerDebug`), the breakpoint deleted and the debug state ended;
 *   one action of each former tool denied and refused.
 *
 * The data tools are served as hard mode serves them (every set, data tools
 * on). Nothing is created; the debug state is ended in the case's own
 * `finally`.
 *
 * Run: MCP_TEST_CONFIG=<config> npm run test:integration -- src/__tests__/integration/compact/CompactRestrictedTools.test.ts
 */

import assert from 'node:assert/strict';
import { it } from 'node:test';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import { configuredSystemKind } from '../helpers/configHelpers';
import {
  type LiveAnswer,
  livePrepare,
  liveSuite,
  withRestriction,
} from '../helpers/live';
import {
  answerField,
  refusedAtParse,
  sentDuring,
  succeeded,
} from '../helpers/restrictedCalls';
import { skipRunningTest } from '../helpers/runningTest';
import { lineOfText } from '../helpers/sourceLine';

const onprem = (): boolean => configuredSystemKind() === 'onprem';
const denied = (...entries: string[]) => ({
  deniedActions: entries.map((entry) =>
    parseDeniedEntry(entry, 'deny-actions'),
  ),
});

/** The shared run class (`shared_dependencies`): running it changes nothing. */
const RUN_CLASS = 'ZMCP_SHR_PROF_CLS';
/** The shared run program, on premise. */
const RUN_PROGRAM = 'ZMCP_SHR_PROF_PROG';
/**
 * The text of the shared run class's line that writes its output: the
 * breakpoint's line is read from the class as the system holds it
 * (`lineOfText`), since the class is laid out differently per system.
 */
const OUTPUT_TEXT = 'out->write( lv_x ).';

liveSuite(
  ['onprem', 'cloud'],
  'compact tools with a value denied, run end to end',
  () => {
    withRestriction(
      'HandlerProfile run with PROGRAM denied',
      denied('HandlerProfile.run.PROGRAM'),
      () => {
        it('PROGRAM denied: refused at the parse, CLASS profiles a class run', async () => {
          if (onprem()) {
            await refusedAtParse('HandlerProfile', {
              action: 'run',
              target_type: 'PROGRAM',
              program_name: RUN_PROGRAM,
              background: false,
            });
          }
          const ran = succeeded(
            'HandlerProfile run CLASS',
            await livePrepare('HandlerProfile', {
              action: 'run',
              target_type: 'CLASS',
              class_name: RUN_CLASS,
              background: false,
            }),
          );
          assert.equal(answerField(ran, 'success'), true);
        });
      },
    );

    withRestriction('HandlerProfile run with nothing denied', {}, () => {
      it('PROGRAM profiles a program run', async () => {
        if (!onprem()) {
          skipRunningTest('ABAP cloud runs no program');
          return;
        }
        const ran = succeeded(
          'HandlerProfile run PROGRAM',
          await livePrepare('HandlerProfile', {
            action: 'run',
            target_type: 'PROGRAM',
            program_name: RUN_PROGRAM,
            background: false,
          }),
        );
        assert.equal(answerField(ran, 'success'), true);
      });
    });

    withRestriction('HandlerGetData', {}, () => {
      it('reads a table by object_name and by sql_query', async () => {
        succeeded(
          'HandlerGetData object_name',
          await livePrepare('HandlerGetData', {
            object_name: 'ZMCP_SHR_BTABL',
            max_rows: 5,
            background: false,
          }),
        );
        succeeded(
          'HandlerGetData sql_query',
          await livePrepare('HandlerGetData', {
            sql_query: 'SELECT fld1 FROM zmcp_shr_btabl',
            max_rows: 5,
            background: false,
          }),
        );
      });
    });

    withRestriction(
      'HandlerGetData with sql denied',
      denied('HandlerGetData.sql'),
      () => {
        it('sql denied: sql_query is no argument and sends nothing, object_name reads', async () => {
          // sql_query left the schema: the parse drops it, and a call with
          // it alone names no table — refused before anything is sent.
          const alone = await sentDuring('HandlerGetData', {
            sql_query: 'SELECT fld1 FROM zmcp_shr_btabl',
            background: false,
          });
          assert.equal(alone.answer.isError, true);
          assert.deepEqual(alone.sent, []);
          succeeded(
            'HandlerGetData object_name',
            await livePrepare('HandlerGetData', {
              object_name: 'ZMCP_SHR_BTABL',
              max_rows: 5,
              background: false,
            }),
          );
        });
      },
    );

    withRestriction(
      'HandlerSession with close denied',
      denied('HandlerSession.close'),
      () => {
        it('close denied: refused at the parse', async () => {
          await refusedAtParse('HandlerSession', { action: 'close' });
        });
      },
    );

    withRestriction('HandlerSession', {}, () => {
      it('open then close', async () => {
        const opened = succeeded(
          'HandlerSession open',
          await livePrepare('HandlerSession', { action: 'open' }),
        );
        const handle = answerField(opened, 'state_handle');
        assert.equal(typeof handle, 'string');
        succeeded(
          'HandlerSession close',
          await livePrepare('HandlerSession', {
            action: 'close',
            state_handle: handle,
          }),
        );
      });
    });

    withRestriction(
      'the debugger tool, one action of each former tool denied',
      denied(
        'HandlerDebug.terminate_debugger',
        'HandlerDebug.step_jump_to_line',
        'HandlerDebug.create_watchpoint',
        'HandlerDebug.set_variable_value',
        'HandlerDebug.batch_answers',
      ),
      () => {
        it('each denied action refused at the parse', async () => {
          await refusedAtParse('HandlerDebug', {
            kind: 'abap',
            action: 'terminate_debugger',
            state_handle: 'NONE',
          });
          await refusedAtParse('HandlerDebug', {
            kind: 'abap',
            action: 'step_jump_to_line',
            state_handle: 'NONE',
          });
          await refusedAtParse('HandlerDebug', {
            kind: 'abap',
            action: 'create_watchpoint',
            state_handle: 'NONE',
          });
          await refusedAtParse('HandlerDebug', {
            kind: 'abap',
            action: 'set_variable_value',
            state_handle: 'NONE',
          });
          await refusedAtParse('HandlerDebug', {
            action: 'batch_answers',
            state_handle: 'NONE',
          });
        });

        it('a breakpoint, a listen, a catch, the stack read alone and in a debugger batch, a step and a continue, the end', async () => {
          const read = succeeded(
            'GetClass the shared run class',
            await livePrepare('GetClass', { class_name: RUN_CLASS }),
          );
          const source = answerField(read, 'source');
          if (typeof source !== 'string') {
            throw new Error(`GetClass ${RUN_CLASS} answered no source`);
          }
          const outputLine = lineOfText(source, OUTPUT_TEXT, RUN_CLASS);
          const placed = succeeded(
            'HandlerDebug set_breakpoints',
            await livePrepare('HandlerDebug', {
              kind: 'abap',
              action: 'set_breakpoints',
              breakpoints: [
                {
                  object_type: 'CLAS',
                  object_name: RUN_CLASS,
                  line: outputLine,
                },
              ],
            }),
          );
          const handle = answerField(placed, 'state_handle');
          if (typeof handle !== 'string' || handle === '') {
            throw new Error('setBreakpoints answered no state_handle');
          }
          try {
            // The listen is held while the class runs on a session of its own.
            const listening: Promise<LiveAnswer> = livePrepare('HandlerDebug', {
              kind: 'abap',
              action: 'listen',
              state_handle: handle,
              hold_seconds: 60,
            });
            succeeded(
              'HandlerProfile run in the background',
              await livePrepare('HandlerProfile', {
                action: 'run',
                target_type: 'CLASS',
                class_name: RUN_CLASS,
                background: true,
              }),
            );
            const caught = succeeded('HandlerDebug listen', await listening);
            const debuggee = answerField(caught, 'debuggee_id');
            assert.equal(
              typeof debuggee,
              'string',
              'the listen caught no debuggee',
            );
            succeeded(
              'HandlerDebug attach',
              await livePrepare('HandlerDebug', {
                kind: 'abap',
                action: 'attach',
                state_handle: handle,
                debuggee_id: debuggee,
                server: answerField(caught, 'server'),
              }),
            );
            succeeded(
              'HandlerDebug get_stack',
              await livePrepare('HandlerDebug', {
                kind: 'abap',
                action: 'get_stack',
                state_handle: handle,
              }),
            );
            succeeded(
              'HandlerDebug batch_begin',
              await livePrepare('HandlerDebug', {
                action: 'batch_begin',
                state_handle: handle,
              }),
            );
            await livePrepare('HandlerDebug', {
              kind: 'abap',
              action: 'get_variables',
              state_handle: handle,
              names: ['LV_X'],
            });
            succeeded(
              'HandlerDebug batch_end',
              await livePrepare('HandlerDebug', {
                action: 'batch_end',
                state_handle: handle,
              }),
            );
            succeeded(
              'HandlerDebug step_over',
              await livePrepare('HandlerDebug', {
                kind: 'abap',
                action: 'step_over',
                state_handle: handle,
              }),
            );
            succeeded(
              'HandlerDebug step_continue',
              await livePrepare('HandlerDebug', {
                kind: 'abap',
                action: 'step_continue',
                state_handle: handle,
              }),
            );
            const breakpoint = answerField(placed, 'breakpoints');
            const id =
              Array.isArray(breakpoint) && breakpoint.length > 0
                ? Reflect.get(Object(breakpoint[0]), 'id')
                : undefined;
            if (typeof id === 'string') {
              succeeded(
                'HandlerDebug delete_breakpoint',
                await livePrepare('HandlerDebug', {
                  kind: 'abap',
                  action: 'delete_breakpoint',
                  state_handle: handle,
                  breakpoint_id: id,
                }),
              );
            }
          } finally {
            succeeded(
              'HandlerDebug end',
              await livePrepare('HandlerDebug', {
                kind: 'abap',
                action: 'end',
                state_handle: handle,
              }),
            );
          }
        });
      },
    );
  },
);
