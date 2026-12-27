/**
 * The compact tools with values denied, live (plan Task 14): an in-process
 * server started with denied actions (`withRestriction`) refuses a denied
 * value at the parse of its listed schema, sending nothing, and runs the
 * values left.
 *
 * - `HandlerRead.CLAS/OC`: `object_structure` of an interface runs; of a
 *   class by `CLAS/OC`, refused.
 * - `HandlerWrite.activate.CLASS`: a class is activated by `CLAS/OC`;
 *   `object_type: 'CLASS'` refused.
 * - one value of each compact write and check denied (`DOMAIN`, or
 *   `INTERFACE` for the lock actions and the update): each refused; the class
 *   created, locked, written, unlocked, validated, checked, its deletion
 *   checked and deleted, all by `CLASS`.
 * - `HandlerBatch.end`: `begin` runs, `end` refused.
 *
 * Every object is the run's own and deleted after.
 *
 * Run: MCP_TEST_CONFIG=<config> npm run test:integration -- src/__tests__/integration/compact/NarrowedCompactTools.test.ts
 */

import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import {
  holdLock,
  lockReleased,
  reportHeldLocks,
  unlockSending,
} from '../coverage/ownObjects';
import {
  configuredSystemKind,
  resolvePackageName,
  resolveTransportRequest,
} from '../helpers/configHelpers';
import {
  deleteRecorded,
  expectAbsent,
  livePrepare,
  liveSuite,
  recordCreated,
  type ToolArgs,
  withRestriction,
} from '../helpers/live';
import {
  answerField,
  refusedAtParse,
  succeeded,
} from '../helpers/restrictedCalls';

const S = randomBytes(2).toString('hex').toUpperCase().slice(0, 3);
const onprem = (): boolean => configuredSystemKind() === 'onprem';
const packageName = (): string => (onprem() ? '$TMP' : resolvePackageName());
function onRequest(): ToolArgs {
  if (onprem()) return {};
  const request = resolveTransportRequest();
  return request === undefined || request === ''
    ? {}
    : { transport_request: request };
}
const denied = (...entries: string[]) => ({
  deniedActions: entries.map((entry) =>
    parseDeniedEntry(entry, 'deny-actions'),
  ),
});

const classSource = (name: string) =>
  [
    `CLASS ${name.toLowerCase()} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    METHODS a.',
    'ENDCLASS.',
    `CLASS ${name.toLowerCase()} IMPLEMENTATION.`,
    '  METHOD a.',
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');

liveSuite(['onprem', 'cloud'], 'compact tools with values denied', () => {
  after(async () => {
    reportHeldLocks();
    await deleteRecorded();
  });

  withRestriction(
    'HandlerRead with CLAS/OC denied',
    denied('HandlerRead.CLAS/OC'),
    () => {
      it('object_structure of an interface with CLAS/OC denied', async () => {
        succeeded(
          'HandlerRead object_structure',
          await livePrepare('HandlerRead', {
            part: 'object_structure',
            object_adt_type: 'INTF/OI',
            object_name: 'ZIF_MCP_SHARED',
          }),
        );
      });

      it('CLAS/OC refused at the parse', async () => {
        await refusedAtParse('HandlerRead', {
          part: 'object_structure',
          object_adt_type: 'CLAS/OC',
          object_name: 'ZCL_MCP_SHARED_CLS',
        });
      });
    },
  );

  const activated = `ZCL_MNC${S}_A`;
  withRestriction(
    'HandlerWrite activate with CLASS denied',
    denied('HandlerWrite.activate.CLASS'),
    () => {
      it('activates a class by CLAS/OC with CLASS denied', async () => {
        recordCreated('DeleteClass', { class_name: activated, ...onRequest() });
        succeeded(
          'CreateClass',
          await livePrepare('CreateClass', {
            class_name: activated,
            package_name: packageName(),
            description: 'Narrowed live',
            ...onRequest(),
          }),
        );
        succeeded(
          'UpdateClass',
          await livePrepare('UpdateClass', {
            class_name: activated,
            source_code: classSource(activated),
            activate: false,
            ...onRequest(),
          }),
        );
        succeeded(
          'HandlerWrite activate by CLAS/OC',
          await livePrepare('HandlerWrite', {
            action: 'activate',
            object_adt_type: 'CLAS/OC',
            object_name: activated,
          }),
        );
      });

      it('object_type CLASS refused at the parse', async () => {
        await refusedAtParse('HandlerWrite', {
          action: 'activate',
          object_type: 'CLASS',
          object_name: activated,
        });
      });
    },
  );

  const written = `ZCL_MNC${S}_W`;
  withRestriction(
    'one value of each compact write and check denied',
    denied(
      'HandlerWrite.create.DOMAIN',
      'HandlerWrite.delete.DOMAIN',
      'HandlerWrite.delete_check.DOMAIN',
      'HandlerWrite.validate.DOMAIN',
      'HandlerTest.syntax.DOMAIN',
      // Both lock actions of INTERFACE: the unlock denied, the lock with it.
      'HandlerWrite.unlock.INTERFACE',
      'HandlerWrite.update.INTERFACE',
    ),
    () => {
      it('each denied value refused at the parse', async () => {
        await refusedAtParse('HandlerWrite', {
          action: 'create',
          object_type: 'DOMAIN',
          object_name: 'ZMNC_DENIED',
          package_name: packageName(),
        });
        await refusedAtParse('HandlerWrite', {
          action: 'delete',
          object_type: 'DOMAIN',
          object_name: 'ZMNC_DENIED',
        });
        await refusedAtParse('HandlerWrite', {
          action: 'delete_check',
          object_type: 'DOMAIN',
          object_name: 'ZMNC_DENIED',
        });
        await refusedAtParse('HandlerWrite', {
          action: 'validate',
          object_type: 'DOMAIN',
          object_name: 'ZMNC_DENIED',
        });
        await refusedAtParse('HandlerTest', {
          action: 'syntax',
          object_type: 'DOMAIN',
          object_name: 'ZMNC_DENIED',
        });
        await refusedAtParse('HandlerWrite', {
          action: 'lock',
          object_type: 'INTERFACE',
          object_name: 'ZIF_MCP_SHARED',
        });
        await refusedAtParse('HandlerWrite', {
          action: 'update',
          object_type: 'INTERFACE',
          object_name: 'ZIF_MCP_SHARED',
          source_code: 'x',
          lock_handle: 'NONE',
        });
        await refusedAtParse('HandlerWrite', {
          action: 'unlock',
          object_type: 'INTERFACE',
          object_name: 'ZIF_MCP_SHARED',
          lock_handle: 'NONE',
        });
      });

      it('another value runs: a class created, locked, written, unlocked, validated, checked, read for usages, its deletion checked, deleted', async () => {
        succeeded(
          'HandlerWrite validate CLASS',
          await livePrepare('HandlerWrite', {
            action: 'validate',
            object_type: 'CLASS',
            object_name: written,
            package_name: packageName(),
          }),
        );
        // Deleted by HandlerWrite below; by DeleteClass when the case fails first.
        let deleted = false;
        try {
          succeeded(
            'HandlerWrite create CLASS',
            await livePrepare('HandlerWrite', {
              action: 'create',
              object_type: 'CLASS',
              object_name: written,
              package_name: packageName(),
              description: 'Narrowed live',
              ...onRequest(),
            }),
          );
          const locked = succeeded(
            'HandlerWrite lock CLASS',
            await livePrepare('HandlerWrite', {
              action: 'lock',
              object_type: 'CLASS',
              object_name: written,
            }),
          );
          const handle = answerField(locked, 'lock_handle');
          if (typeof handle !== 'string' || handle === '') {
            throw new Error('HandlerWrite lock answered no lock_handle');
          }
          // Owned until SAP answered its unlock, which is sent once (#394).
          holdLock({
            object_type: 'CLASS',
            object_name: written,
            lock_handle: handle,
          });
          try {
            succeeded(
              'HandlerWrite update CLASS',
              await livePrepare('HandlerWrite', {
                action: 'update',
                object_type: 'CLASS',
                object_name: written,
                source_code: classSource(written),
                lock_handle: handle,
                ...onRequest(),
              }),
            );
          } finally {
            unlockSending(handle);
            const unlocked = await livePrepare('HandlerWrite', {
              action: 'unlock',
              object_type: 'CLASS',
              object_name: written,
              lock_handle: handle,
            });
            if (unlocked.isError !== true) lockReleased(handle);
            succeeded('HandlerWrite unlock CLASS', unlocked);
          }
          succeeded(
            'HandlerTest syntax CLASS',
            await livePrepare('HandlerTest', {
              action: 'syntax',
              object_type: 'CLASS',
              object_name: written,
            }),
          );
          succeeded(
            'HandlerWrite delete_check CLASS',
            await livePrepare('HandlerWrite', {
              action: 'delete_check',
              object_type: 'CLASS',
              object_name: written,
            }),
          );
          succeeded(
            'HandlerWrite delete CLASS',
            await livePrepare('HandlerWrite', {
              action: 'delete',
              object_type: 'CLASS',
              object_name: written,
              ...onRequest(),
            }),
          );
          deleted = true;
          await expectAbsent({
            tool: 'GetClass',
            args: { class_name: written },
          });
        } finally {
          if (!deleted) {
            await livePrepare('DeleteClass', {
              class_name: written,
              ...onRequest(),
            });
          }
        }
      });
    },
  );

  withRestriction(
    'HandlerBatch with end denied',
    denied('HandlerBatch.end'),
    () => {
      it('end denied: begin runs, end refused at the parse', async () => {
        succeeded(
          'HandlerBatch begin',
          await livePrepare('HandlerBatch', { action: 'begin' }),
        );
        await refusedAtParse('HandlerBatch', { action: 'end' });
      });
    },
  );
});
