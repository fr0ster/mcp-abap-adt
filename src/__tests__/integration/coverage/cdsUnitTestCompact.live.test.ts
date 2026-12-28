/**
 * A CDS unit test written by compact `HandlerWrite`, live (owner,
 * 2026-12-28): its create is its class's create request alone; its tests go
 * in through the explicit chain every type takes — `lock` of the class,
 * `update` of the `CDS_UNIT_TEST` with the `lock_handle`, `unlock`,
 * `activate` — and `HandlerWrite` `delete` removes it (the class's
 * deletion). The create, the update and the delete are its coverage rows
 * (`liveCall`); the lock, unlock, activate and reads are other suites'
 * (`livePrepare`). The view under test is the configuration's shared one
 * (`cds_unit_test` case `full_workflow`), read only. The class is the run's own, in the package the coverage suites
 * create in (`ownPackage`, `$TMP` on premise): its name read free first and
 * recorded for cleanup before its create, deleted at the end and read
 * absent.
 *
 * Run: MCP_TEST_CONFIG=<config> npm run test:integration -- src/__tests__/integration/coverage/cdsUnitTestCompact.live.test.ts
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import { getTestCase } from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  forgetCreated,
  liveCall,
  livePrepare,
  liveSuite,
  recordCreated,
} from '../helpers/live';
import { skipRunningTest } from '../helpers/runningTest';
import {
  holdLock,
  lockReleased,
  member,
  onRequest,
  ownPackage,
  payloadOf,
  releaseHeldLocks,
  request,
  succeeded,
  unlockSending,
} from './ownObjects';

const SUFFIX = randomBytes(2).toString('hex').toUpperCase().slice(0, 3);
const CLASS_NAME = `ZCL_MCP_CUT${SUFFIX}`;

/** The shared view the configuration names for CDS unit tests; `undefined` when none. */
function viewUnderTest(): string | undefined {
  const name = member(
    getTestCase('cds_unit_test', 'full_workflow')?.params,
    'cds_view_name',
  );
  return typeof name === 'string' && name !== '' ? name : undefined;
}

const NOT_SET =
  'cds_unit_test.test_cases[name=full_workflow].params.cds_view_name is not set';

/** The local test class of the view, with one test method named `method`. */
function testClasses(view: string, method: string): string {
  return [
    `"! @testing ${view}`,
    'CLASS ltc_view DEFINITION FINAL FOR TESTING',
    '  DURATION SHORT RISK LEVEL HARMLESS.',
    '  PRIVATE SECTION.',
    `    METHODS ${method} FOR TESTING.`,
    'ENDCLASS.',
    'CLASS ltc_view IMPLEMENTATION.',
    `  METHOD ${method}.`,
    '    cl_abap_unit_assert=>assert_true( abap_true ).',
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

const classRead = { tool: 'GetClass', args: { class_name: CLASS_NAME } };

liveSuite(
  ['onprem', 'cloud'],
  'A CDS unit test of the run, by compact HandlerWrite',
  () => {
    after(async () => {
      await releaseHeldLocks();
      await deleteRecorded();
      await expectAbsent(classRead);
    });

    it('create, lock, update, unlock, activate, delete', async () => {
      const view = viewUnderTest();
      if (view === undefined) {
        skipRunningTest(NOT_SET);
        return;
      }
      // The view is there, read only.
      succeeded(
        'HandlerRead the view under test',
        await livePrepare('HandlerRead', {
          object_type: 'DDL',
          object_name: view,
        }),
      );
      await expectNameFree(classRead);
      recordCreated('DeleteCdsUnitTest', {
        class_name: CLASS_NAME,
        ...onRequest(),
      });
      const created = await liveCall('HandlerWrite', {
        action: 'create',
        object_type: 'CDS_UNIT_TEST',
        object_name: CLASS_NAME,
        package_name: ownPackage(),
        description: `Tests of ${view}`,
        transport_request: request(),
      });
      succeeded('HandlerWrite create CDS_UNIT_TEST', created);

      const locked = await livePrepare('HandlerWrite', {
        action: 'lock',
        object_type: 'CLASS',
        object_name: CLASS_NAME,
      });
      const handle = member(
        payloadOf(succeeded('HandlerWrite lock CLASS', locked)),
        'lock_handle',
      );
      assert.equal(typeof handle, 'string', locked.text);
      if (typeof handle === 'string') {
        holdLock({
          object_type: 'CLASS',
          object_name: CLASS_NAME,
          lock_handle: handle,
        });
      }
      const written = await liveCall('HandlerWrite', {
        action: 'update',
        object_type: 'CDS_UNIT_TEST',
        object_name: CLASS_NAME,
        test_class_source: testClasses(view, 'passes'),
        lock_handle: handle,
        transport_request: request(),
      });
      unlockSending(String(handle));
      const unlockAnswer = await livePrepare('HandlerWrite', {
        action: 'unlock',
        object_type: 'CLASS',
        object_name: CLASS_NAME,
        lock_handle: handle,
      });
      const unlocked = succeeded('HandlerWrite unlock CLASS', unlockAnswer);
      if (unlocked.isError !== true) lockReleased(String(handle));
      succeeded('HandlerWrite update CDS_UNIT_TEST', written);
      succeeded(
        'HandlerWrite activate CLASS',
        await livePrepare('HandlerWrite', {
          action: 'activate',
          object_type: 'CLASS',
          object_name: CLASS_NAME,
        }),
      );
      const read = succeeded(
        'HandlerRead the test classes',
        await livePrepare('HandlerRead', {
          object_type: 'CLASS',
          object_name: CLASS_NAME,
          include: 'testclasses',
        }),
      );
      assert.ok(read.text.toLowerCase().includes('methods passes'), read.text);

      const deleted = await liveCall('HandlerWrite', {
        action: 'delete',
        object_type: 'CDS_UNIT_TEST',
        object_name: CLASS_NAME,
        transport_request: request(),
      });
      succeeded('HandlerWrite delete CDS_UNIT_TEST', deleted);
      await expectAbsent(classRead);
      forgetCreated('DeleteCdsUnitTest', {
        class_name: CLASS_NAME,
        ...onRequest(),
      });
    });
  },
);
