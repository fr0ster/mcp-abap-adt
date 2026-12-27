/**
 * A message class and its messages, live, on both systems: the case creates
 * a message class of its own in the package the coverage suites create in
 * (`ownPackage`), its name read free first; only once SAP answered the
 * create is it recorded for cleanup, and every later case asserts that first,
 * so nothing is written into or deleted from a class this run did not create.
 * It reads it, changes its description, creates a message,
 * reads it, changes its text, deletes it and reads it absent (the delete of a
 * message that is not there and the create of one that is are refused, the
 * class unchanged), then deletes
 * the class and reads it absent. The cleanup deletes whatever is still
 * there (a record whose object is gone goes) and reads the class absent; a
 * name found taken is left alone.
 *
 * Then the same on compact, with a class of its own: `HandlerCreate`,
 * `HandlerRead`, `HandlerUpdate`, `HandlerDeletionCheck` and `HandlerDelete`
 * of `MESSAGE_CLASS` and `MESSAGE_CLASS_MESSAGE`, and the class's delete
 * with a `msgno`, refused where the single message's delete is denied.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import { parseDeniedEntry } from '../../../lib/access/deniedActions';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  liveCall,
  livePrepare,
  liveSuite,
  recordCreated,
  withRestriction,
} from '../helpers/live';
import {
  member,
  onRequest,
  ownPackage,
  payloadOf,
  request,
  succeeded,
} from './ownObjects';

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();
const CLASS = `ZMCP_MC_${SUFFIX}`;
const COMPACT_CLASS = `ZMCP_MD_${SUFFIX}`;
const NUMBER = '001';
const KEPT = '002';
const ABSENT = '999';

/** What a case says when the class is not this run's. */
const NOT_OURS = 'this run did not create the class: nothing is sent';

liveSuite(['onprem', 'cloud'], 'A message class and its messages', () => {
  let nameWasFree = false;
  let classCreated = false;

  after(async () => {
    await deleteRecorded();
    if (!nameWasFree) return;
    await expectAbsent({
      tool: 'GetMessageClass',
      args: { message_class_name: CLASS },
    });
  });

  it('CreateMessageClass, GetMessageClass, UpdateMessageClass', async () => {
    await expectNameFree({
      tool: 'GetMessageClass',
      args: { message_class_name: CLASS },
    });
    nameWasFree = true;
    const created = await liveCall('CreateMessageClass', {
      message_class_name: CLASS,
      description: 'MCP message class live case',
      package_name: ownPackage(),
      transport_request: request(),
    });
    succeeded('CreateMessageClass', created);
    classCreated = true;
    recordCreated('DeleteMessageClass', {
      message_class_name: CLASS,
      ...onRequest(),
    });
    const read = await liveCall('GetMessageClass', {
      message_class_name: CLASS,
    });
    succeeded('GetMessageClass', read);
    assert.ok(read.text.includes('MCP message class live case'));
    const updated = await liveCall('UpdateMessageClass', {
      message_class_name: CLASS,
      description: 'MCP message class changed',
      transport_request: request(),
    });
    succeeded('UpdateMessageClass', updated);
    const changed = succeeded(
      'GetMessageClass after the update',
      await livePrepare('GetMessageClass', { message_class_name: CLASS }),
    );
    assert.ok(changed.text.includes('MCP message class changed'));
  });

  it('CreateMessageClassMessage, GetMessageClassMessage, UpdateMessageClassMessage, DeleteMessageClassMessage', async () => {
    assert.ok(classCreated, NOT_OURS);
    const created = await liveCall('CreateMessageClassMessage', {
      message_class_name: CLASS,
      msgno: NUMBER,
      msgtext: 'MCP message &1',
      transport_request: request(),
    });
    succeeded('CreateMessageClassMessage', created);
    const read = await liveCall('GetMessageClassMessage', {
      message_class_name: CLASS,
      msgno: NUMBER,
    });
    succeeded('GetMessageClassMessage', read);
    assert.ok(read.text.includes('MCP message &1'));
    const updated = await liveCall('UpdateMessageClassMessage', {
      message_class_name: CLASS,
      msgno: NUMBER,
      msgtext: 'MCP message changed &1',
      transport_request: request(),
    });
    succeeded('UpdateMessageClassMessage', updated);
    const changed = succeeded(
      'GetMessageClassMessage after the update',
      await livePrepare('GetMessageClassMessage', {
        message_class_name: CLASS,
        msgno: NUMBER,
      }),
    );
    assert.ok(changed.text.includes('MCP message changed &1'));
    const before = succeeded(
      'GetMessageClass before the refused writes',
      await livePrepare('GetMessageClass', { message_class_name: CLASS }),
    );
    // The class's messages, their texts decoded: `&1`, never `&amp;1`.
    assert.ok(before.text.includes('MCP message changed &1'), before.text);
    assert.ok(!before.text.includes('&amp;'), before.text);
    const absent = await livePrepare('DeleteMessageClassMessage', {
      message_class_name: CLASS,
      msgno: ABSENT,
      ...onRequest(),
    });
    assert.equal(absent.isError, true, absent.text);
    assert.ok(absent.text.includes(`${ABSENT} does not exist`), absent.text);
    const taken = await livePrepare('CreateMessageClassMessage', {
      message_class_name: CLASS,
      msgno: NUMBER,
      msgtext: 'MCP message overwritten',
      ...onRequest(),
    });
    assert.equal(taken.isError, true, taken.text);
    assert.ok(taken.text.includes('already exists'), taken.text);
    const unchanged = succeeded(
      'GetMessageClass after the refused writes',
      await livePrepare('GetMessageClass', { message_class_name: CLASS }),
    );
    assert.equal(unchanged.text, before.text);
    const still = succeeded(
      'GetMessageClassMessage after the refused writes',
      await livePrepare('GetMessageClassMessage', {
        message_class_name: CLASS,
        msgno: NUMBER,
      }),
    );
    assert.equal(still.text, changed.text);
    const deleted = await liveCall('DeleteMessageClassMessage', {
      message_class_name: CLASS,
      msgno: NUMBER,
      transport_request: request(),
    });
    succeeded('DeleteMessageClassMessage', deleted);
    await expectAbsent({
      tool: 'GetMessageClassMessage',
      args: { message_class_name: CLASS, msgno: NUMBER },
    });
  });

  it('DeleteMessageClass deletes the class', async () => {
    assert.ok(classCreated, NOT_OURS);
    const deleted = await liveCall('DeleteMessageClass', {
      message_class_name: CLASS,
      transport_request: request(),
    });
    succeeded('DeleteMessageClass', deleted);
    await expectAbsent({
      tool: 'GetMessageClass',
      args: { message_class_name: CLASS },
    });
  });
});

liveSuite(
  ['onprem', 'cloud'],
  'A message class and its messages, compact',
  () => {
    const ofClass = { object_type: 'MESSAGE_CLASS' } as const;
    const named = { object_name: COMPACT_CLASS };
    const reading = { tool: 'HandlerRead', args: { ...ofClass, ...named } };
    const readOf = (msgno: string) => ({
      tool: 'HandlerRead',
      args: {
        object_type: 'MESSAGE_CLASS_MESSAGE',
        parent_name: COMPACT_CLASS,
        object_name: msgno,
      },
    });
    let nameWasFree = false;
    let classCreated = false;
    let keptCreated = false;

    after(async () => {
      await deleteRecorded();
      if (!nameWasFree) return;
      await expectAbsent(reading);
    });

    it('HandlerCreate, HandlerRead and HandlerUpdate of MESSAGE_CLASS', async () => {
      await expectNameFree(reading);
      nameWasFree = true;
      const created = await liveCall('HandlerWrite', {
        action: 'create',
        object_type: 'MESSAGE_CLASS',
        object_name: COMPACT_CLASS,
        description: 'MCP message class live case',
        package_name: ownPackage(),
        transport_request: request(),
      });
      succeeded('HandlerCreate MESSAGE_CLASS', created);
      classCreated = true;
      recordCreated('HandlerWrite', {
        action: 'delete',
        ...ofClass,
        ...named,
        ...onRequest(),
      });
      const read = await liveCall('HandlerRead', {
        object_type: 'MESSAGE_CLASS',
        part: 'metadata',
        object_name: COMPACT_CLASS,
      });
      succeeded('HandlerRead MESSAGE_CLASS', read);
      assert.ok(read.text.includes('MCP message class live case'));
      const updated = await liveCall('HandlerWrite', {
        action: 'update',
        object_type: 'MESSAGE_CLASS',
        object_name: COMPACT_CLASS,
        description: 'MCP message class changed',
        transport_request: request(),
      });
      succeeded('HandlerUpdate MESSAGE_CLASS', updated);
      const changed = succeeded(
        'HandlerRead after the update',
        await livePrepare('HandlerRead', { ...ofClass, ...named }),
      );
      assert.ok(changed.text.includes('MCP message class changed'));
    });

    it('HandlerCreate, HandlerRead, HandlerUpdate and HandlerDelete of MESSAGE_CLASS_MESSAGE', async () => {
      assert.ok(classCreated, NOT_OURS);
      succeeded(
        'HandlerCreate of the message kept',
        await livePrepare('HandlerWrite', {
          action: 'create',
          object_type: 'MESSAGE_CLASS_MESSAGE',
          parent_name: COMPACT_CLASS,
          object_name: KEPT,
          msgtext: 'MCP message kept',
          ...onRequest(),
        }),
      );
      keptCreated = true;
      const created = await liveCall('HandlerWrite', {
        action: 'create',
        object_type: 'MESSAGE_CLASS_MESSAGE',
        parent_name: COMPACT_CLASS,
        object_name: NUMBER,
        msgtext: 'MCP message &1',
        self_explanatory: true,
        transport_request: request(),
      });
      succeeded('HandlerCreate MESSAGE_CLASS_MESSAGE', created);
      const read = await liveCall('HandlerRead', {
        object_type: 'MESSAGE_CLASS_MESSAGE',
        part: 'metadata',
        parent_name: COMPACT_CLASS,
        object_name: NUMBER,
      });
      succeeded('HandlerRead MESSAGE_CLASS_MESSAGE', read);
      assert.ok(read.text.includes('MCP message &1'));
      const updated = await liveCall('HandlerWrite', {
        action: 'update',
        object_type: 'MESSAGE_CLASS_MESSAGE',
        parent_name: COMPACT_CLASS,
        object_name: NUMBER,
        msgtext: 'MCP message changed &1',
        transport_request: request(),
      });
      succeeded('HandlerUpdate MESSAGE_CLASS_MESSAGE', updated);
      const changed = succeeded(
        'HandlerRead after the update',
        await livePrepare('HandlerRead', readOf(NUMBER).args),
      );
      assert.ok(changed.text.includes('MCP message changed &1'));
      const deleted = await liveCall('HandlerWrite', {
        action: 'delete',
        object_type: 'MESSAGE_CLASS_MESSAGE',
        parent_name: COMPACT_CLASS,
        object_name: NUMBER,
        transport_request: request(),
      });
      succeeded('HandlerDelete MESSAGE_CLASS_MESSAGE', deleted);
      await expectAbsent({
        tool: 'HandlerRead',
        args: {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          parent_name: COMPACT_CLASS,
          object_name: NUMBER,
        },
      });
      const kept = succeeded(
        'HandlerRead of the message kept',
        await livePrepare('HandlerRead', readOf(KEPT).args),
      );
      assert.ok(kept.text.includes('MCP message kept'));
    });

    it('the delete of an absent message and the create of a held one are refused, nothing written', async () => {
      assert.ok(classCreated, NOT_OURS);
      assert.ok(keptCreated, 'message 002 was not created');
      const before = succeeded(
        'HandlerRead of the class before',
        await livePrepare('HandlerRead', reading.args),
      );
      const absent = await livePrepare('HandlerWrite', {
        action: 'delete',
        ...readOf(ABSENT).args,
        ...onRequest(),
      });
      assert.equal(absent.isError, true, absent.text);
      assert.ok(absent.text.includes(`${ABSENT} does not exist`), absent.text);
      const taken = await livePrepare('HandlerWrite', {
        action: 'create',
        ...readOf(KEPT).args,
        msgtext: 'MCP message overwritten',
        ...onRequest(),
      });
      assert.equal(taken.isError, true, taken.text);
      assert.ok(taken.text.includes('already exists'), taken.text);
      const unchanged = succeeded(
        'HandlerRead of the class after',
        await livePrepare('HandlerRead', reading.args),
      );
      assert.equal(unchanged.text, before.text);
      const kept = succeeded(
        'HandlerRead of the message kept',
        await livePrepare('HandlerRead', readOf(KEPT).args),
      );
      assert.ok(kept.text.includes('MCP message kept'));
    });

    withRestriction(
      "with the single message's delete denied",
      {
        deniedActions: [
          parseDeniedEntry(
            'HandlerWrite.delete.MESSAGE_CLASS_MESSAGE',
            'deny-actions',
          ),
        ],
      },
      () => {
        it('HandlerDelete of the class refuses a msgno, the class and its message still there', async () => {
          assert.ok(classCreated, NOT_OURS);
          assert.ok(keptCreated, 'message 002 was not created');
          const refused = await livePrepare('HandlerWrite', {
            action: 'delete',
            ...ofClass,
            ...named,
            msgno: KEPT,
            ...onRequest(),
          });
          assert.equal(refused.isError, true, refused.text);
          assert.ok(
            refused.text.includes('msgno is not an argument of'),
            refused.text,
          );
          succeeded(
            'HandlerRead of the class',
            await livePrepare('HandlerRead', reading.args),
          );
          const kept = succeeded(
            'HandlerRead of the message kept',
            await livePrepare('HandlerRead', readOf(KEPT).args),
          );
          assert.ok(kept.text.includes('MCP message kept'));
        });
      },
    );

    it('HandlerDeletionCheck and HandlerDelete of MESSAGE_CLASS', async () => {
      assert.ok(classCreated, NOT_OURS);
      const checked = await liveCall('HandlerWrite', {
        action: 'delete_check',
        object_type: 'MESSAGE_CLASS',
        object_name: COMPACT_CLASS,
      });
      succeeded('HandlerDeletionCheck MESSAGE_CLASS', checked);
      assert.equal(member(payloadOf(checked), 'deletable'), true);
      const deleted = await liveCall('HandlerWrite', {
        action: 'delete',
        object_type: 'MESSAGE_CLASS',
        object_name: COMPACT_CLASS,
        transport_request: request(),
      });
      succeeded('HandlerDelete MESSAGE_CLASS', deleted);
      await expectAbsent({
        tool: 'HandlerRead',
        args: {
          object_type: 'MESSAGE_CLASS',
          object_name: COMPACT_CLASS,
        },
      });
    });
  },
);
