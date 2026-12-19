/**
 * `HandlerTransportObject` (`add`, `remove`) and `HandlerTransportCreate`
 * with `action: 'create_task'` are the full set's `AddTransportObject`,
 * `RemoveTransportObject` and `CreateTransportTask` under compact's names:
 * the same requests, refusals and answers at every detail, the sentences
 * that name a full tool naming compact's call instead. Each pair runs the
 * real client over a recording connection, both through their entries.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
  type ToolArgs,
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
  TOOL_DEFINITION as FullRemove,
  handleRemoveTransportObject,
} from '../../../src/handlers/transport/high/handleRemoveTransportObject';
import { NARROWINGS } from '../../../src/lib/access/narrowing';
import { resetSystemContextCache } from '../../../src/lib/systemContext';
import { declareSystemKind } from '../../../src/lib/systemKind';
import { compactModifyEntries } from '../group';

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
const OBJECT = entryOf('HandlerTransportObject');
const CREATE = entryOf('HandlerTransportCreate');

const ADD = defineTool(FullAdd, handleAddTransportObject);
const REMOVE = defineTool(FullRemove, handleRemoveTransportObject);
const TASK = defineTool(FullTask, handleCreateTransportTask);
const REQUEST = defineTool(FullCreate, handleCreateTransport);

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
        'HandlerGet with object_type TRANSPORT and part action_log',
      )
      .replaceAll(
        'ReadTransportObjects',
        'HandlerGet with object_type TRANSPORT',
      )
      .replaceAll(
        'AddTransportObject',
        'HandlerTransportObject with action add',
      ),
  );
}

const ENTRY = {
  transport_number: 'SIDK900101',
  object_name: 'ZCL_A',
  object_type: 'CLAS',
};
const TASK_ARGS = { transport_number: 'SIDK900100', target_user: 'user_a' };

const PAIRS: ReadonlyArray<{
  readonly name: string;
  readonly full: HandlerEntry;
  readonly compact: HandlerEntry;
  readonly action: string;
  readonly args: ToolArgs;
  readonly answers: Answers;
}> = [
  {
    name: 'add',
    full: ADD,
    compact: OBJECT,
    action: 'add',
    args: ENTRY,
    answers: [ok(root('SIDK900101'))],
  },
  {
    name: 'add with a program id',
    full: ADD,
    compact: OBJECT,
    action: 'add',
    args: { ...ENTRY, pgmid: 'LIMU' },
    answers: [ok(root('SIDK900101'))],
  },
  {
    name: 'add refused by SAP',
    full: ADD,
    compact: OBJECT,
    action: 'add',
    args: ENTRY,
    answers: [OBJECT_REFUSED],
  },
  {
    name: 'remove',
    full: REMOVE,
    compact: OBJECT,
    action: 'remove',
    args: { ...ENTRY, position: '000001' },
    answers: [ok(root('SIDK900101'))],
  },
  {
    name: 'a task of the default type',
    full: TASK,
    compact: CREATE,
    action: 'create_task',
    args: TASK_ARGS,
    answers: [ok(root('SIDK900102')), ok('')],
  },
  {
    name: 'a task left unclassified',
    full: TASK,
    compact: CREATE,
    action: 'create_task',
    args: { ...TASK_ARGS, task_type: 'X' },
    answers: [ok(root('SIDK900102'))],
  },
  {
    name: 'a task whose type SAP refuses',
    full: TASK,
    compact: CREATE,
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
            pair.compact,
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

  it('a removal answers where compact confirms it, naming no full tool', async () => {
    const { answered } = await run(
      OBJECT,
      { action: 'remove', ...ENTRY, position: '000001' },
      [ok(root('SIDK900101'))],
    );
    const text = JSON.stringify(answered);
    assert.ok(
      text.includes(
        'HandlerGet with object_type TRANSPORT and part action_log',
      ),
    );
    assert.ok(!text.includes('ReadTransport'));
  });
});

describe('every transport write holds the critical section over its requests', () => {
  const CALLS: ReadonlyArray<readonly [string, ToolArgs, Answers]> = [
    ['HandlerTransportObject', { action: 'add', ...ENTRY }, []],
    [
      'HandlerTransportObject',
      { action: 'remove', ...ENTRY, position: '000001' },
      [],
    ],
    [
      'HandlerTransportCreate',
      { action: 'create_task', ...TASK_ARGS },
      [ok(root('SIDK900102')), ok('')],
    ],
    [
      'HandlerTransportCreate',
      { description: 'text', task_type: 'X' },
      [ok(root('SIDK900100'))],
    ],
    ['HandlerTransportSortAndCompress', { transport_number: 'SIDK900101' }, []],
    [
      'HandlerTransportMoveObjects',
      {
        transport_number: 'SIDK900101',
        target_number: 'SIDK900102',
        objects: [
          { object_name: 'ZCL_A', object_type: 'CLAS', position: '000001' },
        ],
      },
      [],
    ],
  ];
  for (const [name, args, answers] of CALLS) {
    it(`${name} ${String(args.action ?? '')}`, async () => {
      const { sent, sections } = await run(entryOf(name), args, answers);
      assert.ok(sent.length > 0);
      assert.deepStrictEqual(sections, ['begin at 0', `end at ${sent.length}`]);
    });
  }
});

describe('arguments are refused in words, nothing sent', () => {
  const CASES: ReadonlyArray<readonly [HandlerEntry, ToolArgs, string]> = [
    [
      OBJECT,
      { action: 'add', ...ENTRY, position: '000001' },
      'position is an argument of action remove, not of add: an object not yet on the task has none at position',
    ],
    [
      OBJECT,
      { action: 'remove', ...ENTRY },
      'position is required at position',
    ],
    [
      OBJECT,
      { action: 'remove', ...ENTRY, position: ' ' },
      'position is required at position',
    ],
    [OBJECT, { ...ENTRY }, 'at action'],
    [
      CREATE,
      { action: 'create_task', transport_number: 'SIDK900100' },
      'target_user is required at target_user',
    ],
    [
      CREATE,
      { action: 'create_task', target_user: 'USER_A' },
      'transport_number is required at transport_number',
    ],
    [CREATE, {}, 'description is required at description'],
    [
      CREATE,
      { action: 'create_task', ...TASK_ARGS, owner: 'USER_A' },
      "owner is an argument of action create_request, not of create_task: a task's owner is target_user at owner",
    ],
    [
      CREATE,
      { action: 'create_task', ...TASK_ARGS, description: 'text' },
      'description is an argument of action create_request, not of create_task at description',
    ],
    [
      CREATE,
      { description: 'text', target_user: 'USER_A' },
      'target_user is an argument of action create_task, not of create_request at target_user',
    ],
    [
      CREATE,
      { description: 'text', transport_number: 'SIDK900100' },
      'transport_number is an argument of action create_task, not of create_request at transport_number',
    ],
    [
      CREATE,
      { description: 'text', user: 'USER_A' },
      'user is not an argument of HandlerTransportCreate',
    ],
  ];
  for (const [entry, args, words] of CASES) {
    it(`${entry.toolDefinition.name} ${JSON.stringify(args)}`, async () => {
      const { answered, sent } = await run(entry, args, []);
      assert.ok(
        JSON.stringify(answered).includes(words),
        JSON.stringify(answered),
      );
      assert.deepStrictEqual(sent, []);
    });
  }
});

describe('a request is created as before, its action stated or not', () => {
  it('sends what CreateTransport sends', async () => {
    const args = { description: 'text', task_type: 'X', owner: 'user_a' };
    const answers = [ok(root('SIDK900100'))];
    const full = await run(REQUEST, args, answers);
    assert.ok(full.sent.length > 0);
    for (const action of [{}, { action: 'create_request' }]) {
      const compact = await run(CREATE, { ...action, ...args }, answers);
      assert.deepStrictEqual(compact.sent, full.sent);
    }
  });
});

describe('narrowed to one action', () => {
  /** The listed schema's argument names and required ones for `action` alone. */
  const listed = (tool: string, action: string) => {
    const narrowing = NARROWINGS.get(tool);
    assert.ok(narrowing);
    const { inputSchema, description, members } = narrowing.definition(
      'onprem',
      [action],
      undefined,
    );
    const json = listedJson(inputSchema);
    return {
      names: Object.keys(json.properties ?? {}).sort(),
      required: [...(json.required ?? [])].sort(),
      description,
      members,
      text: JSON.stringify(json),
    };
  };

  it('add takes no position', () => {
    const add = listed('HandlerTransportObject', 'add');
    assert.ok(!add.names.includes('position'));
    assert.ok(!add.text.includes('remove'));
    assert.ok(!add.description.includes('emoves'));
    assert.deepStrictEqual(add.members, ['add']);
  });

  it('remove requires its position', () => {
    const remove = listed('HandlerTransportObject', 'remove');
    assert.ok(remove.required.includes('position'));
    assert.ok(!remove.description.includes('dds an'));
  });

  it("a request alone takes CreateTransport's arguments, a task alone CreateTransportTask's", () => {
    for (const [action, full] of [
      ['create_request', FullCreate],
      ['create_task', FullTask],
    ] as const) {
      const one = listed('HandlerTransportCreate', action);
      const json = listedJson(full.inputSchema);
      assert.deepStrictEqual(
        one.names,
        ['action', ...Object.keys(json.properties ?? {})].sort(),
      );
      assert.deepStrictEqual(
        one.required.filter((name) => name !== 'action'),
        [...(json.required ?? [])].sort(),
      );
    }
  });
});
