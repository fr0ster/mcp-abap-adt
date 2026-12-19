/**
 * A message class and its messages, live, on both systems: the case creates
 * a message class of its own in the package the coverage suites create in
 * (`ownPackage`), its name read free first and recorded for cleanup before
 * its create; it reads it, changes its description, creates a message,
 * reads it, changes its text, deletes it and reads it absent, then deletes
 * the class and reads it absent. The cleanup deletes whatever is still
 * there (a record whose object is gone goes) and reads the class absent.
 *
 * Then the same on compact, with a class of its own: `HandlerCreate`,
 * `HandlerGet`, `HandlerUpdate`, `HandlerDeletionCheck` and `HandlerDelete`
 * of `MESSAGE_CLASS` and `MESSAGE_CLASS_MESSAGE`.
 * Its calls are `livePrepare`'s: compact's keys of these types are in
 * `coverage-debt.json` until each has its pin beside this case.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, it } from 'node:test';
import {
  deleteRecorded,
  expectAbsent,
  expectNameFree,
  liveCall,
  livePrepare,
  liveSuite,
  recordCreated,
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

liveSuite(['onprem', 'cloud'], 'A message class and its messages', () => {
  after(async () => {
    await deleteRecorded();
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
    recordCreated('DeleteMessageClass', {
      message_class_name: CLASS,
      ...onRequest(),
    });
    const created = await liveCall('CreateMessageClass', {
      message_class_name: CLASS,
      description: 'MCP message class live case',
      package_name: ownPackage(),
      transport_request: request(),
    });
    succeeded('CreateMessageClass', created);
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
    const named = { message_class_name: COMPACT_CLASS };
    const reading = { tool: 'HandlerGet', args: { ...ofClass, ...named } };

    after(async () => {
      await deleteRecorded();
      await expectAbsent(reading);
    });

    it('HandlerCreate, HandlerGet and HandlerUpdate of MESSAGE_CLASS', async () => {
      await expectNameFree(reading);
      recordCreated('HandlerDelete', { ...ofClass, ...named, ...onRequest() });
      succeeded(
        'HandlerCreate MESSAGE_CLASS',
        await livePrepare('HandlerCreate', {
          object_type: 'MESSAGE_CLASS',
          message_class_name: COMPACT_CLASS,
          description: 'MCP message class live case',
          package_name: ownPackage(),
          transport_request: request(),
        }),
      );
      const read = succeeded(
        'HandlerGet MESSAGE_CLASS',
        await livePrepare('HandlerGet', {
          object_type: 'MESSAGE_CLASS',
          part: 'metadata',
          message_class_name: COMPACT_CLASS,
        }),
      );
      assert.ok(read.text.includes('MCP message class live case'));
      succeeded(
        'HandlerUpdate MESSAGE_CLASS',
        await livePrepare('HandlerUpdate', {
          object_type: 'MESSAGE_CLASS',
          message_class_name: COMPACT_CLASS,
          description: 'MCP message class changed',
          transport_request: request(),
        }),
      );
      const changed = succeeded(
        'HandlerGet after the update',
        await livePrepare('HandlerGet', { ...ofClass, ...named }),
      );
      assert.ok(changed.text.includes('MCP message class changed'));
    });

    it('HandlerCreate, HandlerGet, HandlerUpdate and HandlerDelete of MESSAGE_CLASS_MESSAGE', async () => {
      const readOf = (msgno: string) => ({
        tool: 'HandlerGet',
        args: { object_type: 'MESSAGE_CLASS_MESSAGE', ...named, msgno },
      });
      succeeded(
        'HandlerCreate of the message kept',
        await livePrepare('HandlerCreate', {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          ...named,
          msgno: KEPT,
          msgtext: 'MCP message kept',
          ...onRequest(),
        }),
      );
      succeeded(
        'HandlerCreate MESSAGE_CLASS_MESSAGE',
        await livePrepare('HandlerCreate', {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          message_class_name: COMPACT_CLASS,
          msgno: NUMBER,
          msgtext: 'MCP message &1',
          self_explanatory: true,
          transport_request: request(),
        }),
      );
      const read = succeeded(
        'HandlerGet MESSAGE_CLASS_MESSAGE',
        await livePrepare('HandlerGet', {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          part: 'metadata',
          message_class_name: COMPACT_CLASS,
          msgno: NUMBER,
        }),
      );
      assert.ok(read.text.includes('MCP message &1'));
      succeeded(
        'HandlerUpdate MESSAGE_CLASS_MESSAGE',
        await livePrepare('HandlerUpdate', {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          message_class_name: COMPACT_CLASS,
          msgno: NUMBER,
          msgtext: 'MCP message changed &1',
          transport_request: request(),
        }),
      );
      const changed = succeeded(
        'HandlerGet after the update',
        await livePrepare('HandlerGet', readOf(NUMBER).args),
      );
      assert.ok(changed.text.includes('MCP message changed &1'));
      succeeded(
        'HandlerDelete MESSAGE_CLASS_MESSAGE',
        await livePrepare('HandlerDelete', {
          object_type: 'MESSAGE_CLASS_MESSAGE',
          message_class_name: COMPACT_CLASS,
          msgno: NUMBER,
          transport_request: request(),
        }),
      );
      await expectAbsent(readOf(NUMBER));
      const kept = succeeded(
        'HandlerGet of the message kept',
        await livePrepare('HandlerGet', readOf(KEPT).args),
      );
      assert.ok(kept.text.includes('MCP message kept'));
    });

    it('HandlerDeletionCheck and HandlerDelete of MESSAGE_CLASS', async () => {
      const checked = succeeded(
        'HandlerDeletionCheck MESSAGE_CLASS',
        await livePrepare('HandlerDeletionCheck', {
          object_type: 'MESSAGE_CLASS',
          object_name: COMPACT_CLASS,
        }),
      );
      assert.equal(member(payloadOf(checked), 'deletable'), true);
      succeeded(
        'HandlerDelete MESSAGE_CLASS',
        await livePrepare('HandlerDelete', {
          object_type: 'MESSAGE_CLASS',
          message_class_name: COMPACT_CLASS,
          transport_request: request(),
        }),
      );
      await expectAbsent(reading);
    });
  },
);
