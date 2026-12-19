/**
 * A transport task and its parent request read live, read only, on both
 * systems: the task `read_transport.task_number` of the test config names
 * (on premise one holding objects, on the cloud one holding none), and its
 * parent request, read from the task's answer. Nothing is created, changed
 * or released.
 *
 * - `GetTransport` given the task's number answers `kind: 'task'`: the
 *   task's own fields (its number, its parent), its objects with their
 *   positions and their count, and the parent's header as `parent_request`
 *   — never the parent's data as the item read.
 * - `GetTransport` given the parent's number answers `kind: 'request'`: the
 *   request, the task among its tasks.
 * - `HandlerGet` with `TRANSPORT` and part `metadata` answers the same two.
 * - `HandlerGet` with `TRANSPORT` and part `action_log` answers the log of a
 *   request and of a task, as `ReadTransportActionLog` does: the configured
 *   request and its first task, else the configured task and its parent.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import {
  loadTestConfig,
  resolveTransportRequest,
} from '../helpers/configHelpers';
import {
  type LiveAnswer,
  liveCall,
  livePrepare,
  liveSuite,
} from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';

/** The configured task's number; the case fails naming the key when absent. */
function configuredTask(): string {
  const task = loadTestConfig().read_transport?.task_number?.trim() ?? '';
  if (task === '' || task === 'TASK') {
    throw new Error(
      'read_transport.task_number is not set in the test config: give a transport task of the system',
    );
  }
  return task;
}

/** A task read: the task itself, its objects counted; answers its parent. */
function readTask(answer: LiveAnswer, task: string): string {
  const payload = payloadOf(answer);
  assert.equal(member(payload, 'kind'), 'task');
  assert.equal(member(payload, 'transport'), undefined);
  const own = member(payload, 'task');
  assert.equal(member(own, 'number'), task);
  const parent = member(own, 'parent');
  assert.equal(typeof parent, 'string');
  assert.notEqual(parent, '');
  assert.notEqual(parent, task);
  assert.equal(member(member(payload, 'parent_request'), 'number'), parent);
  const objects = member(payload, 'objects');
  assert.ok(Array.isArray(objects));
  assert.equal(member(payload, 'object_count'), objects.length);
  for (const object of objects) {
    assert.equal(typeof member(object, 'name'), 'string');
    assert.equal(typeof member(object, 'type'), 'string');
    assert.equal(typeof member(object, 'position'), 'string');
  }
  return String(parent);
}

/** A request read: the request itself, `task` among its tasks. */
function readRequest(answer: LiveAnswer, request: string, task: string): void {
  const payload = payloadOf(answer);
  assert.equal(member(payload, 'kind'), 'request');
  assert.equal(member(member(payload, 'transport'), 'number'), request);
  const tasks = member(payload, 'tasks');
  assert.ok(Array.isArray(tasks));
  assert.ok(
    tasks.some((each) => member(each, 'number') === task),
    `${request} does not list ${task} among its tasks`,
  );
}

/** A request and a task of it, read only: the configured request's, else the configured task's. */
async function requestAndTask(): Promise<{ request: string; task: string }> {
  const request = resolveTransportRequest();
  if (request === undefined) {
    const task = configuredTask();
    const read = await livePrepare('GetTransport', { transport_number: task });
    return {
      request: readTask(succeeded('GetTransport of the task', read), task),
      task,
    };
  }
  const read = succeeded(
    'GetTransport of the configured request',
    await livePrepare('GetTransport', { transport_number: request }),
  );
  const tasks = member(payloadOf(read), 'tasks');
  const task = member(Array.isArray(tasks) ? tasks[0] : undefined, 'number');
  if (typeof task !== 'string') {
    throw new Error('the configured request holds no task');
  }
  return { request, task };
}

/** The log answered: the item asked, its events counted, each with its text. */
function readLog(answer: LiveAnswer, number: string): number {
  const payload = payloadOf(answer);
  assert.equal(member(payload, 'transport_number'), number);
  const entries = member(payload, 'entries');
  assert.ok(Array.isArray(entries), answer.text);
  assert.equal(member(payload, 'count'), entries.length);
  for (const entry of entries) {
    assert.ok(typeof entry === 'string' && entry.trim() !== '', answer.text);
  }
  return entries.length;
}

liveSuite(
  ['onprem', 'cloud'],
  'Transport request and task read (read only)',
  () => {
    it('GetTransport reads a task and its parent request, each as itself', async () => {
      const task = configuredTask();
      const taskRead = await liveCall('GetTransport', {
        transport_number: task,
      });
      const parent = readTask(
        succeeded(`GetTransport ${task}`, taskRead),
        task,
      );
      const requestRead = await liveCall('GetTransport', {
        transport_number: parent,
      });
      readRequest(
        succeeded(`GetTransport ${parent}`, requestRead),
        parent,
        task,
      );
    });

    it('HandlerGet TRANSPORT part action_log reads the log of a request and of a task', async () => {
      const { request, task } = await requestAndTask();
      const requestLog = await liveCall('HandlerGet', {
        object_type: 'TRANSPORT',
        part: 'action_log',
        transport_number: request,
        // The entries read below: the JSON of detail medium.
        detail: 'medium',
      });
      // A request's log holds at least its creation.
      const events = readLog(
        succeeded('HandlerGet TRANSPORT action_log of a request', requestLog),
        request,
      );
      assert.ok(events > 0, requestLog.text);
      const taskLog = await liveCall('HandlerGet', {
        object_type: 'TRANSPORT',
        part: 'action_log',
        transport_number: task,
        detail: 'medium',
      });
      readLog(
        succeeded('HandlerGet TRANSPORT action_log of a task', taskLog),
        task,
      );
      for (const detail of ['terse', 'medium']) {
        const compact = await livePrepare('HandlerGet', {
          object_type: 'TRANSPORT',
          part: 'action_log',
          transport_number: request,
          detail,
        });
        const full = await livePrepare('ReadTransportActionLog', {
          transport_number: request,
          detail,
        });
        assert.equal(compact.text, full.text);
      }
    });

    it('HandlerGet TRANSPORT part metadata reads a task and its parent request, each as itself', async () => {
      const task = configuredTask();
      const taskRead = await liveCall('HandlerGet', {
        object_type: 'TRANSPORT',
        part: 'metadata',
        transport_number: task,
      });
      const parent = readTask(
        succeeded(`HandlerGet TRANSPORT metadata ${task}`, taskRead),
        task,
      );
      const requestRead = await liveCall('HandlerGet', {
        object_type: 'TRANSPORT',
        part: 'metadata',
        transport_number: parent,
      });
      readRequest(
        succeeded(`HandlerGet TRANSPORT metadata ${parent}`, requestRead),
        parent,
        task,
      );
    });
  },
);
