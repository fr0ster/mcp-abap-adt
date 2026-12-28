/**
 * `HandlerTransport`: the full set's six transport writes as one tool, by
 * `action`. Each action sends the requests and gives the answer and the
 * refusals of its full tool at every detail, the sentences that name a full
 * tool naming compact's call instead. Each pair runs the real client over a
 * recording connection, both through their entries. Every argument of
 * another action, and every one no action declares, is refused by name with
 * nothing sent, whichever actions a narrowing leaves.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  TRANSPORT_ACTIONS,
  type TransportAction,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  type ToolArgs,
  type ToolDefinition,
  type ToolResultLike,
} from '@mcp-abap-adt/lib/handlers';
import { listedJson } from '../../../src/__tests__/helpers/listedJson';
import { setSystemContext } from '../../../src/__tests__/helpers/processSystemContext';
import { recordingConnection } from '../../../src/__tests__/helpers/recordingConnection';
import {
  TOOL_DEFINITION as FullAdd,
  handleAddTransportObject,
} from '../../../src/handlers/transport/high/handleAddTransportObject';
import {
  TOOL_DEFINITION as FullCreate,
  handleCreateTransport,
} from '../../../src/handlers/transport/high/handleCreateTransport';
import {
  TOOL_DEFINITION as FullTask,
  handleCreateTransportTask,
} from '../../../src/handlers/transport/high/handleCreateTransportTask';
import {
  TOOL_DEFINITION as FullMove,
  handleMoveTransportObjects,
} from '../../../src/handlers/transport/high/handleMoveTransportObjects';
import {
  TOOL_DEFINITION as FullRemove,
  handleRemoveTransportObject,
} from '../../../src/handlers/transport/high/handleRemoveTransportObject';
import {
  TOOL_DEFINITION as FullSort,
  handleSortAndCompressTransportTask,
} from '../../../src/handlers/transport/high/handleSortAndCompressTransportTask';
import { parseDeniedEntry } from '../../../src/lib/access/deniedActions';
import { withoutDenied } from '../../../src/lib/access/withoutDenied';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { CompactModifyHandlersGroup, compactModifyEntries } from '../group';

process.env.SAP_SYSTEM_TYPE = 'onprem';

// A request is created for its owner: the responsible stated here.
beforeEach(() => {
  setSystemContext({ responsible: 'USER_A' });
});
afterEach(() => {
  resetSystemContextCache();
});

const VARIANTS = ['onprem', 'cloud'] as const;
const DETAILS = ['terse', 'medium', 'full', 'raw'] as const;

const entryOf = (name: string): HandlerEntry => {
  const found = compactModifyEntries().find(
    (entry) => entry.toolDefinition.name === name,
  );
  assert.ok(found, `${name} is registered in compact-modify`);
  return found;
};
const TRANSPORT = entryOf('HandlerTransport');

const ADD = defineTool(FullAdd, handleAddTransportObject);
const REMOVE = defineTool(FullRemove, handleRemoveTransportObject);
const TASK = defineTool(FullTask, handleCreateTransportTask);
const REQUEST = defineTool(FullCreate, handleCreateTransport);
const MOVE = defineTool(FullMove, handleMoveTransportObjects);
const SORT = defineTool(FullSort, handleSortAndCompressTransportTask);

const root = (number: string) =>
  `<?xml version="1.0" encoding="utf-8"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="${number}"/>`;
const ok = (data: string) => ({ status: 200, data });
const TYPE_REFUSED = {
  status: 400,
  data: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt.tm"/><type id="ADT_TM_COMMON_EXCEPTION"/><message lang="EN">The task type cannot be changed</message></exc:exception>',
};
const OBJECT_REFUSED = {
  status: 400,
  data: '<?xml version="1.0" encoding="utf-8"?><exc:exception xmlns:exc="http://www.sap.com/abapxml/types/communicationframework"><namespace id="com.sap.adt.tm"/><type id="ADT_TM_COMMON_EXCEPTION"/><message lang="EN">There are no links to this request/task.</message></exc:exception>',
};

type Answers = NonNullable<Parameters<typeof recordingConnection>[0]>;

/** One call through its entry: what was sent, what came back, and the critical sections taken. */
async function run(
  entry: HandlerEntry,
  args: ToolArgs,
  answers: Answers,
  variant: (typeof VARIANTS)[number] = 'onprem',
) {
  const connection = recordingConnection(answers);
  declareSystemKind(connection, variant);
  const sections: string[] = [];
  connection.beginCriticalSection = () => {
    sections.push(`begin at ${connection.requests.length}`);
  };
  connection.endCriticalSection = () => {
    sections.push(`end at ${connection.requests.length}`);
  };
  const context: HandlerContext = { connection, logger: undefined };
  const answered: ToolResultLike | { thrown: string } = await entry
    .call(context, args)
    .catch((thrown: Error) => ({ thrown: thrown.message }));
  return { answered, sent: connection.requests, sections };
}

/** A full tool's answer with each tool its sentences name as compact's call. */
function inCompactWords<T>(answer: T): T {
  return JSON.parse(
    JSON.stringify(answer)
      .replaceAll(
        'ReadTransportActionLog',
        'HandlerRead with object_type TRANSPORT and part action_log',
      )
      .replaceAll(
        'ReadTransportObjects',
        'HandlerRead with object_type TRANSPORT',
      )
      .replaceAll(
        'GetTransport',
        'HandlerRead with object_type TRANSPORT and part metadata',
      )
      .replaceAll(
        'AddTransportObject',
        'HandlerTransport with action add_object',
      ),
  );
}

const ENTRY = {
  transport_number: 'SIDK900101',
  object_name: 'ZCL_A',
  object_type: 'CLAS',
};
const TASK_ARGS = { transport_number: 'SIDK900100', target_user: 'user_a' };

const MOVE_ARGS = {
  transport_number: 'SIDK900101',
  target_number: 'SIDK900102',
  objects: [
    { object_name: 'ZCL_A', object_type: 'CLAS', position: '000001' },
    {
      object_name: 'ZTAB',
      object_type: 'TABL',
      position: '000002',
      pgmid: 'R3TR',
    },
  ],
};
const WITH_TASK =
  '<?xml version="1.0" encoding="utf-8"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" xmlns:adtcore="http://www.sap.com/adt/core" adtcore:name="SIDK900100"><tm:request tm:number="SIDK900100" tm:type="K"><tm:task tm:number="SIDK900101" tm:type="X"/></tm:request></tm:root>';
const UNAUTHORIZED = { status: 401, data: '' };

const PAIRS: ReadonlyArray<{
  readonly name: string;
  readonly full: HandlerEntry;
  readonly action: string;
  readonly args: ToolArgs;
  readonly answers: Answers;
}> = [
  {
    name: 'a request of the default type',
    full: REQUEST,
    action: 'create_request',
    args: { description: 'text', owner: 'user_a', target_system: 'QAS' },
    answers: [ok(root('SIDK900100')), ok(WITH_TASK), ok('')],
  },
  {
    name: 'a customizing request, its task left unclassified',
    full: REQUEST,
    action: 'create_request',
    args: {
      description: 'text',
      transport_type: 'customizing',
      task_type: 'X',
    },
    answers: [ok(root('SIDK900100')), ok(WITH_TASK)],
  },
  {
    name: 'a request whose read-back fails',
    full: REQUEST,
    action: 'create_request',
    args: { description: 'text' },
    answers: [ok(root('SIDK900100')), { status: 500, data: '' }],
  },
  {
    name: 'a request whose task typing is refused',
    full: REQUEST,
    action: 'create_request',
    args: { description: 'text' },
    answers: [ok(root('SIDK900100')), ok(WITH_TASK), TYPE_REFUSED],
  },
  {
    name: 'a task whose typing loses the credential',
    full: TASK,
    action: 'create_task',
    args: TASK_ARGS,
    answers: [ok(root('SIDK900102')), UNAUTHORIZED],
  },
  {
    name: 'move',
    full: MOVE,
    action: 'move_objects',
    args: MOVE_ARGS,
    answers: [ok('')],
  },
  {
    name: 'sort and compress',
    full: SORT,
    action: 'sort_and_compress',
    args: { transport_number: 'SIDK900101' },
    answers: [ok('')],
  },
  {
    name: 'add',
    full: ADD,
    action: 'add_object',
    args: ENTRY,
    answers: [ok(root('SIDK900101'))],
  },
  {
    name: 'add with a program id',
    full: ADD,
    action: 'add_object',
    args: { ...ENTRY, pgmid: 'LIMU' },
    answers: [ok(root('SIDK900101'))],
  },
  {
    name: 'add refused by SAP',
    full: ADD,
    action: 'add_object',
    args: ENTRY,
    answers: [OBJECT_REFUSED],
  },
  {
    name: 'remove',
    full: REMOVE,
    action: 'remove_object',
    args: { ...ENTRY, position: '000001' },
    answers: [ok(root('SIDK900101'))],
  },
  {
    name: 'a task of the default type',
    full: TASK,
    action: 'create_task',
    args: TASK_ARGS,
    answers: [ok(root('SIDK900102')), ok('')],
  },
  {
    name: 'a task left unclassified',
    full: TASK,
    action: 'create_task',
    args: { ...TASK_ARGS, task_type: 'X' },
    answers: [ok(root('SIDK900102'))],
  },
  {
    name: 'a task whose type SAP refuses',
    full: TASK,
    action: 'create_task',
    args: { ...TASK_ARGS, task_type: 'R' },
    answers: [ok(root('SIDK900102')), TYPE_REFUSED],
  },
];

describe('each action is its full tool', () => {
  for (const pair of PAIRS) {
    for (const variant of VARIANTS) {
      for (const detail of DETAILS) {
        it(`${pair.name}, ${detail}, ${variant}: the same requests and answer`, async () => {
          const args = { ...pair.args, detail };
          const full = await run(pair.full, args, pair.answers, variant);
          const compact = await run(
            TRANSPORT,
            { action: pair.action, ...args },
            pair.answers,
            variant,
          );
          assert.ok(full.sent.length > 0);
          assert.deepStrictEqual(compact.sent, full.sent);
          assert.deepStrictEqual(
            JSON.parse(JSON.stringify(compact.answered)),
            inCompactWords(full.answered),
          );
        });
      }
    }
  }

  it('no answer names a full tool', async () => {
    const full = [
      'ReadTransport',
      'GetTransport',
      'AddTransportObject',
      'RemoveTransportObject',
      'MoveTransportObjects',
      'SortAndCompressTransportTask',
      'CreateTransport',
    ];
    for (const pair of PAIRS) {
      const { answered } = await run(
        TRANSPORT,
        { action: pair.action, ...pair.args },
        pair.answers,
      );
      const text = JSON.stringify(answered);
      assert.deepStrictEqual(
        full.filter((name) => text.includes(name)),
        [],
        `${pair.name}: ${text}`,
      );
    }
  });
});

/** Each action's least arguments. */
const LEAST: Readonly<Record<TransportAction, ToolArgs>> = {
  create_request: { description: 'text' },
  create_task: TASK_ARGS,
  add_object: ENTRY,
  remove_object: { ...ENTRY, position: '000001' },
  move_objects: MOVE_ARGS,
  sort_and_compress: { transport_number: 'SIDK900101' },
};
/** A value for every argument any action takes. */
const EVERY: ToolArgs = {
  ...LEAST.create_request,
  ...LEAST.create_task,
  ...LEAST.remove_object,
  ...LEAST.move_objects,
  transport_type: 'workbench',
  target_system: 'QAS',
  owner: 'USER_A',
  task_type: 'S',
  pgmid: 'R3TR',
};
const FULL: Readonly<Record<TransportAction, ToolDefinition>> = {
  create_request: FullCreate,
  create_task: FullTask,
  add_object: FullAdd,
  remove_object: FullRemove,
  move_objects: FullMove,
  sort_and_compress: FullSort,
};
const namesOf = (definition: ToolDefinition) =>
  Object.keys(listedJson(definition.inputSchema).properties ?? {});

describe('every action holds the critical section over its requests', () => {
  for (const action of TRANSPORT_ACTIONS) {
    it(action, async () => {
      const { sent, sections } = await run(
        TRANSPORT,
        { action, ...LEAST[action] },
        [ok(root('SIDK900100')), ok(WITH_TASK), ok('')],
      );
      assert.ok(sent.length > 0);
      assert.deepStrictEqual(sections, ['begin at 0', `end at ${sent.length}`]);
    });
  }
});

/** The tool as a start that serves `actions` alone lists it, through the access lists. */
function narrowedTo(action: TransportAction): HandlerEntry {
  const group = new CompactModifyHandlersGroup({
    connection: recordingConnection(),
    logger: undefined,
  });
  const [left] = withoutDenied(
    [group],
    TRANSPORT_ACTIONS.filter((each) => each !== action).map((each) =>
      parseDeniedEntry(`HandlerTransport.${each}`, '--deny-actions'),
    ),
  );
  const entry = left
    ?.getHandlers()
    .find((each) => each.toolDefinition.name === 'HandlerTransport');
  assert.ok(entry, action);
  return entry;
}

describe('what an action does not take is refused by name, nothing sent', () => {
  for (const action of TRANSPORT_ACTIONS) {
    const own = new Set([...namesOf(FULL[action]), 'action']);
    const foreign = Object.keys(EVERY).filter((name) => !own.has(name));
    for (const [shown, entry] of [
      ['every action served', TRANSPORT],
      ['it alone served', narrowedTo(action)],
    ] as const) {
      it(`${action}, ${shown}`, async () => {
        assert.ok(foreign.length > 0);
        for (const name of [...foreign, 'made_up']) {
          const { answered, sent } = await run(
            entry,
            { action, ...LEAST[action], [name]: EVERY[name] ?? 'x' },
            [],
          );
          const text = JSON.stringify(answered);
          assert.ok(
            text.includes(`${name} is not an argument of `),
            `${name}: ${text}`,
          );
          assert.deepStrictEqual(sent, []);
        }
      });
    }

    it(`${action}: each argument its full tool requires is required, blank refused`, async () => {
      const required = listedJson(FULL[action].inputSchema).required ?? [];
      assert.ok(required.length > 0);
      // Every action served: absent is refused at run time in SC12's words;
      // it alone served: the schema requires it, and refuses it by name.
      for (const [entry, absent] of [
        [TRANSPORT, (name: string) => `${name} is required for ${action}`],
        // Served alone, the schema refuses it in the same words, the whole issue.
        [
          narrowedTo(action),
          (name: string) => `${name} is required for ${action}"`,
        ],
      ] as const) {
        for (const name of required) {
          const { [name]: given, ...rest } = LEAST[action];
          const missing = await run(entry, { action, ...rest }, []);
          const text = JSON.stringify(missing.answered);
          assert.ok(text.includes(absent(name)), text);
          assert.deepStrictEqual(missing.sent, []);
          if (typeof given !== 'string') continue;
          const blank = await run(entry, { action, ...rest, [name]: '  ' }, []);
          const blankText = JSON.stringify(blank.answered);
          assert.ok(blankText.includes(`${name} is required`), blankText);
          assert.deepStrictEqual(blank.sent, []);
        }
      }
    });
  }

  it('an action is required', async () => {
    const { answered, sent } = await run(TRANSPORT, LEAST.create_request, []);
    assert.ok(JSON.stringify(answered).includes('at action'));
    assert.deepStrictEqual(sent, []);
  });

  it("refuses another action's argument in the one form (§12.3)", async () => {
    for (const [action, name] of [
      ['create_task', 'owner'],
      ['add_object', 'position'],
      ['move_objects', 'object_name'],
    ] as const) {
      const { answered, sent } = await run(
        TRANSPORT,
        { action, ...LEAST[action], [name]: 'x' },
        [],
      );
      assert.ok(
        JSON.stringify(answered).includes(
          `${name} is not an argument of action ${action}`,
        ),
        action,
      );
      assert.deepStrictEqual(sent, []);
    }
  });

  it('an entry to move refuses a key it does not take by name, nothing sent', async () => {
    const entry = { object_name: 'ZCL_A', object_type: 'CLAS', position: '1' };
    for (const tool of [TRANSPORT, narrowedTo('move_objects')]) {
      for (const objects of [
        [{ ...entry, program_id: 'LIMU' }],
        [entry, { ...entry, program_id: 'LIMU' }],
      ]) {
        const { answered, sent } = await run(
          tool,
          { action: 'move_objects', ...MOVE_ARGS, objects },
          [ok('')],
        );
        const text = JSON.stringify(answered);
        assert.ok(
          text.includes('program_id is not an argument of an entry of objects'),
          text,
        );
        assert.deepStrictEqual(sent, []);
      }
    }
  });

  it('a blank name inside the entries to move is refused by its place', async () => {
    const { answered, sent } = await run(
      TRANSPORT,
      {
        action: 'move_objects',
        ...MOVE_ARGS,
        objects: [{ object_name: ' ', object_type: 'CLAS', position: '1' }],
      },
      [],
    );
    assert.ok(
      JSON.stringify(answered).includes('objects[0].object_name is required'),
    );
    assert.deepStrictEqual(sent, []);
  });
});

describe('an optional value given blank is refused, nothing sent, in both sets', () => {
  const [FIRST] = MOVE_ARGS.objects;
  for (const blank of ['', ' ']) {
    for (const [action, full, given, name] of [
      ['create_request', REQUEST, { owner: blank }, 'owner'],
      ['create_request', REQUEST, { target_system: blank }, 'target_system'],
      ['add_object', ADD, { pgmid: blank }, 'pgmid'],
      ['remove_object', REMOVE, { pgmid: blank }, 'pgmid'],
      [
        'move_objects',
        MOVE,
        { objects: [FIRST, { ...FIRST, pgmid: blank }] },
        'objects[1].pgmid',
      ],
    ] as const) {
      it(`${action} ${name} ${JSON.stringify(blank)}`, async () => {
        const args = { ...LEAST[action], ...given };
        for (const [entry, sentArgs] of [
          [full, args],
          [TRANSPORT, { action, ...args }],
          [narrowedTo(action), { action, ...args }],
        ] as const) {
          const { answered, sent } = await run(entry, sentArgs, [
            ok(root('SIDK900100')),
            ok(WITH_TASK),
            ok(''),
          ]);
          const text = JSON.stringify(answered);
          assert.ok(text.includes(`${name} is blank`), text);
          assert.deepStrictEqual(sent, []);
        }
      });
    }
  }
});

it('a description of spaces alone is refused, nothing sent, in both sets', async () => {
  const args = { description: '  ' };
  for (const [entry, given] of [
    [REQUEST, args],
    [TRANSPORT, { action: 'create_request', ...args }],
  ] as const) {
    const { answered, sent } = await run(entry, given, [
      ok(root('SIDK900100')),
      ok(WITH_TASK),
      ok(''),
    ]);
    const text = JSON.stringify(answered);
    assert.ok(text.includes('description is required'), text);
    assert.deepStrictEqual(sent, []);
  }
});

it('position says where it is read, of the object and of an entry to move', () => {
  const words = 'HandlerRead with object_type TRANSPORT';
  for (const action of ['remove_object', 'move_objects'] as const) {
    const { properties } = listedJson(
      narrowedTo(action).toolDefinition.inputSchema,
    );
    const argument = action === 'remove_object' ? 'position' : 'objects';
    assert.ok(JSON.stringify(properties?.[argument]).includes(words), action);
  }
});

describe('narrowed to one action', () => {
  for (const action of TRANSPORT_ACTIONS) {
    it(`${action} lists its full tool's arguments, with its requirements, and names no other action`, () => {
      const { toolDefinition } = narrowedTo(action);
      const listed = listedJson(toolDefinition.inputSchema);
      const full = listedJson(FULL[action].inputSchema);
      assert.deepStrictEqual(
        Object.keys(listed.properties ?? {}).sort(),
        ['action', ...Object.keys(full.properties ?? {})].sort(),
      );
      assert.deepStrictEqual(
        [...(listed.required ?? [])].sort(),
        ['action', ...(full.required ?? [])].sort(),
      );
      assert.deepStrictEqual(toolDefinition.members, [action]);
      const text = JSON.stringify([listed, toolDefinition.description]);
      for (const other of TRANSPORT_ACTIONS) {
        if (other !== action) assert.ok(!text.includes(other), other);
      }
    });
  }
});
