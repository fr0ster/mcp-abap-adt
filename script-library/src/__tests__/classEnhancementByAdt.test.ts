/**
 * `read-class-enhancement` over ADT, run in real QuickJS against a fake of
 * the calls it makes, core and compact: each include is read from its
 * version history's active version, the method includes are those the
 * INCLUDE statements name, and no class is created. Shapes and the absent
 * include's code as the version tools gave them (measured on premise,
 * 2026-12-31).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { JsonObject } from '../../../script-runs/src/runner/wire';
import {
  answered,
  refused,
  runOf,
  SETS,
  type SetName,
  StepServer,
} from './atcFakeServer';

/** The include `part` of the enhancement `name`. */
const include = (name: string, part = '') => `${name.padEnd(30, '=')}E${part}`;

/** What the fake holds: the active source of each include, the where-used list, ENHOBJ's rows. */
interface System {
  readonly sources: Readonly<Record<string, readonly string[]>>;
  readonly users?: readonly string[];
  /** The enhancements ENHOBJ names; absent, no SQL read is served. */
  readonly table?: readonly string[];
  /** The refusal of an include's version history. */
  readonly refusal?: JsonObject;
}

function serverOf(system: System): StepServer {
  return new StepServer((step, args) => {
    const name = String(args.object_name ?? '');
    if (typeof args.content_uri === 'string') {
      // The compact read of a version's source takes this detail alone.
      if (args.part === 'version_source' && args.detail !== 'terse') {
        return refused({ error: 'part version_source takes detail terse' });
      }
      const lines = system.sources[args.content_uri.slice('/of/'.length)];
      return answered({ source: (lines ?? []).join('\n') });
    }
    if (step === 'GetSqlQuery') {
      return system.table === undefined
        ? undefined
        : answered({
            rows: system.table.map((each) => ({ ENHNAME: each })),
            total_rows: system.table.length,
          });
    }
    if (Array.isArray(args.objects)) {
      const users = system.users ?? [];
      return answered({
        queries: [
          {
            items: users.map((each) => ({
              role: 'result',
              object_type: 'ENHO/XH',
              object_name: each,
            })),
            totals: {
              references_sap: users.length,
              references_returned: users.length,
            },
          },
        ],
      });
    }
    if (String(args.object_type).toUpperCase() !== 'INCLUDE') return undefined;
    if (system.refusal !== undefined) return refused(system.refusal);
    return system.sources[name] === undefined
      ? refused({ code: 'ADT_OBJECT_NOT_FOUND', status: 404 })
      : answered({
          versions: [
            { versionId: '00002', contentUri: '/of/older' },
            { versionId: '00000', contentUri: `/of/${name}` },
          ],
        });
  });
}

const run = (set: SetName, args: JsonObject, server: StepServer) =>
  runOf('workaround', 'read-class-enhancement', set, args, server);

for (const set of SETS) {
  describe(`workaround/${set}/read-class-enhancement.js over ADT`, () => {
    it('reads E, EIMP and the method includes the INCLUDE statements name, gaps in their numbers or not; no class', async () => {
      const server = serverOf({
        sources: {
          [include('ZENH_X')]: [
            'ENHANCEMENT 8 .',
            `INCLUDE ${include('ZENH_X', 'M002')}.`,
            `INCLUDE ${include('ZENH_X', 'M005')}.`,
          ],
          [include('ZENH_X', 'IMP')]: ['CLASS lcl DEFINITION.  '],
          [include('ZENH_X', 'M002')]: ['METHOD b.'],
          [include('ZENH_X', 'M005')]: ['METHOD e.'],
        },
      });
      const answer = await run(set, { enhancement: 'zenh_x' }, server);
      assert.deepEqual(answer.summary, {
        enhancements: ['ZENH_X'],
        routes: ['adt'],
        includes: 4,
      });
      assert.deepEqual(
        (answer.data as JsonObject[]).map((each) => [each.include, each.lines]),
        [
          [
            include('ZENH_X'),
            [
              'ENHANCEMENT 8 .',
              `INCLUDE ${include('ZENH_X', 'M002')}.`,
              `INCLUDE ${include('ZENH_X', 'M005')}.`,
            ],
          ],
          [include('ZENH_X', 'IMP'), ['CLASS lcl DEFINITION.']],
          [include('ZENH_X', 'M002'), ['METHOD b.']],
          [include('ZENH_X', 'M005'), ['METHOD e.']],
        ],
      );
      // Two calls an include: its versions, then the active one's source.
      assert.equal(server.steps.length, 8);
    });

    it('a class: the enhancements whose includes name it, by CORE_OBJECT or as a friend; one that names none is decided by ENHOBJ', async () => {
      const sources = {
        [include('ZENH_A')]: ['ENHANCEMENT 1 .'],
        [include('ZENH_A', 'IMP')]: [
          'DATA CORE_OBJECT TYPE REF TO ZCL_X . "#EC NEEDED',
        ],
        [include('ZENH_B')]: [
          'CLASS zcl_x DEFINITION LOCAL FRIENDS lcl_zenh_b.',
        ],
        [include('ZENH_C')]: ['  methods M importing !X type ref to ZCL_X .'],
        [include('ZENH_D')]: ['  class-data C type ref to ZCL_X .'],
        [include('ZENH_E', 'IMP')]: ['DATA CORE_OBJECT TYPE REF TO ZCL_OTHER.'],
        [include('ZENH_E')]: ['  data O type ref to ZCL_X .'],
      };
      const users = ['ZENH_A', 'ZENH_B', 'ZENH_C', 'ZENH_D', 'ZENH_E'];
      const decided = await run(
        set,
        { class: 'zcl_x' },
        serverOf({ sources, users, table: ['ZENH_A', 'ZENH_B', 'ZENH_C'] }),
      );
      assert.deepEqual(decided.summary, {
        class: 'ZCL_X',
        found_by: 'where-used',
        enhancements: ['ZENH_A', 'ZENH_B', 'ZENH_C'],
        routes: ['adt', 'sql'],
        includes: 4,
      });

      const undecided = await run(
        set,
        { class: 'zcl_x' },
        serverOf({ sources, users }),
      );
      const summary = undecided.summary as JsonObject;
      assert.equal(Object.keys(summary)[0], 'unread');
      assert.deepEqual(
        (summary.unread as JsonObject[]).map((each) => each.what),
        ['ZENH_C', 'ZENH_D'].map(
          (name) => `whether ${name} enhances ZCL_X or only uses it`,
        ),
      );
      assert.deepEqual(summary.enhancements, [
        'ZENH_A',
        'ZENH_B',
        'ZENH_C',
        'ZENH_D',
      ]);
    });

    it('an enhancement with no include is an error and no other way is tried; a refusal of ADT is named beside what the other ways need', async () => {
      const none = serverOf({ sources: {} });
      await assert.rejects(
        run(set, { enhancement: 'ZENH_X' }, none),
        /ZENH_X: no include of this class enhancement found/,
      );
      assert.equal(none.steps.length, 2);
      await assert.rejects(
        run(
          set,
          { enhancement: 'ZENH_X' },
          serverOf({
            sources: {},
            refusal: { code: 'FORBIDDEN', message: 'no authorization' },
          }),
        ),
        (error: Error) =>
          error.message.includes('--allow-workaround') &&
          error.message.includes('nothing was created') &&
          error.message.includes('ADT did not give it') &&
          error.message.includes('no authorization'),
      );
    });
  });
}
