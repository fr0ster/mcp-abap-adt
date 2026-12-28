/**
 * The compact transport tools, live, on requests and objects of the test's
 * own. Each request is created by HandlerTransport `create_request` with a unique
 * description (`prepareRequestCreate`), recorded at once
 * (`reconcileRequestCreate`), read back with the one task SAP created with
 * it, which the tool types S (SAP creates it Unclassified, and an
 * Unclassified task refuses edits). Its target is the configured request's
 * (read only), none where none is configured: a move between requests of
 * different targets is refused (measured, `TransportObjectToolsCrud.test.ts`).
 *
 * - **Both systems:** HandlerTransport `create_request` creates a request,
 *   ListTransports lists the session user's modifiable requests by SAP's
 *   query (no saved search configuration), the request just created among
 *   them, and HandlerTransport `sort_and_compress` sorts and compresses the
 *   new request's task. On
 *   premise the task holds an own interface's entry (the package has a
 *   transport layer, so SAP records it there), still held once after. The
 *   cloud trial has only ZLOCAL packages and SAP records no local object on
 *   a request, so its task is empty and SAP's acceptance is asserted.
 * - **On premise only:** HandlerTransport `move_objects` moves an own
 *   interface's entry between the tasks of two own requests (SAP refuses a
 *   move between two tasks of one request, TR 717), both tasks read again.
 *   The cloud side is a reason row of the ledger (`CLOUD_MOVE_REASON`).
 *
 * - **Both systems:** HandlerTransport `create_task` creates tasks of
 *   type S and R under an own request, for that request's owner.
 * - **On premise only:** HandlerTransport takes an own interface's
 *   entry off its task, is refused on an Unclassified task, and puts it
 *   back; the task is read again after each, and its action log after all.
 *   A removal that names one interface at another's position is accepted
 *   and removes neither; an entry keeps its position when one before it
 *   goes. A move that names one interface at another's position moves the
 *   one named.
 *
 * - **`HandlerSearch` `transports`, both systems, read only:** the session
 *   user's modifiable requests, through the server's dispatch
 *   (`throughServer`), with `background: false` in the call and with
 *   `background: true` as a run read once with `HandlerScript` `run_get`.
 *
 * No request is ever released. Each suite's cleanup (`deleteRecordedRequests`)
 * deletes its interface (read absent), takes its entries off the test's
 * requests, and deletes the tasks and requests, each read absent; the
 * configured request and every other user's are not touched.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, afterEach, describe, it } from 'node:test';
import {
  configuredSystemKind,
  resolvePackageName,
  resolveTransportRequest,
} from '../helpers/configHelpers';
import {
  deleteRecordedRequests,
  expectAbsent,
  expectNameFree,
  type LiveAnswer,
  leftovers,
  liveCall,
  livePrepare,
  liveSuite,
  prepareRequestCreate,
  prepareTaskCreate,
  type RequestCreatePlan,
  reconcileRequestCreate,
  reconcileTaskCreate,
  recordCreated,
  recordCreatedRequest,
  throughServer,
} from '../helpers/live';
import { member, payloadOf, succeeded } from './ownObjects';
import { finishedRun, startedRun } from './systemRuns';

const SUFFIX = randomBytes(2).toString('hex').toUpperCase();
/** The interface the sort case's task holds (on premise). */
const SORTED = `ZIF_MCP_TS${SUFFIX}`;
/** The interface whose entry is moved (on premise). */
const MOVED = `ZIF_MCP_TM${SUFFIX}`;

/** The interface whose entry is removed and added (on premise). */
const ENTERED = `ZIF_MCP_TO${SUFFIX}`;
/** The interface beside it, for a removal at a position that is another entry's (on premise). */
const SHIFTED = `ZIF_MCP_TP${SUFFIX}`;

/** Why the move has no live case on the cloud system (the ledger's reason row). */
const CLOUD_MOVE_REASON =
  "the cloud trial has only ZLOCAL packages; SAP records no local object on a request (TRINT_APPEND_TO_COMM_ARRAYS: 'Local object is edited without a request')";

/** The packages a run may create in: transportable on premise, ZLOCAL on the cloud. */
const ACCEPTED: Readonly<Record<'onprem' | 'cloud', string>> = {
  onprem: 'ZAC_TEST_PKG',
  cloud: 'ZADT_BLD_PKG03',
};

/** The configured package, checked to be the transportable one of the system. */
function transportablePackage(): string {
  const kind = configuredSystemKind();
  if (kind !== 'onprem' && kind !== 'cloud') {
    throw new Error('the test config states no system kind');
  }
  const accepted = ACCEPTED[kind];
  if (resolvePackageName().toUpperCase() !== accepted) {
    throw new Error(`the package is not ${accepted}: nothing is created`);
  }
  return accepted;
}

/**
 * The attributes of every `tm:task` element in GetTransport's full answer
 * (SAP's document as JSON: each element's attributes under `@`).
 */
function taskAttributesIn(node: unknown): unknown[] {
  const found: unknown[] = [];
  const pending: unknown[] = [node];
  while (pending.length > 0) {
    const each = pending.pop();
    if (Array.isArray(each)) {
      pending.push(...each);
      continue;
    }
    if (typeof each !== 'object' || each === null) continue;
    for (const [key, value] of Object.entries(each)) {
      if (key === 'tm:task') {
        for (const task of Array.isArray(value) ? value : [value]) {
          found.push(member(task, '@'));
        }
      }
      pending.push(value);
    }
  }
  return found;
}

/** A request's tasks, by number, as GetTransport answers them. */
async function tasksOf(request: string): Promise<string[]> {
  const read = succeeded(
    `GetTransport ${request}`,
    await livePrepare('GetTransport', { transport_number: request }),
  );
  const tasks = member(payloadOf(read), 'tasks');
  return Array.isArray(tasks)
    ? tasks
        .map((task) => member(task, 'number'))
        .filter((number): number is string => typeof number === 'string')
    : [];
}

/** An object's entries on a task: their type and position. */
async function entriesOn(
  task: string,
  name: string,
): Promise<Array<{ type: string; position: string; pgmid: string }>> {
  const read = succeeded(
    `ReadTransportObjects ${task}`,
    await livePrepare('ReadTransportObjects', {
      transport_number: task,
      detail: 'medium',
    }),
  );
  const objects = member(payloadOf(read), 'objects');
  return (Array.isArray(objects) ? objects : []).flatMap((object) => {
    const type = member(object, 'type');
    const position = member(object, 'position');
    const pgmid = member(object, 'pgmid');
    return member(object, 'name') === name && typeof type === 'string'
      ? [
          {
            type,
            position: typeof position === 'string' ? position : '',
            pgmid: typeof pgmid === 'string' ? pgmid : '',
          },
        ]
      : [];
  });
}

/**
 * The configured request's target, as `target_system` takes it: SAP keeps a
 * transport layer's target as `/<name>/`. A read only; none when no request
 * is configured.
 */
async function configuredTarget(): Promise<string> {
  const configured = resolveTransportRequest();
  if (configured === undefined) return '';
  const read = succeeded(
    'GetTransport of the configured request',
    await livePrepare('GetTransport', { transport_number: configured }),
  );
  const kept = member(member(payloadOf(read), 'transport'), 'target_system');
  const target = typeof kept === 'string' ? kept.trim() : '';
  return target.length > 2 && target.startsWith('/') && target.endsWith('/')
    ? target.slice(1, -1)
    : target;
}

/** A request of the test's own and its one task. */
interface OwnRequest {
  readonly request: string;
  readonly task: string;
}

/** HandlerTransport `create_request`'s arguments for a request of the test's own. */
const createArgs = (description: string, target: string) => ({
  action: 'create_request',
  description,
  transport_type: 'workbench',
  ...(target === '' ? {} : { target_system: target }),
});

/**
 * After HandlerTransport `create_request`: the request recorded at once
 * (`reconcileRequestCreate`), read back with its description and its one
 * task, typed S. The task is recorded after its request: it is deleted
 * first.
 */
async function ownRequest(
  plan: RequestCreatePlan,
  created: LiveAnswer,
): Promise<OwnRequest> {
  await reconcileRequestCreate(plan, created);
  // The terse answer states the numbers, and a task_type_error only when
  // the task could not be typed as asked (S, Development/Correction).
  const answered = payloadOf(created);
  assert.equal(
    typeof member(answered, 'transport_number'),
    'string',
    created.text,
  );
  assert.notEqual(member(answered, 'transport_number'), '', created.text);
  assert.equal(member(answered, 'task_type_error'), undefined, created.text);
  const request = member(answered, 'transport_number');
  if (typeof request !== 'string') throw new Error('no request number');
  const read = succeeded(
    `GetTransport ${request}`,
    await livePrepare('GetTransport', { transport_number: request }),
  );
  assert.equal(
    member(member(payloadOf(read), 'transport'), 'description'),
    plan.description,
    read.text,
  );
  const tasks = await tasksOf(request);
  assert.equal(tasks.length, 1, `${request} holds ${tasks.length} tasks`);
  const [task] = tasks;
  if (task === undefined) throw new Error(`${request} holds no task`);
  assert.equal(member(answered, 'task_number'), task);
  recordCreatedRequest(task);
  return { request, task };
}

/**
 * Creates an interface of the test's own on `request` (its name read free
 * first, its delete recorded before the create): on premise the package has
 * a transport layer, so SAP records its one entry on the request's task.
 * Answers the delete's arguments, whose request follows the entry.
 */
async function ownInterface(
  name: string,
  request: string,
): Promise<{ interface_name: string; transport_request: string }> {
  await expectNameFree({
    tool: 'GetInterface',
    args: { interface_name: name },
  });
  const deleteArgs = { interface_name: name, transport_request: request };
  recordCreated('DeleteInterface', deleteArgs);
  succeeded(
    'CreateInterface',
    await livePrepare('CreateInterface', {
      interface_name: name,
      package_name: transportablePackage(),
      description: 'MCP compact transport live case',
      transport_request: request,
    }),
  );
  succeeded(
    'UpdateInterface',
    await livePrepare('UpdateInterface', {
      interface_name: name,
      source_code: `INTERFACE ${name.toLowerCase()} PUBLIC.\nENDINTERFACE.`,
      transport_request: request,
    }),
  );
  return deleteArgs;
}

/** The cleanup: the objects, their entries, the tasks and requests, each read absent. */
async function cleanUp(names: readonly string[]): Promise<void> {
  await deleteRecordedRequests();
  for (const name of names) {
    await expectAbsent({
      tool: 'GetInterface',
      args: { interface_name: name },
    });
  }
}

/**
 * A suite's cleanup after each of its cases, whatever became of it: the
 * objects, entries, tasks and requests it made. One that fails names all
 * that is left, so that it can be removed by hand.
 */
async function cleanUpNaming(names: readonly string[]): Promise<void> {
  try {
    await cleanUp(names);
  } catch (thrown) {
    throw new Error(
      [
        `cleanup failed: ${thrown instanceof Error ? thrown.message : String(thrown)}`,
        `left behind: ${leftovers().join('; ') || 'nothing recorded'}`,
        `the case's objects: ${names.join(', ') || 'none'}`,
      ].join('\n'),
      { cause: thrown },
    );
  }
}

/** A request's owner, the session user, as GetTransport answers it. */
async function ownerOf(request: string): Promise<string> {
  const read = succeeded(
    'GetTransport of the own request',
    await livePrepare('GetTransport', { transport_number: request }),
  );
  const owner = member(member(payloadOf(read), 'transport'), 'owner');
  if (typeof owner !== 'string' || owner === '') {
    throw new Error('the own request names no owner');
  }
  return owner;
}

/** The lines of a request's or task's action log (an answer of detail medium). */
function logLines(answer: LiveAnswer): string[] {
  const read = succeeded('HandlerRead TRANSPORT action_log', answer);
  const entries = member(payloadOf(read), 'entries');
  return Array.isArray(entries) ? entries.map(String) : [];
}

liveSuite(['onprem', 'cloud'], 'Compact transport task create', () => {
  afterEach(() => cleanUpNaming([]));

  it('HandlerTransport create_task creates tasks of the type asked under an own request', async () => {
    const plan = await prepareRequestCreate();
    const { request } = await ownRequest(
      plan,
      await livePrepare(
        'HandlerTransport',
        createArgs(plan.description, await configuredTarget()),
      ),
    );
    const owner = await ownerOf(request);

    const first = await prepareTaskCreate(request);
    const standard = await liveCall('HandlerTransport', {
      action: 'create_task',
      transport_number: request,
      target_user: owner,
    });
    await reconcileTaskCreate(first, standard);
    const second = await prepareTaskCreate(request);
    const repair = await liveCall('HandlerTransport', {
      action: 'create_task',
      transport_number: request,
      target_user: owner.toLowerCase(),
      task_type: 'R',
    });
    await reconcileTaskCreate(second, repair);

    const read = succeeded(
      'GetTransport of the own request',
      await livePrepare('GetTransport', {
        transport_number: request,
        detail: 'full',
      }),
    );
    const tasks = taskAttributesIn(payloadOf(read));
    for (const [answer, letter, type] of [
      [standard, 'S', 'Development/Correction'],
      [repair, 'R', 'Repair'],
    ] as const) {
      const created = payloadOf(answer);
      assert.equal(member(created, 'task_type'), letter, answer.text);
      assert.equal(member(created, 'task_type_error'), undefined);
      const number = member(created, 'task_number');
      const held = tasks.find((task) => member(task, 'tm:number') === number);
      assert.equal(member(held, 'tm:owner'), owner, read.text);
      assert.equal(member(held, 'tm:type'), type, read.text);
    }
  });
});

liveSuite(
  ['onprem'],
  `Compact transport object (cloud: ${CLOUD_MOVE_REASON})`,
  () => {
    afterEach(() => cleanUpNaming([ENTERED, SHIFTED]));

    it('HandlerTransport takes the entry of an own interface off its task and puts it back', async () => {
      const plan = await prepareRequestCreate();
      const { request, task } = await ownRequest(
        plan,
        await livePrepare(
          'HandlerTransport',
          createArgs(plan.description, await configuredTarget()),
        ),
      );
      await ownInterface(ENTERED, request);
      const [entry] = await entriesOn(task, ENTERED);
      if (entry === undefined || entry.position === '') {
        throw new Error(`${task} holds no entry of ${ENTERED} to remove`);
      }

      const removed = await liveCall('HandlerTransport', {
        action: 'remove_object',
        transport_number: task,
        object_name: ENTERED,
        object_type: 'INTF',
        position: entry.position,
      });
      const removal = payloadOf(
        succeeded('HandlerTransport remove_object', removed),
      );
      assert.equal(member(removal, 'accepted'), true, removed.text);
      assert.equal((await entriesOn(task, ENTERED)).length, 0);

      // An Unclassified task takes no object: SAP refuses, and the entry
      // is on neither task.
      const taskPlan = await prepareTaskCreate(request);
      const unclassified = await livePrepare('HandlerTransport', {
        action: 'create_task',
        transport_number: request,
        target_user: await ownerOf(request),
        task_type: 'X',
      });
      await reconcileTaskCreate(taskPlan, unclassified);
      const untyped = member(payloadOf(unclassified), 'task_number');
      if (typeof untyped !== 'string') throw new Error('no task number');
      const refused = await livePrepare('HandlerTransport', {
        action: 'add_object',
        transport_number: untyped,
        object_name: ENTERED,
        object_type: entry.type,
      });
      assert.equal(refused.isError, true, refused.text);
      assert.equal((await entriesOn(untyped, ENTERED)).length, 0);
      assert.equal((await entriesOn(task, ENTERED)).length, 0);

      const added = await liveCall('HandlerTransport', {
        action: 'add_object',
        transport_number: task,
        object_name: ENTERED,
        object_type: 'INTF',
      });
      const addition = payloadOf(
        succeeded('HandlerTransport add_object', added),
      );
      assert.equal(member(addition, 'accepted'), true, added.text);
      assert.equal((await entriesOn(task, ENTERED)).length, 1);

      // The log confirms the removal, as its answer says it does. SAP writes
      // no line for the addition (measured on premise, 2026-12-19): the
      // task's objects, read above, confirm that.
      const log = await livePrepare('HandlerRead', {
        object_type: 'TRANSPORT',
        part: 'action_log',
        object_name: task,
        detail: 'medium',
      });
      const named = logLines(log).filter((line) => line.includes(ENTERED));
      assert.equal(named.length, 1, log.text);
      assert.ok(named[0]?.includes('deleted following object'), log.text);
      const requestLog = await livePrepare('HandlerRead', {
        object_type: 'TRANSPORT',
        part: 'action_log',
        object_name: request,
        detail: 'medium',
      });
      assert.ok(logLines(requestLog).length > 0, requestLog.text);
    });

    it('a removal that names one entry at the position of another removes neither', async (t) => {
      const plan = await prepareRequestCreate();
      const { request, task } = await ownRequest(
        plan,
        await livePrepare(
          'HandlerTransport',
          createArgs(plan.description, await configuredTarget()),
        ),
      );
      await ownInterface(ENTERED, request);
      await ownInterface(SHIFTED, request);
      const [first] = await entriesOn(task, ENTERED);
      const [second] = await entriesOn(task, SHIFTED);
      if (first === undefined || second === undefined) {
        throw new Error(`${task} does not hold both entries`);
      }
      assert.notEqual(first.position, second.position);

      // The second interface, at the position the first one holds.
      const removed = await liveCall('HandlerTransport', {
        action: 'remove_object',
        transport_number: task,
        object_name: SHIFTED,
        object_type: 'INTF',
        position: first.position,
      });
      const left = {
        at: await entriesOn(task, ENTERED),
        named: await entriesOn(task, SHIFTED),
      };
      const happened = [
        removed.isError === true ? 'refused' : 'accepted',
        left.named.length === 0
          ? 'the entry named is gone'
          : 'the entry named stays',
        left.at.length === 0
          ? 'the entry at the position is gone'
          : 'the entry at the position stays',
      ].join('; ');
      const shown = JSON.stringify({
        happened,
        before: { at: first, named: second },
        left,
        answer: removed.text,
      });
      t.diagnostic(shown);
      // SAP takes the call and removes neither (measured 2026-12-19).
      assert.equal(removed.isError === true, false, shown);
      assert.equal(left.at.length, 1, shown);
      assert.equal(left.named.length, 1, shown);

      // The first entry goes, named at its own position; then the second is
      // named at the position read while both were there.
      succeeded(
        'HandlerTransport remove_object',
        await livePrepare('HandlerTransport', {
          action: 'remove_object',
          transport_number: task,
          object_name: ENTERED,
          object_type: 'INTF',
          position: first.position,
        }),
      );
      assert.equal((await entriesOn(task, ENTERED)).length, 0);
      const behind = await entriesOn(task, SHIFTED);
      const late = await livePrepare('HandlerTransport', {
        action: 'remove_object',
        transport_number: task,
        object_name: SHIFTED,
        object_type: 'INTF',
        position: second.position,
      });
      // It kept its position, so the one read before still removes it.
      assert.deepEqual(behind, [second]);
      succeeded('HandlerTransport remove_object', late);
      assert.equal((await entriesOn(task, SHIFTED)).length, 0);
    });

    it('a move that names one entry at the position of another moves the one named', async (t) => {
      const target = await configuredTarget();
      const requests: OwnRequest[] = [];
      for (let count = 0; count < 2; count += 1) {
        const plan = await prepareRequestCreate();
        requests.push(
          await ownRequest(
            plan,
            await livePrepare(
              'HandlerTransport',
              createArgs(plan.description, target),
            ),
          ),
        );
      }
      const [source, destination] = requests;
      if (source === undefined || destination === undefined) {
        throw new Error('two own requests are needed');
      }
      const atArgs = await ownInterface(ENTERED, source.request);
      const namedArgs = await ownInterface(SHIFTED, source.request);
      const [first] = await entriesOn(source.task, ENTERED);
      const [second] = await entriesOn(source.task, SHIFTED);
      if (first === undefined || second === undefined) {
        throw new Error(`${source.task} does not hold both entries`);
      }
      assert.notEqual(first.position, second.position);

      // The second interface, at the position the first one holds.
      const moved = await liveCall('HandlerTransport', {
        action: 'move_objects',
        transport_number: source.task,
        target_number: destination.task,
        objects: [
          {
            object_name: SHIFTED,
            object_type: 'INTF',
            position: first.position,
          },
        ],
      });
      const onDestination = {
        at: await entriesOn(destination.task, ENTERED),
        named: await entriesOn(destination.task, SHIFTED),
      };
      // Each interface's delete follows its entry.
      if (onDestination.at.length > 0) {
        atArgs.transport_request = destination.request;
      }
      if (onDestination.named.length > 0) {
        namedArgs.transport_request = destination.request;
      }
      const shown = JSON.stringify({
        before: { at: first, named: second },
        onSource: {
          at: await entriesOn(source.task, ENTERED),
          named: await entriesOn(source.task, SHIFTED),
        },
        onDestination,
        isError: moved.isError === true,
        answer: moved.text,
      });
      t.diagnostic(shown);
      // The move goes by the name (measured 2026-12-19).
      assert.equal(onDestination.at.length, 0, shown);
      assert.equal(onDestination.named.length, 1, shown);
    });
  },
);

liveSuite(['onprem', 'cloud'], 'Compact transports', () => {
  const own: OwnRequest[] = [];
  after(async () => {
    await cleanUp(configuredSystemKind() === 'onprem' ? [SORTED] : []);
  });

  it('HandlerTransport `create_request` creates a request of the test own and types its task', async () => {
    transportablePackage();
    const plan = await prepareRequestCreate();
    const target = await configuredTarget();
    // An empty target_system is LOCAL, as an absent one.
    const created = await liveCall('HandlerTransport', {
      action: 'create_request',
      description: plan.description,
      transport_type: 'workbench',
      target_system: target,
    });
    own.push(await ownRequest(plan, created));
  });

  it("ListTransports lists the session user's modifiable requests, the one just created among them", async () => {
    const answered = await liveCall('ListTransports', { detail: 'medium' });
    const listed = payloadOf(succeeded('ListTransports', answered));
    assert.equal(member(listed, 'success'), true);
    const transports = member(listed, 'transports');
    if (!Array.isArray(transports)) throw new Error('no transports list');
    assert.equal(member(listed, 'count'), transports.length);
    const numbers = transports.map((transport) => member(transport, 'number'));
    for (const created of own) {
      assert.ok(
        numbers.includes(created.request),
        `the request ${created.request} created by this suite is not listed`,
      );
    }
    for (const transport of transports) {
      const number = member(transport, 'number');
      assert.equal(typeof number, 'string');
      // Modifiable only (the default): D or L, or a status SAP left unstated.
      const status = member(transport, 'status');
      assert.ok(
        status === undefined || ['', 'D', 'L'].includes(String(status)),
        `${String(number)} has status ${String(status)}`,
      );
    }
  });

  it('HandlerTransport `sort_and_compress` sorts and compresses the task of the test own', async () => {
    const [mine] = own;
    if (mine === undefined) throw new Error('no request was created');
    // On premise the task holds an own interface's entry; the cloud system
    // records no object on a request (only ZLOCAL packages), so there the
    // task is empty, and SAP's acceptance on it is what is asserted.
    if (configuredSystemKind() === 'onprem') {
      await ownInterface(SORTED, mine.request);
      assert.equal((await entriesOn(mine.task, SORTED)).length, 1);
    }
    const sorted = await liveCall('HandlerTransport', {
      action: 'sort_and_compress',
      transport_number: mine.task,
    });
    assert.equal(
      member(
        payloadOf(succeeded('HandlerTransport sort_and_compress', sorted)),
        'accepted',
      ),
      true,
      sorted.text,
    );
    if (configuredSystemKind() === 'onprem') {
      assert.equal((await entriesOn(mine.task, SORTED)).length, 1);
    }
  });
});

liveSuite(['onprem'], 'Compact transport create with a typed task', () => {
  after(async () => {
    await cleanUp([]);
  });

  it('HandlerTransport create_request gives the task SAP creates with the request the type task_type asks (R)', async () => {
    transportablePackage();
    const plan = await prepareRequestCreate();
    const target = await configuredTarget();
    // An empty target_system is LOCAL, as an absent one.
    const created = await livePrepare('HandlerTransport', {
      action: 'create_request',
      description: plan.description,
      transport_type: 'workbench',
      target_system: target,
      task_type: 'R',
      // The task type read below: the JSON of detail medium.
      detail: 'medium',
    });
    await reconcileRequestCreate(plan, created);
    const answered = payloadOf(created);
    assert.equal(member(answered, 'task_type'), 'R', created.text);
    const request = member(answered, 'transport_number');
    if (typeof request !== 'string') throw new Error('no request number');
    const task = member(answered, 'task_number');
    if (typeof task !== 'string') throw new Error('no task number');
    recordCreatedRequest(task);
    // Read back: the request's one task, of type R — SAP writes it Repair
    // (measured on premise). The terse task rows carry no type, so the
    // request is read at full: SAP's document, each task's attributes.
    const read = succeeded(
      `GetTransport ${request}`,
      await livePrepare('GetTransport', {
        transport_number: request,
        detail: 'full',
      }),
    );
    assert.deepEqual(
      taskAttributesIn(payloadOf(read)).map((attributes) => [
        member(attributes, 'tm:number'),
        member(attributes, 'tm:type'),
      ]),
      [[task, 'Repair']],
      read.text,
    );
  });
});

liveSuite(
  ['onprem'],
  `Compact transport move (cloud: ${CLOUD_MOVE_REASON})`,
  () => {
    after(async () => {
      await cleanUp([MOVED]);
    });

    it('HandlerTransport `move_objects` moves the entry of an own interface to the task of another own request', async () => {
      // Two requests: SAP refuses a move between two tasks of one request (TR 717).
      const target = await configuredTarget();
      const sourcePlan = await prepareRequestCreate();
      const source = await ownRequest(
        sourcePlan,
        await livePrepare(
          'HandlerTransport',
          createArgs(sourcePlan.description, target),
        ),
      );
      const destinationPlan = await prepareRequestCreate();
      const destination = await ownRequest(
        destinationPlan,
        await livePrepare(
          'HandlerTransport',
          createArgs(destinationPlan.description, target),
        ),
      );
      const deleteArgs = await ownInterface(MOVED, source.request);
      const held = await entriesOn(source.task, MOVED);
      assert.equal(held.length, 1, `the interface has ${held.length} entries`);
      const [entry] = held;
      if (entry === undefined || entry.position === '') {
        throw new Error('the entry has no position');
      }
      const moved = await liveCall('HandlerTransport', {
        action: 'move_objects',
        transport_number: source.task,
        target_number: destination.task,
        objects: [
          {
            object_name: MOVED,
            object_type: entry.type,
            position: entry.position,
            ...(entry.pgmid === '' ? {} : { pgmid: entry.pgmid }),
          },
        ],
      });
      // The entry is where the move left it: the delete goes on that request.
      if (!moved.isError) deleteArgs.transport_request = destination.request;
      assert.equal(
        member(
          payloadOf(succeeded('HandlerTransport move_objects', moved)),
          'accepted',
        ),
        true,
        moved.text,
      );
      assert.equal((await entriesOn(source.task, MOVED)).length, 0);
      assert.equal((await entriesOn(destination.task, MOVED)).length, 1);
    });
  },
);

/** A listing of the session user's modifiable requests: its count, each number, each status D, L or unstated. */
function expectModifiableListing(answer: LiveAnswer): void {
  const listed = payloadOf(succeeded('HandlerSearch transports', answer));
  assert.equal(member(listed, 'success'), true, answer.text);
  const transports = member(listed, 'transports');
  if (!Array.isArray(transports)) throw new Error('no transports list');
  assert.equal(member(listed, 'count'), transports.length);
  for (const transport of transports) {
    const number = member(transport, 'number');
    assert.equal(typeof number, 'string');
    const status = member(transport, 'status');
    assert.ok(
      status === undefined || ['', 'D', 'L'].includes(String(status)),
      `${String(number)} has status ${String(status)}`,
    );
  }
}

liveSuite(['onprem', 'cloud'], 'HandlerSearch transports', () => {
  describe('through the server', () => {
    throughServer();

    it('background false lists the modifiable requests in the call', async () => {
      const answer = await liveCall('HandlerSearch', {
        action: 'transports',
        background: false,
        // The fields read below: the JSON of detail medium.
        detail: 'medium',
      });
      expectModifiableListing(answer);
    });

    it('with background true it starts a run, whose answer HandlerScript run_get reads once', async () => {
      const started = await liveCall('HandlerSearch', {
        action: 'transports',
        detail: 'medium',
        background: true,
      });
      expectModifiableListing(
        await finishedRun(
          startedRun(started, 'HandlerSearch'),
          'HandlerSearch',
        ),
      );
    });
  });
});
